/**
 * The loop's tool dispatch for a model tool use that is not a render tool.
 *
 * Search and add both come through here. The loop does not keep a second
 * path that calls Día's `search_products`. Día on or off is read from config
 * inside this function, so a caller cannot forget the flag.
 */
import type { CotoSearcher } from '@changuito/mcp/compare';
import type { SessionState } from '@changuito/mcp/session';
import type { Product } from '@changuito/mcp/types';

import { steerAddOntoCoto } from '../cart-add.ts';
import { chatDualCheckoutDemoEnabled, chatDualCompareEnabled, getRetailerSearch } from '../config.ts';
import type { UiEvent } from '../protocol.ts';
import { DIA_LINES_CLOSED } from './prompt.ts';
import { rememberStructured, type RenderCache } from './render-tools.ts';
import {
  beginChainSearch,
  beginDualSearch,
  dualCheckoutStamp,
  productSearchPlan,
  searchMode,
  searchProductsForSession,
} from './search-compare.ts';

export interface AgentToolUse {
  id: string;
  name: string;
  input: unknown;
}

export interface AgentToolReply {
  isError: boolean;
  content: string;
  structured?: unknown;
}

function productsOf(structured: unknown): Product[] {
  if (!structured || typeof structured !== 'object') return [];
  const products = (structured as { products?: Product[] }).products;
  return Array.isArray(products) ? products : [];
}

function withNote(content: string, note: string | undefined): string {
  if (!note) return content;
  return content ? `${content}\n${note}` : note;
}

/**
 * Run one model tool against the session.
 * A Día session with Día search off does not call `callMcp` for
 * `search_products`. An add on that session is pointed at Coto without
 * `replace_cart`, so `carts.dia` stays.
 */
export async function dispatchAgentTool(args: {
  use: AgentToolUse;
  state: SessionState;
  cache: RenderCache;
  emit: (event: UiEvent) => void;
  quiet?: boolean;
  searcher?: CotoSearcher;
  callMcp: (use: AgentToolUse) => Promise<AgentToolReply>;
}): Promise<{ content: string; isError: boolean; dualCheckout: boolean }> {
  const retailers = await getRetailerSearch();
  const compareOn = await chatDualCompareEnabled();
  const demoOn = await chatDualCheckoutDemoEnabled();
  const diaOn = retailers.enabled.dia === true;
  const cotoOn = retailers.enabled.coto === true;
  const order = args.state.getOrder();
  const retailer = args.state.getLocation()?.retailer;
  const mode = searchMode({
    compareOn,
    cotoEnabled: cotoOn,
    diaEnabled: diaOn,
    retailer,
    order,
  });
  const plan = productSearchPlan({ tool: args.use.name, mode, diaEnabled: diaOn });
  const query =
    typeof (args.use.input as { query?: unknown } | null)?.query === 'string'
      ? (args.use.input as { query: string }).query
      : '';
  const postalCode = args.state.getLocation()?.postalCode;
  const stamp = () =>
    dualCheckoutStamp({
      demoOn,
      cotoEnabled: cotoOn,
      diaEnabled: diaOn,
      order: args.state.getOrder(),
    });

  if (plan === 'none' || plan === 'coto') {
    const searched = await searchProductsForSession({
      compareOn,
      cotoEnabled: cotoOn,
      diaEnabled: diaOn,
      retailer,
      order,
      id: args.use.id,
      query,
      postalCode,
      cache: args.cache,
      emit: args.emit,
      quiet: args.quiet,
      cotoLineIds: args.state.cotoLines().map((line) => line.id),
      ...(args.searcher ? { searcher: args.searcher } : {}),
      callMcp: async (toolUse) => args.callMcp(toolUse),
    });
    const dualCheckout = stamp();
    args.cache.dualCheckout = dualCheckout;
    return { content: searched.content, isError: searched.isError, dualCheckout };
  }

  const searchDia = async (term: string) => {
    const wider = await args.callMcp({
      id: `${args.use.id}:wider`,
      name: 'search_products',
      input: { query: term },
    });
    rememberStructured(args.cache, wider.structured);
    return { products: productsOf(wider.structured), failed: wider.isError };
  };
  const cotoLineIds = args.state.cotoLines().map((line) => line.id);
  const chainSearch =
    plan === 'dia'
      ? beginChainSearch({
          chain: 'dia',
          id: args.use.id,
          query,
          postalCode,
          cache: args.cache,
          emit: args.emit,
          quiet: args.quiet,
          searchDia,
          cotoLineIds,
        })
      : plan === 'both'
        ? beginDualSearch({
            id: args.use.id,
            query,
            postalCode,
            cache: args.cache,
            emit: args.emit,
            quiet: args.quiet,
            searchDia,
            cotoLineIds,
            ...(args.searcher ? { searcher: args.searcher } : {}),
          })
        : undefined;

  const steered =
    args.use.name === 'add_to_cart'
      ? steerAddOntoCoto({ diaOn, state: args.state, cart: args.cache.cart })
      : {};
  const call = await args.callMcp(args.use);
  rememberStructured(args.cache, call.structured);
  let content = call.content;
  if (args.use.name === 'add_to_cart' && steered.notice) {
    content = withNote(content, steered.notice ?? DIA_LINES_CLOSED);
  }
  if (chainSearch) {
    const note = await chainSearch.finish({
      products: productsOf(call.structured),
      failed: call.isError,
    });
    content = withNote(content, note);
  }
  const dualCheckout = stamp();
  args.cache.dualCheckout = dualCheckout;
  return { content, isError: call.isError, dualCheckout };
}

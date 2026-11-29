import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';

import type { CatalogItem } from '@changuito/mcp/compare';
import { createSessionState, type SessionState } from '@changuito/mcp/session';
import type { Cart } from '@changuito/mcp/types';

import { autoRenderCart, emptyCache } from '../agent/render-tools.ts';
import {
  autoCompareOn,
  chainChoiceOn,
  dualCheckoutStamp,
  dualSearchOn,
  productSearchPlan,
  searchMode,
} from '../agent/search-compare.ts';
import { dispatchAgentTool, type AgentToolUse } from '../agent/tool-dispatch.ts';
import {
  addGoesToCoto,
  addToCartDescription,
  DIA_LINES_CLOSED,
  diaCartClosedMessage,
  stateBanner,
} from '../agent/prompt.ts';
import { diaChainRefused } from '../cart-add.ts';
import { __setConfigForTests } from '../config.ts';
import type { UiEvent } from '../protocol.ts';

const retailerSearchCli = new URL('../../../../scripts/retailer-search-config.mjs', import.meta.url).href;

const web = join(import.meta.dirname, '../..');
const read = (path: string) => readFileSync(join(web, path), 'utf8');

function cotoHit(): CatalogItem {
  return {
    id: 'c1',
    name: 'Leche Protein 1 L',
    brand: 'Serenisima',
    ean: '7790001',
    shelfPrice: { centavos: 1500, display: '$0' },
    priceSource: 'store_200',
    available: true,
    url: 'https://coto.test/c1',
  };
}

describe('searchMode with Día disabled', () => {
  const base = { compareOn: true, cotoEnabled: true, diaEnabled: false as const };

  it('returns coto for every retailer and order, and off when Coto is off too', () => {
    for (const retailer of ['dia', 'coto', undefined] as const) {
      assert.equal(searchMode({ ...base, retailer }), 'coto');
      assert.equal(searchMode({ ...base, retailer, order: 'dia' }), 'coto');
    }
    assert.equal(searchMode({ ...base, order: undefined }), 'coto');
    assert.equal(searchMode({ compareOn: true, cotoEnabled: false, diaEnabled: false, retailer: 'dia' }), 'off');
  });

  it('matches today when Día is on', () => {
    const on = { compareOn: true, cotoEnabled: true, diaEnabled: true as const, retailer: 'dia' as const };
    assert.equal(searchMode(on), 'both');
    assert.equal(searchMode({ ...on, order: 'dia' }), 'dia');
    assert.equal(searchMode({ ...on, order: 'coto' }), 'coto');
    assert.equal(searchMode({ ...on, retailer: 'jumbo', order: 'coto' }), 'off');
    assert.equal(searchMode({ compareOn: true, cotoEnabled: true, retailer: 'dia' }), 'both');
  });
});

function diaOffConfig(): void {
  __setConfigForTests({
    chat_dual_compare: true,
    chat_dual_checkout_demo: true,
    retailer_search: { order: ['dia', 'coto'], enabled: { dia: false, coto: true } },
  });
}

function diaLocation(state: SessionState): void {
  state.setLocation({
    retailer: 'dia',
    country: 'AR',
    postalCode: '1425',
    sellers: [{ id: '1', name: 'Dia' }],
    salesChannel: '1',
    degraded: false,
  });
}

/**
 * The MCP client the loop's dispatch actually calls. `choose_retailer` uses
 * the real session rule, including the delete on `replace`. `add_to_cart`
 * writes a Día line only while the order is still Día.
 */
function sessionMcp(state: SessionState, counts: { search: number; diaAdds: number; replace: number }) {
  return async (use: AgentToolUse) => {
    if (use.name === 'search_products') {
      counts.search += 1;
      return { isError: false, content: 'dia catalog', structured: { products: [] } };
    }
    if (use.name === 'choose_retailer') {
      const input = (use.input ?? {}) as { retailer?: string; replace_cart?: boolean };
      if (input.replace_cart === true) counts.replace += 1;
      const next = input.retailer === 'coto' ? 'coto' : 'dia';
      const hasLines = state.getOrder() === 'dia' && Boolean(state.snapshot().carts.dia);
      const result = state.chooseOrder(next, { replace: input.replace_cart === true, hasLines });
      return { isError: result === 'needs_replace', content: result };
    }
    if (use.name === 'add_to_cart') {
      const items = ((use.input as { items?: Array<{ sku_id?: string; quantity?: number }> } | null)?.items ?? []);
      if (state.getOrder() !== 'coto') {
        counts.diaAdds += 1;
        return { isError: false, content: 'added on día' };
      }
      const lines = state.cotoLines().map((line) => ({ id: line.id, quantity: line.quantity }));
      for (const item of items) {
        if (!item.sku_id) continue;
        const found = lines.find((line) => line.id === item.sku_id);
        const quantity = item.quantity ?? 1;
        if (found) found.quantity += quantity;
        else lines.push({ id: item.sku_id, quantity });
      }
      state.setCotoLines(lines);
      return {
        isError: false,
        content: `coto ${lines.map((line) => line.id).join(',')}`,
        structured: {
          cart: {
            retailer: 'coto' as const,
            cartId: state.cotoCartId(),
            lines: lines.map((line, index) => ({
              index,
              skuId: line.id,
              name: line.id,
              quantity: line.quantity,
              sellerId: 'coto',
              unitPrice: { centavos: 100, display: '$1' },
              lineTotal: { centavos: 100, display: '$1' },
              available: true,
            })),
            total: { centavos: 100, display: '$1' },
            messages: [],
          },
        },
      };
    }
    return { isError: true, content: `unexpected ${use.name}` };
  };
}

describe('Día off in the loop', () => {
  afterEach(() => {
    __setConfigForTests(null);
  });

  it('searches Coto on a Día session and does not call the Día MCP', async () => {
    diaOffConfig();
    const mode = searchMode({ compareOn: true, cotoEnabled: true, diaEnabled: false, retailer: 'dia' });
    assert.equal(mode, 'coto');
    assert.equal(productSearchPlan({ tool: 'search_products', mode, diaEnabled: false }), 'coto');
    assert.equal(chainChoiceOn({ compareOn: true, cotoEnabled: true, diaEnabled: false, retailer: 'dia' }), false);
    assert.equal(dualSearchOn({ compareOn: true, cotoEnabled: true, diaEnabled: false, retailer: 'dia' }), false);
    assert.equal(dualCheckoutStamp({ demoOn: true, cotoEnabled: true, diaEnabled: false }), false);
    assert.equal(autoCompareOn({ compareOn: true, cotoEnabled: true, diaEnabled: false }), false);

    const state = createSessionState();
    diaLocation(state);
    const counts = { search: 0, diaAdds: 0, replace: 0 };
    const events: UiEvent[] = [];
    const cache = emptyCache();
    const searched = await dispatchAgentTool({
      use: { id: 'dia-off', name: 'search_products', input: { query: 'leche' } },
      state,
      cache,
      emit: (event) => events.push(event),
      searcher: {
        async search() {
          return [cotoHit()];
        },
      },
      callMcp: sessionMcp(state, counts),
    });
    assert.equal(counts.search, 0);
    assert.equal(counts.diaAdds, 0);
    assert.equal(counts.replace, 0);
    assert.equal(searched.isError, false);
    assert.equal(searched.dualCheckout, false);
    assert.notEqual(cache.dualCheckout, true);
    assert.match(searched.content, /c1/);
    assert.equal(events.some((event) => JSON.stringify(event).includes('Seguir en Día')), false);
    const compares = events.filter((event) => event.t === 'search_compare');
    assert.ok(compares.length > 0);
    for (const event of compares) {
      assert.deepEqual(event.chains, ['coto']);
      if (event.status !== 'pending') assert.equal(event.dia.length, 0);
    }
    const finished = compares.find((event) => event.status !== 'pending');
    if (!finished) assert.fail('expected Coto hits');
    assert.equal(finished.coto[0]?.id, 'c1');
    assert.equal(state.snapshot().carts.dia, undefined);
    assert.match(read('lib/agent/loop.ts'), /dispatchAgentTool\(/);
    assert.match(read('lib/agent/loop.ts'), /soloDia = demoOn && !retailers\.enabled\.coto/);
  });

  it('keeps an existing Día cart and adds no Día line', async () => {
    diaOffConfig();
    const cart: Cart = {
      retailer: 'dia',
      cartId: 'dia-1',
      lines: [
        {
          index: 0,
          skuId: 'd1',
          name: 'Leche',
          quantity: 1,
          sellerId: '1',
          unitPrice: { centavos: 1000, display: '$10' },
          lineTotal: { centavos: 1000, display: '$10' },
          available: true,
        },
      ],
      total: { centavos: 1000, display: '$10,00' },
      messages: [],
    };
    const cache = emptyCache();
    cache.cart = cart;
    cache.handoffUrl = 'https://dia.example/cart';
    cache.handoffFor = cart.cartId;
    const events: UiEvent[] = [];
    assert.equal(autoRenderCart(cache, (event) => events.push(event)), true);
    const drawn = events[0];
    if (drawn?.t !== 'cart') assert.fail('expected the Día cart');
    assert.equal(drawn.cart.retailer, 'dia');
    assert.equal(drawn.cart.lines.length, 1);
    assert.equal(drawn.handoffUrl, 'https://dia.example/cart');

    const reply = diaCartClosedMessage(cache.cart, false);
    assert.equal(reply, DIA_LINES_CLOSED);
    assert.match(reply ?? '', /Día is not taking new lines/);
    assert.equal(cache.cart.lines.length, 1);
    assert.equal(addGoesToCoto(false, cache.cart), true);
    const state = createSessionState();
    diaLocation(state);
    state.chooseOrder('dia');
    state.rememberCart('dia', cart.cartId);
    const counts = { search: 0, diaAdds: 0, replace: 0 };
    const added = await dispatchAgentTool({
      use: {
        id: 'add-1',
        name: 'add_to_cart',
        input: { items: [{ sku_id: 'c1', quantity: 1 }] },
      },
      state,
      cache,
      emit: (event) => events.push(event),
      callMcp: sessionMcp(state, counts),
    });
    assert.equal(counts.search, 0);
    assert.equal(counts.diaAdds, 0);
    assert.equal(counts.replace, 0);
    assert.equal(state.snapshot().carts.dia, 'dia-1');
    assert.equal(state.getOrder(), 'coto');
    assert.deepEqual(state.cotoLines(), [{ id: 'c1', quantity: 1 }]);
    assert.equal(cart.lines.length, 1);
    assert.equal(cart.lines[0]?.skuId, 'd1');
    assert.equal(cache.handoffUrl, 'https://dia.example/cart');
    assert.equal(cache.handoffFor, 'dia-1');
    assert.match(added.content, new RegExp(DIA_LINES_CLOSED.replace(/[.]/g, '\\.')));
    assert.equal(added.dualCheckout, false);
    assert.equal(events.some((event) => event.t === 'search_compare'), false);
    const description = addToCartDescription('Add one or more SKUs to the cart.', false);
    const banner = stateBanner({
      retailer: 'dia',
      postalCode: '1425',
      cartLines: 1,
      cartTotal: '$10,00',
      diaClosed: true,
    });
    assert.equal(description.includes(DIA_LINES_CLOSED), true);
    assert.equal(banner.includes(DIA_LINES_CLOSED), true);
    assert.equal(reply, DIA_LINES_CLOSED);
  });
});

describe('POST /api/cart/add while Día is off', () => {
  it('refuses chain dia before the session', () => {
    assert.equal(diaChainRefused(false, 'dia'), true);
    assert.equal(diaChainRefused(false, 'coto'), false);
    assert.equal(diaChainRefused(true, 'dia'), false);
    const route = read('app/api/cart/add/route.ts');
    const guard = route.indexOf('diaChainRefused(');
    const session = route.indexOf('withSession(');
    assert.ok(guard !== -1 && session !== -1 && guard < session);
    assert.match(route, /error: 'dia_disabled'/);
  });
});

describe('retailer_search CLI', () => {
  it('accepts enabled.dia=false with a warning and rejects both false', async () => {
    const loaded = (await import(retailerSearchCli)) as {
      checkRetailerSearch: (value: unknown) => { ok: boolean; error?: string; warning?: string };
    };
    const checkRetailerSearch = loaded.checkRetailerSearch;
    const accepted = checkRetailerSearch({ order: ['coto', 'dia'], enabled: { dia: false, coto: true } });
    assert.equal(accepted.ok, true);
    if (!accepted.ok) return;
    const warning = accepted.warning ?? '';
    assert.match(warning, /no Día vs Coto compare/);
    assert.match(warning, /no Solo Coto mode seeded from Día/);
    const both = checkRetailerSearch({ order: ['dia', 'coto'], enabled: { dia: false, coto: false } });
    assert.equal(both.ok, false);
    if (both.ok) return;
    const error = both.error ?? '';
    assert.match(error, /enabled\.dia/);
    assert.match(error, /enabled\.coto/);
    const cli = readFileSync(join(web, '../../scripts/config.mjs'), 'utf8');
    assert.equal(cli.includes('Día is required to seed Solo Coto and compare'), false);
    assert.match(cli, /console\.warn\(`warning: \$\{check\.warning\}`\)/);
  });
});

describe('no new shopper copy', () => {
  it('does not add a shopper string or a data-testid', () => {
    assert.equal(read('lib/ui-copy.ts').includes(DIA_LINES_CLOSED), false);
    assert.equal(read('components/Chat.tsx').includes(DIA_LINES_CLOSED), false);
    assert.equal(read('components/Chat.tsx').includes('data-testid="dia-unavailable"'), false);
    assert.equal(read('lib/mode-copy.ts').includes('not taking new lines'), false);
  });
});

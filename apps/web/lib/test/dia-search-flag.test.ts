import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import type { CatalogItem } from '@changuito/mcp/compare';
import type { Cart } from '@changuito/mcp/types';

import { autoRenderCart, emptyCache } from '../agent/render-tools.ts';
import {
  autoCompareOn,
  chainChoiceOn,
  dualCheckoutStamp,
  dualSearchOn,
  productSearchPlan,
  searchProductsForSession,
  searchMode,
} from '../agent/search-compare.ts';
import {
  addGoesToCoto,
  addToCartDescription,
  DIA_LINES_CLOSED,
  diaCartClosedMessage,
  stateBanner,
} from '../agent/prompt.ts';
import { diaChainRefused, runCotoAddSteer } from '../cart-add.ts';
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

describe('Día off in the loop', () => {
  it('searches Coto on a Día session and does not call the Día MCP', async () => {
    const mode = searchMode({ compareOn: true, cotoEnabled: true, diaEnabled: false, retailer: 'dia' });
    assert.equal(mode, 'coto');
    assert.equal(productSearchPlan({ tool: 'search_products', mode, diaEnabled: false }), 'coto');
    assert.equal(chainChoiceOn({ compareOn: true, cotoEnabled: true, diaEnabled: false, retailer: 'dia' }), false);
    assert.equal(dualSearchOn({ compareOn: true, cotoEnabled: true, diaEnabled: false, retailer: 'dia' }), false);
    assert.equal(dualCheckoutStamp({ demoOn: true, cotoEnabled: true, diaEnabled: false }), false);
    assert.equal(autoCompareOn({ compareOn: true, cotoEnabled: true, diaEnabled: false }), false);

    let mcp = 0;
    const events: UiEvent[] = [];
    const cache = emptyCache();
    const searched = await searchProductsForSession({
      compareOn: true,
      cotoEnabled: true,
      diaEnabled: false,
      retailer: 'dia',
      id: 'dia-off',
      query: 'leche',
      cache,
      emit: (event) => events.push(event),
      searcher: {
        async search() {
          return [cotoHit()];
        },
      },
      callMcp: async (use) => {
        mcp += 1;
        assert.equal(use.name, 'search_products');
        return { products: [] };
      },
    });
    assert.equal(mcp, 0);
    assert.equal(searched.isError, false);
    const note = searched.content;
    assert.match(note, /c1/);
    const finished = events[1];
    if (finished?.t !== 'search_compare' || finished.status === 'pending') {
      assert.fail('expected Coto hits');
    }
    assert.deepEqual(finished.chains, ['coto']);
    assert.equal(finished.dia.length, 0);
    assert.equal(finished.coto[0]?.id, 'c1');

    const loop = read('lib/agent/loop.ts');
    const at = loop.indexOf("plan === 'none' || plan === 'coto'");
    const call = loop.indexOf('searchProductsForSession(', at);
    assert.ok(at !== -1 && call > at);
    assert.match(loop, /soloDia = demoOn && !retailers\.enabled\.coto/);
  });

  it('keeps an existing Día cart and adds no Día line', async () => {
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
    const calls: Array<{ name: string; input: Record<string, unknown> }> = [];
    const steer = await runCotoAddSteer({
      diaOn: false,
      order: 'dia',
      cart: cache.cart,
      call: async (name, input) => {
        calls.push({ name, input });
        if (name === 'choose_retailer' && input.replace_cart !== true) return { isError: true };
        return { isError: false };
      },
    });
    assert.equal(steer.proceed, true);
    assert.equal(steer.notice, DIA_LINES_CLOSED);
    assert.deepEqual(
      calls.map((row) => row.input),
      [{ retailer: 'coto' }, { retailer: 'coto', replace_cart: true }],
    );
    assert.equal(cache.cart.lines.length, 1);
    assert.equal(cache.cart.lines[0]?.skuId, 'd1');
    assert.match(read('lib/agent/loop.ts'), /appendCompareNote\(result\.content, closedDia\)/);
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

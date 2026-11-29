import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { retailerSearch } from '../config.ts';

describe('retailerSearch', () => {
  it('defaults to Día then Coto, both enabled', () => {
    assert.deepEqual(retailerSearch({}), {
      order: ['dia', 'coto'],
      enabled: { dia: true, coto: true },
    });
  });

  it('keeps Día on when the field is missing, and returns a both-false row as stored', () => {
    assert.equal(retailerSearch({ retailer_search: { enabled: { coto: false } } }).enabled.dia, true);
    assert.equal(retailerSearch({ retailer_search: { enabled: { dia: true, coto: true } } }).enabled.dia, true);
    assert.equal(retailerSearch({ retailer_search: { enabled: { dia: false, coto: true } } }).enabled.dia, false);
    assert.deepEqual(retailerSearch({ retailer_search: { enabled: { dia: false, coto: false } } }).enabled, {
      dia: false,
      coto: false,
    });
  });

  it('honours order and enabled from the config row', () => {
    assert.deepEqual(
      retailerSearch({
        retailer_search: { order: ['coto', 'dia'], enabled: { dia: true, coto: false } },
      }),
      { order: ['coto', 'dia'], enabled: { dia: true, coto: false } },
    );
  });
});

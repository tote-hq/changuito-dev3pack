/**
 * The `retailer_search` write check, with no database.
 * Día may be off. Both chains off is rejected. A warning is printed by the CLI.
 */

export function checkRetailerSearch(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'retailer_search must be JSON like {"order":["dia","coto"],"enabled":{"dia":true,"coto":true}}' };
  }
  const order = value.order;
  const enabled = value.enabled;
  if (!Array.isArray(order) || order.length === 0 || !order.every((r) => r === 'dia' || r === 'coto')) {
    return { ok: false, error: 'retailer_search.order must be a non-empty array of "dia" | "coto"' };
  }
  if (!enabled || typeof enabled !== 'object' || typeof enabled.dia !== 'boolean' || typeof enabled.coto !== 'boolean') {
    return { ok: false, error: 'retailer_search.enabled must be { dia: boolean, coto: boolean }' };
  }
  if (enabled.dia === false && enabled.coto === false) {
    return { ok: false, error: 'enabled.dia and enabled.coto cannot both be false' };
  }
  const describe = () =>
    `search order ${order.join(' → ')}; Día ${enabled.dia ? 'on' : 'off'}, Coto ${enabled.coto ? 'on' : 'off'}`;
  const warning =
    enabled.dia === false
      ? 'with Día off there is no Día vs Coto compare and no Solo Coto mode seeded from Día'
      : undefined;
  return { ok: true, describe, warning };
}

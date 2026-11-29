import type { QuoteResult, Ramp, UnavailableReason } from './ramp.ts';
import { rampMissingReason } from './ramp.ts';

/** Public Unavailable sentence. The machine reason stays off this string. */
export const UNAVAILABLE_COPY = 'The payment service is unavailable. Nothing was charged.';

/** Agreed Spanish line on the ticket. The rest of the app stays in English. */
export const CONCEPT = 'compra de supermercado para un amigo';
/** One quote cannot send more than this many USDC. */
export const USDC_CAP = 5;

export type Row = {
  id: string;
  wallet: string;
  amount_ars: number;
  concept: string;
  expires_at: string;
  ramp_order_id: string | null;
  /** Signed treasury transaction after claim. Null on a fresh quote. Not an order link. */
  ramp_link: string | null;
  quoted_usdc: number | null;
  status: string;
};

export type Patch = {
  ramp_order_id: string;
  ramp_link: string | null;
  quoted_usdc: number;
  status: string;
};

export type View =
  | { kind: 'missing' }
  | { kind: 'mismatch' }
  | { kind: 'expired' }
  | { kind: 'over_limit' }
  | { kind: 'under_minimum' }
  | { kind: 'unavailable'; reason: UnavailableReason }
  | {
      kind: 'pay';
      id: string;
      concept: string;
      amountArs: number;
      quotedUsdc: number;
      wallet: string;
      status: string;
    };

export type Opened = { view: View; patch: Patch | null };

/**
 * Decides what the payer sees. The amount and the wallet come from the row.
 * The query wallet has to match, so a rewritten link cannot pay a different address.
 * A quote that succeeds becomes a simulated ticket. Orders are never created.
 */
export async function openFunding(
  row: Row | null,
  queryWallet: string,
  now: Date,
  ramp: Ramp | null,
): Promise<Opened> {
  if (!row) return { view: { kind: 'missing' }, patch: null };
  if (!queryWallet || queryWallet !== row.wallet) return { view: { kind: 'mismatch' }, patch: null };
  if (row.ramp_order_id) return { view: payView(row), patch: null };
  if (now.getTime() > Date.parse(row.expires_at)) return { view: { kind: 'expired' }, patch: null };
  if (!ramp) return { view: { kind: 'unavailable', reason: rampMissingReason() }, patch: null };

  const routes = await ramp.routes();
  if (!routes.ok) return { view: { kind: 'unavailable', reason: routes.reason }, patch: null };
  const linked = await ramp.linkWallet(row.wallet);
  if (!linked.ok) return { view: { kind: 'unavailable', reason: linked.reason }, patch: null };

  const quote: QuoteResult = await ramp.quote(row.amount_ars);
  if (!quote.ok) {
    if (quote.reason === 'too_large' || quote.reason === 'no_liquidity') {
      return { view: { kind: 'over_limit' }, patch: null };
    }
    if (quote.reason === 'too_small') return { view: { kind: 'under_minimum' }, patch: null };
    return { view: { kind: 'unavailable', reason: quote.reason }, patch: null };
  }
  if (quote.usdc > USDC_CAP) return { view: { kind: 'over_limit' }, patch: null };

  const patch: Patch = {
    ramp_order_id: `sim-${row.id}`,
    ramp_link: null,
    quoted_usdc: quote.usdc,
    status: 'quoted',
  };
  return {
    view: {
      kind: 'pay',
      id: row.id,
      concept: CONCEPT,
      amountArs: row.amount_ars,
      quotedUsdc: quote.usdc,
      wallet: row.wallet,
      status: 'quoted',
    },
    patch,
  };
}

function payView(row: Row): View {
  if (!row.ramp_order_id || row.quoted_usdc === null) {
    return { kind: 'unavailable', reason: 'partial_row' };
  }
  return {
    kind: 'pay',
    id: row.id,
    concept: CONCEPT,
    amountArs: row.amount_ars,
    quotedUsdc: row.quoted_usdc,
    wallet: row.wallet,
    status: row.status,
  };
}

export function statusCopy(status: string): string {
  if (status === 'paid') return '¡Listo! Ya podés cerrar esta página y volver a Changuito.';
  if (status === 'transfer_signed') return 'Enviando USDC.';
  if (status === 'quoted') return 'Esperando la transferencia.';
  if (status === 'completed') return 'The payment is in. You can close this window.';
  if (status === 'received') return 'Transfer received.';
  if (status === 'paying') return 'Sending USDC.';
  if (status === 'error' || status === 'refunded' || status === 'expired') return 'The payment did not complete.';
  return 'Waiting for the transfer.';
}

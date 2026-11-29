import { USDC_CAP } from '../../../lib/funding.ts';
import { base58Decode, buildTreasuryTransfer } from '../../../lib/spl-transfer.ts';
import { getStore } from '../../../lib/store.ts';

/**
 * Signs a treasury USDC transfer and returns the wire transaction.
 * The browser submits it. This route does not call a Solana RPC.
 */
export async function POST(req: Request): Promise<Response> {
  let body: { id?: unknown; wallet?: unknown; blockhash?: unknown; payer?: unknown };
  try {
    body = (await req.json()) as { id?: unknown; wallet?: unknown; blockhash?: unknown; payer?: unknown };
  } catch {
    return fail('bad_request', 400);
  }
  const id = typeof body.id === 'string' ? body.id : '';
  const wallet = typeof body.wallet === 'string' ? body.wallet : '';
  const blockhash = typeof body.blockhash === 'string' ? body.blockhash : '';
  const payer = payerKey(body.payer);
  if (!id || !wallet || !payer) return fail('bad_request', 400);

  const store = getStore();
  const row = await store.get(id);
  if (!row) return fail('not_found', 404);
  if (wallet !== row.wallet) return fail('mismatch', 403);
  if (Date.now() > Date.parse(row.expires_at)) return fail('expired', 410);
  if (!row.ramp_order_id) return fail('no_order', 409);
  if (row.quoted_usdc == null || !Number.isFinite(row.quoted_usdc) || row.quoted_usdc <= 0 || row.quoted_usdc > USDC_CAP) {
    return fail('over_limit', 422);
  }

  if (row.status === 'transfer_signed') {
    if (!row.ramp_link) return fail('partial_row', 409);
    return Response.json({ tx: row.ramp_link });
  }
  if (row.status !== 'quoted') return fail('bad_status', 409);
  if (!blockhash) return fail('bad_request', 400);

  const secret = process.env.TREASURY_SOLANA_SECRET?.trim() ?? '';
  if (!secret) return fail('unavailable', 500);

  let signed: string;
  try {
    signed = buildTreasuryTransfer({
      secret,
      destination: row.wallet,
      usdc: row.quoted_usdc,
      blockhash,
      payer,
      id,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : 'unavailable';
    const known = code === 'wrong_treasury' || code === 'over_limit' || code === 'bad_amount' || code === 'blockhash';
    return fail(known ? code : 'unavailable', code === 'blockhash' ? 400 : 500);
  }

  const stored = await store.claimTransfer(id, signed);
  if (!stored) return fail('conflict', 409);
  return Response.json({ tx: stored });
}

function payerKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const raw = base58Decode(trimmed);
    if (raw.length !== 32) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function fail(code: string, status: number): Response {
  console.warn(`[pay] treasury-transfer ${code}`);
  return Response.json({ error: code }, { status });
}

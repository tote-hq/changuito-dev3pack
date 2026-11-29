import { readSessionUser } from '@/lib/session-match';
import { chainFlags } from '@/lib/config';
import {
  arsCentavosToUsdcBase,
  custodySecretsReady,
  latestCustodySignature,
  selectedChain,
} from '@/lib/custody';
import { rowForCart } from '@/lib/custody-db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EMPTY = {
  chain: null,
  configured: false,
  stellarEnabled: false,
  status: null,
  signature: null,
  lockAmount: null,
  programId: null,
  usdcBase: null,
  solLamports: null,
};

/** Reads the custody row. It does not call Solana and it never writes a status. */
export async function GET(req: Request): Promise<Response> {
  const user = await readSessionUser(req);
  if (!user.ok) return Response.json(EMPTY);
  const url = new URL(req.url);
  const cartId = url.searchParams.get('cartId') ?? '';
  const centavos = Number(url.searchParams.get('centavos'));
  const flags = await chainFlags();
  const chain = selectedChain(flags, null);
  const programId = process.env.SOLANA_ESCROW_ID?.trim() ?? '';
  const rpcUrl = process.env.SOLANA_RPC_URL?.trim() ?? '';
  const rate = process.env.USDC_ARS_RATE?.trim() ?? '';
  const configured = custodySecretsReady({ SOLANA_ESCROW_ID: programId, SOLANA_RPC_URL: rpcUrl, USDC_ARS_RATE: rate });
  const row = cartId.startsWith('coto-') ? await rowForCart(cartId).catch(() => null) : null;
  let lockAmount: string | null = null;
  if (configured && Number.isSafeInteger(centavos) && centavos > 0) {
    const base = arsCentavosToUsdcBase(centavos, rate);
    lockAmount = base === null ? null : base.toString();
  }
  return Response.json({
    chain,
    configured,
    stellarEnabled: flags.stellar,
    status: row?.status ?? null,
    signature: row
      ? latestCustodySignature({
          custody_status: row.status,
          custody_lock_sig: row.lockSig,
          custody_settle_sig: row.settleSig,
          custody_refund_sig: row.refundSig,
        })
      : null,
    lockAmount,
    programId: programId || null,
    usdcBase: null,
    solLamports: null,
  });
}

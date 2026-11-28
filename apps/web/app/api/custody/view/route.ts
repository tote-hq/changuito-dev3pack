import { USDC_MINT } from '@/lib/funding-link';
import { readSessionUser } from '@/lib/session-match';
import { chainFlags } from '@/lib/config';
import {
  arsCentavosToUsdcBase,
  custodySecretsReady,
  latestCustodySignature,
  selectedChain,
} from '@/lib/custody';
import { solLamports, usdcBaseUnits } from '@/lib/custody-chain';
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
  usdcBase: null,
  solLamports: null,
};

/** Reads the row and the balances. It never writes a custody status. */
export async function GET(req: Request): Promise<Response> {
  const user = await readSessionUser(req);
  if (!user.ok) return Response.json(EMPTY);
  const url = new URL(req.url);
  const cartId = url.searchParams.get('cartId') ?? '';
  const wallet = url.searchParams.get('wallet') ?? '';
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
  let usdcBase: string | null = null;
  let lamports: number | null = null;
  if (configured && chain === 'solana' && wallet) {
    try {
      const base = await usdcBaseUnits(rpcUrl, wallet, USDC_MINT);
      usdcBase = base === null ? null : base.toString();
      lamports = await solLamports(rpcUrl, wallet);
    } catch {
      usdcBase = null;
      lamports = null;
    }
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
    usdcBase,
    solLamports: lamports,
  });
}

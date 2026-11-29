/**
 * Mint `chg_user` from a SIWS signature. This is not `ensureUserCookie`:
 * that path is SEP-53 and a Solana pubkey must not be passed into it.
 */
import { identifyWallet } from './posthog.ts';
import { siwsLoginMessage } from './siws-message.ts';

export type SiwsSigner = (message: string) => Promise<string | null>;

let pending: { address: string; done: Promise<boolean> } | null = null;
let readyAddress: string | null = null;
let generation = 0;

function start(address: string, sign: SiwsSigner): Promise<boolean> {
  const gen = generation;
  const message = siwsLoginMessage(address, Date.now());
  const done = sign(message)
    .then((signature) =>
      signature
        ? fetch('/api/session/login', {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ address, proof: { message, signature } }),
          }).then(async (response) => {
            if (!response.ok || gen !== generation) return false;
            let analyticsId: unknown;
            try {
              const body = (await response.json()) as { analyticsId?: unknown } | null;
              analyticsId = body?.analyticsId;
            } catch {
              analyticsId = undefined;
            }
            if (gen !== generation) return false;
            if (typeof analyticsId === 'string') identifyWallet(analyticsId);
            return true;
          })
        : false,
    )
    .catch(() => false)
    .then((ok) => {
      if (ok) readyAddress = address;
      if (pending?.done === done) pending = null;
      return ok;
    });
  pending = { address, done };
  return done;
}

/** Resolves true when the server stored `chg_user` for this pubkey. Never rejects. */
export function ensureSolanaUserCookie(
  address: string,
  sign: SiwsSigner,
  opts?: { force?: boolean },
): Promise<boolean> {
  const force = opts?.force === true;
  if (!force && readyAddress === address) return Promise.resolve(true);
  if (pending?.address === address) {
    if (!force) return pending.done;
    return pending.done.then((ok) => (ok ? true : start(address, sign)));
  }
  if (force) readyAddress = null;
  return start(address, sign);
}

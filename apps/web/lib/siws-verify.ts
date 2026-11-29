/**
 * Server check for a SIWS login. ed25519 over the raw message bytes.
 * The Stellar SEP-53 verifier stays in wallet-proof-verify.ts.
 */
import { createPublicKey, verify } from 'node:crypto';

import { base58Decode } from './funding-link.ts';
import { parseSiwsLoginMessage, SIWS_SKEW_MS, SIWS_TTL_MS } from './siws-message.ts';

export function isSolanaPubkey(address: string): boolean {
  try {
    return base58Decode(address).length === 32;
  } catch {
    return false;
  }
}

export function verifySiwsSignature(address: string, message: string, signatureB64: string): boolean {
  try {
    const pub = base58Decode(address);
    if (pub.length !== 32) return false;
    const signature = Buffer.from(signatureB64, 'base64');
    if (signature.length !== 64) return false;
    const key = createPublicKey({
      key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub)]),
      format: 'der',
      type: 'spki',
    });
    return verify(null, Buffer.from(message, 'utf8'), key, signature);
  } catch {
    return false;
  }
}

export type SiwsVerdict =
  | { ok: true }
  | { ok: false; error: 'proof_missing' | 'proof_invalid' | 'proof_expired' };

export function verifySiwsLogin(args: {
  address: string;
  message: string;
  signature: string;
  now: number;
}): SiwsVerdict {
  if (!args.message || !args.signature) return { ok: false, error: 'proof_missing' };
  const parsed = parseSiwsLoginMessage(args.message);
  if (!parsed || parsed.address !== args.address) return { ok: false, error: 'proof_invalid' };
  const age = args.now - parsed.issuedAt;
  if (age > SIWS_TTL_MS || age < -SIWS_SKEW_MS) return { ok: false, error: 'proof_expired' };
  if (!verifySiwsSignature(args.address, args.message, args.signature)) return { ok: false, error: 'proof_invalid' };
  return { ok: true };
}

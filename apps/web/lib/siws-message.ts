/**
 * The login message a Solana wallet signs for `chg_user`.
 *
 * SIWS is ed25519 over these exact bytes. The server parses the same shape,
 * so a SEP-53 message cannot pass as a Solana login. No imports: the browser
 * bundle and the verifier both load this file.
 */

export const SIWS_TTL_MS = 5 * 60_000;
export const SIWS_SKEW_MS = 60_000;

export function siwsLoginMessage(address: string, issuedAt: number): string {
  return [
    'sol.changuito.me wants you to sign in with your Solana account:',
    address,
    '',
    'Changuito: iniciar sesión',
    '',
    'URI: https://sol.changuito.me',
    'Version: 1',
    'Chain ID: solana:devnet',
    'Nonce: login',
    `Issued At: ${new Date(issuedAt).toISOString()}`,
  ].join('\n');
}

const PATTERN =
  /^sol\.changuito\.me wants you to sign in with your Solana account:\n([1-9A-HJ-NP-Za-km-z]{32,44})\n\nChanguito: iniciar sesión\n\nURI: https:\/\/sol\.changuito\.me\nVersion: 1\nChain ID: solana:devnet\nNonce: login\nIssued At: (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)$/;

export function parseSiwsLoginMessage(message: string): { address: string; issuedAt: number } | null {
  const match = PATTERN.exec(message);
  if (!match) return null;
  const issuedAt = Date.parse(match[2]!);
  if (!Number.isFinite(issuedAt)) return null;
  return { address: match[1]!, issuedAt };
}

/** Today's aisle flips at midnight in Argentina (fixed UTC-3). */

export function aisleSeed(input: unknown, now = new Date()): string {
  if (typeof input === 'string') {
    const trimmed = input.trim().slice(0, 64);
    if (/^[A-Za-z0-9._:-]+$/.test(trimmed)) return trimmed;
  }
  const local = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  const year = local.getUTCFullYear();
  const month = String(local.getUTCMonth() + 1).padStart(2, '0');
  const day = String(local.getUTCDate()).padStart(2, '0');
  return `dia-${year}-${month}-${day}`;
}

export function cleanCallsign(value: unknown): string {
  if (typeof value !== 'string') return 'jugador';
  const trimmed = value.trim().slice(0, 32).replace(/[^\p{L}\p{N} _.-]/gu, '');
  return trimmed || 'jugador';
}

export function newId(prefix: string): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i]!.toString(16).padStart(2, '0');
  return prefix + hex;
}

export function bearer(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

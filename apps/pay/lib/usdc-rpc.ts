/**
 * Sum of parsed USDC ui amounts from a getTokenAccountsByOwner body.
 * An empty account list is zero. A missing body, an RPC error, or an
 * unreadable amount is null, not zero. A null read never counts as a rise.
 */

function tokenUiAmount(row: unknown): number | null {
  const token = (row as {
    account?: { data?: { parsed?: { info?: { tokenAmount?: { uiAmount?: unknown; uiAmountString?: unknown } } } } };
  }).account?.data?.parsed?.info?.tokenAmount;
  const amount = token?.uiAmount;
  if (typeof amount === 'number' && Number.isFinite(amount)) return amount;
  // Circle's devnet RPC often leaves uiAmount null and puts the figure in uiAmountString.
  const text = token?.uiAmountString;
  if (typeof text !== 'string' || text.trim() === '') return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

export function usdcFromRpc(body: unknown): number | null {
  if (!body || typeof body !== 'object') return null;
  if ('error' in body && (body as { error?: unknown }).error) return null;
  const value = (body as { result?: { value?: unknown } }).result?.value;
  if (!Array.isArray(value)) return null;
  let total = 0;
  for (const row of value) {
    const amount = tokenUiAmount(row);
    if (amount === null) return null;
    total += amount;
  }
  return total;
}

/** True when the destination balance rose by the quoted USDC. A null read is never a success. */
export function usdcRose(before: number | null, after: number | null, quoted: number): boolean {
  if (before === null || after === null) return false;
  if (!Number.isFinite(before) || !Number.isFinite(after) || !Number.isFinite(quoted)) return false;
  return after - before >= quoted - 1e-6;
}

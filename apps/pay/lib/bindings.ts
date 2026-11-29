/**
 * Copy Worker bindings onto the names the pay app already reads.
 *
 * Hyperdrive's connection string becomes DATABASE_URL. The ramp token, the
 * Pollar external user id, and the treasury secret are copied the same way.
 * A missing or blank value is left untouched. None of them is logged.
 */
export function applyPayBindings(cfEnv: unknown): void {
  if (!cfEnv || typeof cfEnv !== 'object') return;
  const record = cfEnv as Record<string, unknown>;
  const url = connectionString(record.HYPERDRIVE);
  if (url) process.env.DATABASE_URL = url;
  copyString(record, 'SANDBOX_RAMP_TOKEN');
  copyString(record, 'POLLAR_EXTERNAL_USER_ID');
  copyString(record, 'TREASURY_SOLANA_SECRET');
}

function copyString(record: Record<string, unknown>, key: string): void {
  const value = record[key];
  if (typeof value === 'string' && value.trim()) process.env[key] = value;
}

function connectionString(hyperdrive: unknown): string | undefined {
  if (!hyperdrive || typeof hyperdrive !== 'object') return undefined;
  const url = (hyperdrive as { connectionString?: unknown }).connectionString;
  if (typeof url !== 'string' || !url.trim()) return undefined;
  return url;
}

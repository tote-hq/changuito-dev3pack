/**
 * Copy Worker bindings onto the names the pay app already reads.
 *
 * Hyperdrive's connection string becomes DATABASE_URL. The sandbox ramp token
 * becomes SANDBOX_RAMP_TOKEN. A missing or blank value is left untouched, and
 * the token is never logged.
 */
export function applyPayBindings(cfEnv: unknown): void {
  if (!cfEnv || typeof cfEnv !== 'object') return;
  const record = cfEnv as Record<string, unknown>;
  const url = connectionString(record.HYPERDRIVE);
  if (url) process.env.DATABASE_URL = url;
  const token = record.SANDBOX_RAMP_TOKEN;
  if (typeof token === 'string' && token.trim()) process.env.SANDBOX_RAMP_TOKEN = token;
}

function connectionString(hyperdrive: unknown): string | undefined {
  if (!hyperdrive || typeof hyperdrive !== 'object') return undefined;
  const url = (hyperdrive as { connectionString?: unknown }).connectionString;
  if (typeof url !== 'string' || !url.trim()) return undefined;
  return url;
}

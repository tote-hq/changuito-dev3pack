import { demoCheckout } from '../../../lib/config.ts';
import { getStore, runInStoreRequest, type FundingStore } from '../../../lib/store.ts';

type FlagReader = () => Promise<boolean>;

let flagReader: FlagReader | null = null;
let storeReader: (() => FundingStore) | null = null;

export function __setDemoPaidForTests(next: { flag?: FlagReader | null; store?: (() => FundingStore) | null }): void {
  if ('flag' in next) flagReader = next.flag ?? null;
  if ('store' in next) storeReader = next.store ?? null;
}

/**
 * Demo checkout only. Marks the funding request paid.
 * When the flag is off this returns 404 and writes nothing.
 */
export async function POST(req: Request): Promise<Response> {
  return runInStoreRequest(() => handle(req));
}

async function handle(req: Request): Promise<Response> {
  let body: { id?: unknown };
  try {
    body = (await req.json()) as { id?: unknown };
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) return Response.json({ error: 'bad_request' }, { status: 400 });

  const on = flagReader ? await flagReader() : await demoCheckout();
  if (!on) return Response.json({ error: 'not_found' }, { status: 404 });

  const store = storeReader ? storeReader() : getStore();
  const row = await store.get(id);
  if (!row) return Response.json({ error: 'not_found' }, { status: 404 });
  if (row.status === 'paid') return Response.json({ ok: true, status: 'paid' });
  if (Date.now() > Date.parse(row.expires_at)) {
    return Response.json({ error: 'expired' }, { status: 409 });
  }
  const wrote = await store.markPaid(id);
  if (!wrote) return Response.json({ error: 'not_found' }, { status: 404 });
  return Response.json({ ok: true, status: 'paid' });
}

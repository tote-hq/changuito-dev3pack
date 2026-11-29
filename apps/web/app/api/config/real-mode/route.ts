import { realModeVisible } from '../../../../lib/config.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Whether the chooser may offer Real mode. Missing config reads as off. */
export async function GET(): Promise<Response> {
  return Response.json({ visible: await realModeVisible() }, { headers: { 'cache-control': 'no-store' } });
}

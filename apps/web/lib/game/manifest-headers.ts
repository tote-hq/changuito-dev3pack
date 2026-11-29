/**
 * The agent manifest is plain markdown. The static file arrives from the asset
 * layer as `text/markdown` with no charset, so a reader that does not assume
 * UTF-8 shows the accents in the title as mojibake. The Worker stamps the
 * charset on the way out, whatever layer produced the body.
 */
export const MANIFEST_PATH = '/BYTE_GAME.md';
export const MANIFEST_TYPE = 'text/markdown; charset=utf-8';

export function withManifestCharset(request: Request, response: Response): Response {
  if (new URL(request.url).pathname !== MANIFEST_PATH) return response;
  const type = response.headers.get('content-type') ?? '';
  if (!/^text\/markdown/i.test(type) || /charset=/i.test(type)) return response;
  const headers = new Headers(response.headers);
  headers.set('content-type', MANIFEST_TYPE);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

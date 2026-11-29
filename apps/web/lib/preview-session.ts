/**
 * Local visual review only. A `?previewSession=real|test` query paints the
 * signed-in chrome without a real account, so screenshots can be taken
 * without personal data. It is a no-op on any host that is not localhost.
 */
export type PreviewKind = 'real' | 'test';

export function isLocalPreviewHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

export function previewSessionFrom(search: string, hostname: string): PreviewKind | null {
  if (!isLocalPreviewHost(hostname)) return null;
  const value = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get(
    'previewSession',
  );
  return value === 'real' || value === 'test' ? value : null;
}

export function previewSessionUrl(kind: PreviewKind, current = '/'): string {
  const url = new URL(current, 'http://localhost');
  url.searchParams.set('previewSession', kind);
  return `${url.pathname}?${url.searchParams.toString()}`;
}

export function clearPreviewSessionUrl(current = '/'): string {
  const url = new URL(current, 'http://localhost');
  url.searchParams.delete('previewSession');
  const query = url.searchParams.toString();
  return query ? `${url.pathname}?${query}` : url.pathname;
}

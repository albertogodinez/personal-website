import { Effect } from 'effect';
import { CoverUnavailable, type Cover, type ReadCover } from './proxy.ts';

const upstreamHeaders = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
};
const maxBytes = 20_000_000;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const redirectHosts = new Set(['up.raindrop.io', 'rdl.ink', 'pbs.twimg.com', 'i.ytimg.com', 'jf.x.com']);
const redirectDomains = ['cdninstagram.com', 'fbcdn.net'];

function canFollowRedirect(from: URL, to: URL): boolean {
  return to.protocol === 'https:' && !to.username && !to.password && !to.port && (
    from.hostname === to.hostname ||
    (redirectHosts.has(from.hostname) && (
      redirectHosts.has(to.hostname) ||
      redirectDomains.some((domain) => to.hostname === domain || to.hostname.endsWith('.' + domain))
    ))
  );
}

async function fetchUpstream(source: string, fetchResource: typeof fetch): Promise<Response> {
  let url = new URL(source);
  const signal = AbortSignal.timeout(8_000);
  for (let redirects = 0; redirects <= 4; redirects++) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Inspect each redirect before following it.
    const response = await fetchResource(url, { redirect: 'manual', signal, headers: upstreamHeaders });
    if (!redirectStatuses.has(response.status)) return response;

    const location = response.headers.get('Location');
    // oxlint-disable-next-line eslint/no-await-in-loop -- Close the redirect body before the next request.
    await response.body?.cancel();
    if (!location) throw new CoverUnavailable({ reason: 'upstream-invalid-redirect' });
    const next = new URL(location, url);
    if (!canFollowRedirect(url, next)) throw new CoverUnavailable({ reason: 'upstream-redirect-denied' });
    url = next;
  }
  throw new CoverUnavailable({ reason: 'upstream-too-many-redirects' });
}

async function readBytes(response: Response): Promise<ArrayBuffer> {
  if (Number(response.headers.get('Content-Length')) > maxBytes) {
    await response.body?.cancel();
    throw new CoverUnavailable({ reason: 'upstream-too-large' });
  }

  let length = 0;
  const cappedStream = response.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      length += chunk.byteLength;
      if (length > maxBytes) throw new CoverUnavailable({ reason: 'upstream-too-large' });
      controller.enqueue(chunk);
    },
  }));
  return new Response(cappedStream).arrayBuffer();
}

export function readCover(
  fetchAsset: (path: string) => Promise<Response>,
  fetchResource: typeof fetch = fetch,
): ReadCover {
  return (cover: Cover) => Effect.tryPromise({
    try: async () => {
      const response = cover.path ? await fetchAsset(cover.path) : await fetchUpstream(cover.url, fetchResource);
      if (!response.ok) {
        await response.body?.cancel();
        throw new CoverUnavailable({ reason: 'upstream-' + response.status });
      }
      const type = response.headers.get('Content-Type')?.split(';')[0]?.toLowerCase();
      if (!type || !['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(type)) {
        await response.body?.cancel();
        throw new CoverUnavailable({ reason: 'upstream-unsupported-type' });
      }
      return { bytes: await readBytes(response), type };
    },
    catch: (error) => error instanceof CoverUnavailable ? error : new CoverUnavailable({ reason: 'fetch-failed' }),
  });
}

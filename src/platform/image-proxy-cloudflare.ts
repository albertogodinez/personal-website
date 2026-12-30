import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getMoodboardItems } from '../components/moodboard/data-adapter';

const coverUrls = new Set(getMoodboardItems().map((item) => item.mediaUrl));
const resizeWidth = 512;
const maxBytes = 20_000_000;
const maxRedirects = 4;
const safeRedirectHosts = new Set(['up.raindrop.io', 'rdl.ink', 'pbs.twimg.com', 'i.ytimg.com', 'jf.x.com']);
const safeRedirectDomains = ['cdninstagram.com', 'fbcdn.net'];
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const transparentPng = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII='),
  (byte) => byte.charCodeAt(0),
);

const upstreamHeaders = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
};

class CoverUnavailable extends Error {}

function isHttpsSource(url: URL) {
  return url.protocol === 'https:' && !url.username && !url.password && !url.port;
}

function canFollowRedirect(from: URL, next: URL) {
  return isHttpsSource(next) && (
    from.hostname === next.hostname ||
    (safeRedirectHosts.has(from.hostname) && (
      safeRedirectHosts.has(next.hostname) ||
      safeRedirectDomains.some((domain) => next.hostname === domain || next.hostname.endsWith('.' + domain))
    ))
  );
}

async function fetchSource(url: URL, signal: AbortSignal, redirectsLeft = maxRedirects): Promise<Response> {
  const response = await fetch(url, { headers: upstreamHeaders, redirect: 'manual', signal });
  if (!redirectStatuses.has(response.status)) return response;

  const location = response.headers.get('Location');
  await response.body?.cancel();
  if (!location) throw new CoverUnavailable('upstream-invalid-redirect');
  if (redirectsLeft === 0) throw new CoverUnavailable('upstream-too-many-redirects');
  const next = new URL(location, url);
  if (!canFollowRedirect(url, next)) throw new CoverUnavailable('upstream-redirect-denied');
  return fetchSource(next, signal, redirectsLeft - 1);
}

async function readImage(response: Response): Promise<ArrayBuffer> {
  if (Number(response.headers.get('Content-Length')) > maxBytes) {
    await response.body?.cancel();
    throw new CoverUnavailable('upstream-too-large');
  }
  let size = 0;
  const stream = response.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > maxBytes) throw new CoverUnavailable('upstream-too-large');
      controller.enqueue(chunk);
    },
  }));
  return new Response(stream).arrayBuffer();
}

function imageResponse(body: BodyInit, type: string, fallbackReason?: string) {
  const headers = new Headers({
    'Content-Type': type,
    'Cache-Control': fallbackReason ? 'no-store' : 'public, max-age=604800',
    'Access-Control-Allow-Origin': '*',
  });
  if (fallbackReason) headers.set('X-Proxy-Fallback', fallbackReason);
  return new Response(body, { headers });
}

function fallback(reason: string) {
  return imageResponse(transparentPng, 'image/png', reason);
}

export const GET: APIRoute = async ({ url }) => {
  const source = url.searchParams.get('url');
  if (!source) return new Response('Missing url parameter', { status: 400 });
  if (!coverUrls.has(source)) return new Response('Cover is outside the moodboard Manifest', { status: 403 });

  let bytes: ArrayBuffer;
  let type: string;
  try {
    const upstream = new URL(source);
    if (!isHttpsSource(upstream)) return fallback('upstream-invalid-url');
    const response = await fetchSource(upstream, AbortSignal.timeout(8_000));
    const contentType = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
    if (!response.ok || !contentType || !imageTypes.has(contentType)) {
      await response.body?.cancel();
      return fallback(response.ok ? 'upstream-unsupported-type' : 'upstream-' + response.status);
    }
    type = contentType;
    bytes = await readImage(response);
  } catch (error) {
    return fallback(error instanceof CoverUnavailable ? error.message : 'fetch-failed');
  }

  try {
    const image = await env.IMAGES.info(new Blob([bytes]).stream());
    if (!('width' in image)) return fallback('invalid-cover');
    if (image.width <= resizeWidth || url.searchParams.get('variant') === 'detail') return imageResponse(bytes, type);
  } catch {
    return fallback('invalid-cover');
  }

  try {
    const output = await env.IMAGES.input(new Blob([bytes]).stream())
      .transform({ width: resizeWidth })
      .output({ format: 'image/jpeg', quality: 82 });
    const resized = output.response();
    if (!resized.ok || !resized.body) return fallback('resize-failed');
    return imageResponse(resized.body, 'image/jpeg');
  } catch {
    return fallback('resize-failed');
  }
};

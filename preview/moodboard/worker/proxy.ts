import { Context, Data, Effect, Layer } from 'effect';
import approvedCovers from './approved-covers.json' with { type: 'json' };

export const proxyPath = '/api/proxy-image';
export const maxWidth = 512;
export const jpegQuality = 82;
const cacheControl = 'public, max-age=604800';
const transparentPng = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII='),
  (byte) => byte.charCodeAt(0),
);

export const fixtureCovers = {
  'https://moodboard-fixtures.invalid/large.png': { id: 'large', path: '/_preview-fixtures/large.png' },
  'https://moodboard-fixtures.invalid/small.png': { id: 'small', path: '/_preview-fixtures/small.png' },
  'https://moodboard-fixtures.invalid/missing.png': { id: 'missing', path: '/_preview-fixtures/missing.png' },
} as const;

export interface Cover {
  id: string;
  url: string;
  path?: string;
}

export class CoverUnavailable extends Data.TaggedError('CoverUnavailable')<{
  reason: string;
}> {}

export interface CoverBytes {
  bytes: ArrayBuffer;
  type: string;
}

export interface ImageCodec {
  info(bytes: ArrayBuffer): Effect.Effect<{ width: number }, CoverUnavailable>;
  resize(bytes: ArrayBuffer): Effect.Effect<Response, CoverUnavailable>;
}

interface ProxyResult {
  response: Response;
  outcome: 'retained' | 'resized' | 'fallback';
  reason?: string;
}

export type ReadCover = (cover: Cover) => Effect.Effect<CoverBytes, CoverUnavailable>;

export class ImageProxy extends Context.Service<ImageProxy, {
  get(cover: Cover): Effect.Effect<ProxyResult, CoverUnavailable>;
}>()('moodboard/ImageProxy') {}

export const imageProxyLayer = (read: ReadCover, codec: ImageCodec) =>
  Layer.succeed(ImageProxy, {
    get: (cover) =>
      Effect.gen(function* () {
        const { bytes, type } = yield* read(cover);
        const { width } = yield* codec.info(bytes);
        if (width <= maxWidth) {
          return { response: new Response(bytes, { headers: { 'Content-Type': type } }), outcome: 'retained' };
        }

        const response = yield* codec.resize(bytes);
        return { response, outcome: 'resized' };
      }),
  });

const fixtureByUrl: Readonly<Record<string, Omit<Cover, 'url'>>> = fixtureCovers;
const idByDigest: Readonly<Record<string, string>> = approvedCovers;

async function approve(url: string): Promise<Cover | undefined> {
  if (Object.hasOwn(fixtureByUrl, url)) {
    const fixture = fixtureByUrl[url];
    if (fixture) return { ...fixture, url };
  }

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const id = idByDigest[hex];
  return id ? { id, url } : undefined;
}

function fallback(reason: string): ProxyResult {
  return {
    response: new Response(transparentPng, { headers: { 'Content-Type': 'image/png' } }),
    outcome: 'fallback',
    reason,
  };
}

export interface ProxyTrace {
  trace: string;
  fixture: string;
  outcome: ProxyResult['outcome'];
  reason?: string;
}

export async function proxyImage(
  request: Request,
  layer: Layer.Layer<ImageProxy>,
  report: (trace: ProxyTrace) => void,
): Promise<Response> {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  }

  const url = new URL(request.url).searchParams.get('url');
  if (!url) return new Response('Missing url parameter', { status: 400 });

  const cover = await approve(url);
  if (!cover) return new Response('Source outside the preview fixture set', { status: 403 });

  const trace = crypto.randomUUID();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const proxy = yield* ImageProxy;
      const resolved = yield* proxy.get(cover).pipe(
        Effect.catchTag('CoverUnavailable', ({ reason }) => Effect.succeed(fallback(reason))),
      );
      yield* Effect.annotateCurrentSpan({
        'moodboard.fixture': cover.id,
        'moodboard.proxy_trace': trace,
        'moodboard.resize_outcome': resolved.outcome,
        ...(resolved.reason ? { 'moodboard.fallback_reason': resolved.reason } : {}),
      });
      return resolved;
    }).pipe(Effect.withSpan('moodboard.image_proxy'), Effect.provide(layer)),
  );

  report({ trace, fixture: cover.id, outcome: result.outcome, ...(result.reason ? { reason: result.reason } : {}) });
  const headers = new Headers(result.response.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', result.reason ? 'no-store' : cacheControl);
  headers.set('X-Proxy-Trace', trace);
  headers.set('X-Proxy-Fixture', cover.id);
  headers.set('X-Proxy-Outcome', result.outcome);
  if (result.reason) headers.set('X-Proxy-Fallback', result.reason);
  return new Response(result.response.body, { status: result.response.status, headers });
}

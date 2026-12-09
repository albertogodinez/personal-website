import { immutable } from '../content-pipeline/r2';
import type { BucketObject } from '../content-pipeline/r2';

type OutputFormat = 'image/avif' | 'image/webp' | 'image/jpeg';
export type ImagesBinding = {
  info(body: ReadableStream<Uint8Array>): Promise<{ width: number; height?: number } | { format: 'image/svg+xml' }>;
  input(body: ReadableStream<Uint8Array>): {
    transform(options: { width: number }): {
      output(options: { format: OutputFormat; quality: number }): Promise<{ response(): Response }>;
    };
  };
};

function negotiatedFormat(accept: string): OutputFormat {
  const preference = (mime: string) => {
    const entry = accept.split(',').map((type) => type.trim().split(';')).find(([type]) => type === mime);
    if (!entry) return 0;
    const weight = entry.slice(1).map((part) => part.trim()).find((part) => part.startsWith('q='));
    const quality = weight === undefined ? 1 : Number(weight.slice(2));
    return quality > 0 && quality <= 1 ? quality : 0;
  };
  const avif = preference('image/avif');
  const webp = preference('image/webp');
  if (avif && avif >= webp) return 'image/avif';
  return webp ? 'image/webp' : 'image/jpeg';
}

export function etagMatches(request: Request, etag: string) {
  return request.headers.get('If-None-Match')?.split(',')
    .some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag) ?? false;
}

export async function ownedImage(
  request: Request,
  object: BucketObject,
  images: ImagesBinding,
  width: number,
  type: string,
  hash: string,
  transform: boolean,
) {
  const format = negotiatedFormat(request.headers.get('Accept') ?? '');
  const headers = new Headers({
    'Cache-Control': immutable,
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
  });
  let body: ReadableStream<Uint8Array> | null = object.body;
  let etag = `"${hash}"`;
  if (transform) {
    headers.set('Vary', 'Accept');
    const [original, input] = object.body.tee();
    body = original;
    try {
      const result = await images.input(input).transform({ width }).output({ format, quality: 82 });
      const response = result.response();
      if (!response.ok || !response.body || response.headers.get('Content-Type') !== format) {
        await response.body?.cancel();
        throw new Error('Unexpected Images response');
      }
      void original.cancel();
      body = response.body;
      headers.set('Content-Type', format);
      etag = `"${hash}-${width}-82-${format.slice(6)}-v1"`;
    } catch {
      headers.set('Cache-Control', 'no-store');
    }
  }
  headers.set('ETag', etag);
  const notModified = etagMatches(request, etag);
  if (notModified || request.method === 'HEAD') {
    void body?.cancel();
    return new Response(null, { status: notModified ? 304 : 200, headers });
  }
  return new Response(body, { headers });
}

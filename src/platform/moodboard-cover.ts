import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { coverKey, isHash, missingCoverUrl } from '../content-pipeline/manifest';
import { readCurrent, readGeneration } from '../content-pipeline/publication';
import { ownedImage } from './owned-image';

const noStore = { 'Cache-Control': 'no-store' };

export const GET: APIRoute = async ({ params, request }) => {
  const { hash } = params;
  const bucket = env.CONTENT_MEDIA;
  if (!bucket || !isHash(hash)) return new Response(null, { status: 404, headers: noStore });
  try {
    const current = await readCurrent(bucket);
    if (!current) return new Response(null, { status: 404, headers: noStore });
    const matches = ({ cover }: (typeof current.manifest.items)[number]) =>
      cover.state === 'owned' && cover.hash === hash;
    let item = current.manifest.items.find(matches);
    if (!item && current.previous) {
      const previous = await readGeneration(bucket, current.previous);
      item = previous.items.find(matches);
    }
    if (!item || item.cover.state !== 'owned') return new Response(null, { status: 404, headers: noStore });
    const object = await bucket.get(coverKey(hash));
    const { type } = item.cover;
    if (!object || object.httpMetadata?.contentType !== type) {
      await object?.body.cancel();
      return new Response(null, { status: 302, headers: { ...noStore, Location: missingCoverUrl } });
    }
    return ownedImage(request, object, env.IMAGES, 512, type, hash, type !== 'image/gif');
  } catch {
    return new Response(null, { status: 503, headers: noStore });
  }
};

export const HEAD = GET;

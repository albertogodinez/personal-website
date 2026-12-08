import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { memorabiliaAsset } from '../content-pipeline/memorabilia';
import { ownedImage } from './owned-image';

export const GET: APIRoute = async ({ params, request }) => {
  const asset = memorabiliaAsset(params.id ?? '');
  if (!asset || params.hash !== asset.sha256 || !env.CONTENT_MEDIA) {
    return new Response(null, { status: 404 });
  }
  const object = await env.CONTENT_MEDIA.get(asset.key);
  if (!object || object.httpMetadata?.contentType !== asset.type) {
    await object?.body.cancel();
    return new Response(null, { status: 404 });
  }
  return ownedImage(request, object, env.IMAGES, 1000, asset.type, asset.sha256, true);
};

export const HEAD = GET;

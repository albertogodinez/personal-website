import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { toPublicManifest } from '../content-pipeline/manifest';
import { readCurrent } from '../content-pipeline/publication';
import { etagMatches } from './owned-image';

export const GET: APIRoute = async ({ request }) => {
  if (!env.CONTENT_MEDIA) return new Response(null, { status: 404 });
  try {
    const current = await readCurrent(env.CONTENT_MEDIA);
    if (!current) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const etag = `"${current.generation}"`;
    const headers = {
      'Cache-Control': 'public, max-age=30, must-revalidate',
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ETag: etag,
    };
    if (etagMatches(request, etag)) return new Response(null, { status: 304, headers });
    if (request.method === 'HEAD') return new Response(null, { headers });
    return Response.json(toPublicManifest(current.manifest), { headers });
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
};

export const HEAD = GET;

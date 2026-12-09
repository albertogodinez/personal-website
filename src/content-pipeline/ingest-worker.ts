import { syncContent } from './ingest.ts';
import { historicalExclusions } from './legacy-raindrop.ts';
import { isHash } from './manifest.ts';
import { rollback } from './publication.ts';
import type { ContentBucket } from './r2.ts';
import { readSource } from './source-pages.ts';
import type { ScanMode } from './source-pages.ts';
import type { ImagesBinding } from '../platform/owned-image.ts';

export type IngestEnv = {
  CONTENT_MEDIA: ContentBucket;
  IMAGES: ImagesBinding;
  SYNC_TRIGGER_TOKEN?: string;
  RAINDROP_COLLECTION_ID?: string;
  RAINDROP_API_TOKEN?: string;
  ARENA_CHANNEL_ID?: string;
  ARENA_API_TOKEN?: string;
};

const reconcile = '0 3 * * *';
const incremental = '17 * * * *';
export const schedules = [incremental, reconcile];
const encode = (input: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));

async function authorized(request: Request, token: string | undefined) {
  const authorization = request.headers.get('Authorization') ?? '';
  if (!token || !authorization.startsWith('Bearer ') || authorization.length > 4096) return false;
  const [provided, required] = await Promise.all([encode(authorization.slice(7)), encode(token)]);
  const expected = new Uint8Array(required);
  const mismatch = new Uint8Array(provided).reduce((result, byte, index) => result | (byte ^ expected[index]), 0);
  return mismatch === 0;
}

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}

function run(env: IngestEnv, mode: ScanMode, offset: number, dryRun: boolean) {
  return syncContent({
    bucket: env.CONTENT_MEDIA,
    sources: {
      raindrop: () => readSource('raindrop', env.RAINDROP_COLLECTION_ID, env.RAINDROP_API_TOKEN, mode, fetch),
      arena: () => readSource('arena', env.ARENA_CHANNEL_ID, env.ARENA_API_TOKEN, mode, fetch),
    },
    excludedRaindropIds: historicalExclusions,
    async probe(bytes) {
      const image = await env.IMAGES.info(new Blob([bytes]).stream());
      return 'width' in image && image.width > 0 && image.width <= 12_000 &&
        (image.height === undefined || (image.height > 0 && image.height <= 12_000));
    },
    coverOffset: offset,
    coverLimit: 12,
    dryRun,
    mode,
  });
}

export default {
  async fetch(request: Request, env: IngestEnv) {
    const url = new URL(request.url);
    if (url.pathname !== '/sync' && url.pathname !== '/rollback') return json({ error: 'not-found' }, 404);
    if (!await authorized(request, env.SYNC_TRIGGER_TOKEN)) return json({ error: 'unauthorized' }, 401);
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    try {
      if (url.pathname === '/rollback') {
        const hash = url.searchParams.get('generation');
        const etag = request.headers.get('If-Match')?.match(/^"([a-f0-9]{32,64})"$/)?.[1];
        if (!isHash(hash) || !etag) return json({ error: 'invalid-rollback' }, 400);
        const restored = await rollback(env.CONTENT_MEDIA, hash, etag);
        return json({ restored }, restored ? 200 : 409);
      }
      const mode = url.searchParams.get('mode') ?? 'incremental';
      const offset = Number(url.searchParams.get('offset') ?? 0);
      if ((mode !== 'full' && mode !== 'incremental') || !Number.isSafeInteger(offset) || offset < 0 || offset > 500) {
        return json({ error: 'invalid-sync' }, 400);
      }
      const report = await run(env, mode, offset, url.searchParams.get('dryRun') === '1');
      const failed = Object.values(report.sources).every((source) => source.error);
      return json(report, failed ? 502 : 200);
    } catch {
      return json({ error: 'content-operation-failed' }, 503);
    }
  },
  async scheduled(event: { cron: string; scheduledTime: number }, env: IngestEnv) {
    if (!schedules.includes(event.cron)) return;
    const isReconcile = event.cron === reconcile;
    const interval = isReconcile ? 86_400_000 : 3_600_000;
    const offset = (Math.floor(event.scheduledTime / interval) * 13) % 500;
    const report = await run(env, isReconcile ? 'full' : 'incremental', offset, false);
    // oxlint-disable-next-line eslint/no-console -- Scheduled invocations record aggregate results in Workers logs.
    console.info(JSON.stringify(report));
    if (Object.values(report.sources).every((source) => source.error)) throw new Error('Content sync sources unavailable');
  },
};

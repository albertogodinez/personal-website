import assert from 'node:assert/strict';
import test from 'node:test';
import raindrop from '../src/content/moodboard/raindrop-collection.json' with { type: 'json' };
import { normalizeArena } from '../src/content-pipeline/arena.ts';
import type { IngestEnv } from '../src/content-pipeline/ingest-worker.ts';
import worker from '../src/content-pipeline/ingest-worker.ts';
import { syncContent } from '../src/content-pipeline/ingest.ts';
import { historicalExclusions } from '../src/content-pipeline/legacy-raindrop.ts';
import { coverKey, parsePublicManifest, parseStoredManifest, pointerKey, sha256, toPublicManifest } from '../src/content-pipeline/manifest.ts';
import { readCurrent, rollback } from '../src/content-pipeline/publication.ts';
import type { BucketObject, ContentBucket, ObjectMetadata } from '../src/content-pipeline/r2.ts';
import { normalizeRaindrop } from '../src/content-pipeline/raindrop.ts';
import { readSource } from '../src/content-pipeline/source-pages.ts';

class MemoryBucket implements ContentBucket {
  objects = new Map<string, { body: string | ArrayBuffer; etag: string; httpMetadata?: ObjectMetadata }>();
  conflicts = 0;
  writes = 0;

  async get(key: string): Promise<BucketObject | null> {
    const object = this.objects.get(key);
    if (!object) return null;
    const response = new Response(object.body);
    assert(response.body);
    return { ...object, body: response.body, json: () => response.json() };
  }

  async head(key: string) {
    return this.objects.get(key) ?? null;
  }

  async put(key: string, body: string | ArrayBuffer, putOptions: Parameters<ContentBucket['put']>[2]) {
    const etag = await sha256(body);
    const existing = this.objects.get(key);
    const condition = putOptions?.onlyIf;
    if ((condition?.etagDoesNotMatch === '*' && existing) ||
      (condition?.etagMatches !== undefined && existing?.etag !== condition.etagMatches)) {
      if (key === pointerKey) this.conflicts++;
      return null;
    }
    this.writes++;
    this.objects.set(key, { body, etag, httpMetadata: putOptions?.httpMetadata });
    return { etag };
  }
}

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64');
const base = { created: '2026-07-01T13:30:00Z', link: 'https://example.com/one' };
const first = { ...base, _id: 1, title: 'First', cover: 'https://up.raindrop.io/one?token=secret' };
const saved = { ...base, _id: 2, title: 'Saved', cover: 'https://rdl.ink/saved' };
const arenaText = { id: 1, type: 'Text', created_at: base.created, content: { markdown: 'A text block.' } };

function options(bucket: ContentBucket) {
  return {
    bucket,
    excludedRaindropIds: historicalExclusions,
    async probe() { return true; },
    async fetcher() { return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } }); },
    dryRun: false,
    mode: 'full' as const,
    coverLimit: 12,
    coverOffset: 0,
    now: '2026-12-08T01:00:00Z',
  };
}

function rows(...results: unknown[]) {
  return async () => ({ results, truncated: false });
}

test('Raindrop pagination preserves the checked-in IDs and historical exclusions', async () => {
  const source = await readSource('raindrop', '1', 'fixture-token', 'full', async (input) => {
    const url = new URL(String(input));
    const page = Number(url.searchParams.get('page'));
    return Response.json({ count: raindrop.length, items: raindrop.slice(page * 50, (page + 1) * 50) });
  });
  assert.equal(source.results.length, 158);
  assert.equal(historicalExclusions.size, 42);
  const bucket = new MemoryBucket();
  const report = await syncContent({ ...options(bucket), coverLimit: 0, sources: { raindrop: async () => source } });
  assert.equal(report.sources.raindrop.excluded, 42);
  assert.equal(report.sources.raindrop.added, 116);
  const current = await readCurrent(bucket);
  assert.equal(current?.manifest.items.length, 116);
  assert.deepEqual(new Set(current?.manifest.items.map(({ item }) => item.id)), new Set(
    raindrop.map((item) => `raindrop:${item._id}`).filter((id) => !historicalExclusions.has(id)),
  ));
});

test('Are.na follows pagination and normalizes documented v3 block types', async () => {
  const source = await readSource('arena', 'art/reference', 'fixture-token', 'full', async (input) => {
    const url = new URL(String(input));
    assert(url.pathname.includes('art%2Freference'));
    return url.searchParams.get('page') === '1'
      ? Response.json({ data: [arenaText], meta: { next_page: 2 } })
      : Response.json({ data: [
        { id: 2, type: 'Embed', created_at: base.created, embed: { url: 'https://youtu.be/aqz-KE-bpKQ' } },
        { id: 3, type: 'Image', created_at: base.created, image: { src: 'https://images.are.na/example.gif' } },
        { id: 4, type: 'Link', created_at: base.created, source: { url: base.link } },
        { id: 5, type: 'Attachment', created_at: base.created },
        { id: 6, type: 'Channel', created_at: base.created },
      ], meta: { next_page: null } });
  });
  const items = source.results.map(normalizeArena);
  assert.deepEqual(items.map((entry) => entry?.item.contentType), ['markdown', 'video', 'gif', 'link', 'link', undefined]);
  assert.equal(items[0]?.item.description, 'A text block.');
  assert.equal(items[1]?.item.youtubeId, 'aqz-KE-bpKQ');
  assert.deepEqual(items[3]?.item.tags, []);
});

test('dry run writes nothing, replay is stable, and partial failure preserves metadata and last good Cover', async () => {
  const bucket = new MemoryBucket();
  const opts = options(bucket);
  const seed = { ...opts, sources: { raindrop: rows(first, saved) } };
  const dry = await syncContent({ ...seed, dryRun: true });
  assert.equal(dry.sources.raindrop.added, 2);
  assert.equal(bucket.writes, 0);
  assert.equal(dry.sources.raindrop.inventory?.[0]?.bytes, png.length);
  assert.equal(dry.sources.raindrop.inventory?.[0]?.alreadyStored, false);

  const initial = await syncContent(seed);
  const initialWrites = bucket.writes;
  const repeat = await syncContent({ ...seed, now: '2026-12-08T02:00:00Z' });
  assert.equal(repeat.generation, initial.generation);
  assert.equal(repeat.sources.raindrop.skipped, 2);
  assert.equal(repeat.sources.raindrop.alreadyOwned, 2);
  assert.equal(bucket.writes, initialWrites);

  const updated = {
    ...first, title: 'Corrected', cover: 'https://up.raindrop.io/expired', lastUpdate: '2026-07-03T10:00:00Z',
  };
  const result = await syncContent({
    ...opts,
    fetcher: async () => new Response(null, { status: 410 }),
    sources: { raindrop: rows(updated, { ...base, _id: 3 }), arena: async () => { throw Error('private detail'); } },
  });
  assert.equal(result.sources.arena.error, 'source-unavailable');
  assert.equal(result.sources.raindrop.coverFailures['cover-http-410'], 1);
  assert.equal(result.sources.raindrop.missing, 1);
  assert.equal(result.sources.raindrop.updated, 1);
  const current = await readCurrent(bucket);
  assert(current);
  const publicManifest = toPublicManifest(current.manifest);
  assert.deepEqual(parsePublicManifest(publicManifest), publicManifest);
  assert.equal(publicManifest.items.find((item) => item.id === 'raindrop:1')?.title, 'Corrected');
  assert.match(publicManifest.items.find((item) => item.id === 'raindrop:1')?.mediaUrl ?? '', /^\/api\/moodboard-cover\//);
  assert.equal(publicManifest.items.find((item) => item.id === 'raindrop:3')?.mediaUrl, '/moodboard-cover-fallback.png');
  assert(!JSON.stringify(publicManifest).includes('secret'));
  assert(!JSON.stringify(result).includes('private detail'));
  assert(publicManifest.items.some((item) => item.id === 'raindrop:2'));
  assert.equal(await rollback(bucket, initial.generation ?? '', 'stale'), false);
  assert.equal(await rollback(bucket, initial.generation ?? '', current.etag), true);
  assert.equal((await readCurrent(bucket))?.generation, initial.generation);
});

test('overlapping publication retries keep both sources and their cross-posts', async () => {
  const bucket = new MemoryBucket();
  const opts = options(bucket);
  const crossPost = { ...arenaText, source: { url: base.link } };
  await Promise.all([
    syncContent({ ...opts, sources: { raindrop: rows(first) } }),
    syncContent({ ...opts, sources: { arena: rows(crossPost) } }),
  ]);
  const current = await readCurrent(bucket);
  assert(current);
  assert.equal(bucket.conflicts, 1);
  assert.deepEqual(current.manifest.items.map(({ item }) => item.id), ['arena:1', 'raindrop:1']);
  const stored = current.manifest.items.find(({ item }) => item.id === 'raindrop:1');
  assert(stored?.cover.state === 'owned');
  assert(await bucket.get(coverKey(stored.cover.hash)));
  assert.throws(() => parseStoredManifest({ ...current.manifest, items: [stored, stored] }));
});

test('unexpected origins, invalid image bytes and unauthorized HTTP calls perform no media writes', async () => {
  const bucket = new MemoryBucket();
  let requests = 0;
  const opts = { ...options(bucket), fetcher: async () => {
    requests++;
    return new Response('<html>login</html>', { headers: { 'Content-Type': 'image/png' } });
  }};
  const blocked = { ...first, cover: 'https://not-raindrop.example/cover' };
  assert(normalizeRaindrop(blocked));
  const report = await syncContent({ ...opts, sources: { raindrop: rows(blocked, saved) } });
  assert.equal(requests, 1);
  assert.equal(report.sources.raindrop.failed, 2);
  assert.deepEqual(report.sources.raindrop.coverFailures, { 'cover-origin': 1, 'cover-invalid': 1 });
  assert(![...bucket.objects.keys()].some((key) => key.startsWith('media/')));
  const snapshot = bucket.writes;
  const env: IngestEnv = {
    CONTENT_MEDIA: bucket,
    SYNC_TRIGGER_TOKEN: 'fixture-token',
    IMAGES: {
      async info() { throw Error('unauthorized request tried to inspect an image'); },
      input() { throw Error('unauthorized request tried to transform an image'); },
    },
  };
  assert.equal((await worker.fetch(new Request('https://localhost/sync', { method: 'POST' }), env)).status, 401);
  assert.equal((await worker.fetch(new Request('https://localhost/rollback', {
    method: 'POST', headers: { Authorization: 'Bearer incorrect' },
  }), env)).status, 401);
  assert.equal(bucket.writes, snapshot);
});

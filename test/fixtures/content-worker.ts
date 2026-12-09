import raindrop from '../../src/content/moodboard/raindrop-collection.json' with { type: 'json' };
import { historicalExclusions } from '../../src/content-pipeline/legacy-raindrop.ts';
import { syncContent } from '../../src/content-pipeline/ingest.ts';
import { readCurrent, rollback } from '../../src/content-pipeline/publication.ts';
import ingest from '../../src/content-pipeline/ingest-worker.ts';
import type { IngestEnv } from '../../src/content-pipeline/ingest-worker.ts';

const base = { created: '2026-12-07T20:00:00Z', title: 'R2 fixture video' };
const video = { ...base, _id: 9999999999, type: 'video', link: 'https://youtu.be/aqz-KE-bpKQ' };
const image = {
  id: 9999999998, created_at: base.created, type: 'Image', title: 'R2 fixture image',
  image: { src: 'https://images.are.na/fixture.png' },
};
const png = Uint8Array.from(atob(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQokWOIrmwkCTGMaqgcDaXo4Zo0ACOmVRB9P0fEAAAAAElFTkSuQmCC',
), (char) => char.charCodeAt(0));

export default {
  async fetch(request: Request, env: IngestEnv & { FIXTURE_MODE?: string }) {
    const url = new URL(request.url);
    if (env.FIXTURE_MODE !== '1' || !['127.0.0.1', 'localhost'].includes(url.hostname)) return new Response(null, { status: 404 });
    if (url.pathname === '/unauthorized') {
      return ingest.fetch(new Request(new URL('/sync', url), { method: 'POST' }), env);
    }
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    if (url.pathname === '/current') {
      const current = await readCurrent(env.CONTENT_MEDIA);
      return Response.json(current && { generation: current.generation, etag: current.etag });
    }
    if (url.pathname === '/rollback') {
      const current = await readCurrent(env.CONTENT_MEDIA);
      const generation = url.searchParams.get('generation');
      const etag = url.searchParams.get('etag');
      return Response.json({ restored: Boolean(current && generation && etag && await rollback(env.CONTENT_MEDIA, generation, etag)) });
    }
    const mode = url.pathname.slice(1);
    const sources = {
      bootstrap: { raindrop: async () => ({ results: raindrop, truncated: false }) },
      raindrop: { raindrop: async () => ({ results: [video], truncated: false }) },
      partial: {
        raindrop: async () => ({ results: [{ ...video, link: 'https://youtu.be/123456789AB', title: 'R2 fixture video', lastUpdate: '2026-12-07T20:10:00Z' }], truncated: false }),
        arena: async () => { throw new Error('Fixture availability failure'); },
      },
      arena: { arena: async () => ({ results: [image], truncated: false }) },
    };
    if (!Object.hasOwn(sources, mode)) return new Response(null, { status: 404 });
    const report = await syncContent({
      bucket: env.CONTENT_MEDIA,
      sources: sources[mode as keyof typeof sources],
      excludedRaindropIds: historicalExclusions,
      dryRun: url.searchParams.get('dryRun') === '1',
      coverOffset: 0,
      coverLimit: mode === 'bootstrap' ? 0 : 12,
      mode: 'full',
      async fetcher() {
        return mode === 'partial' ? new Response(null, { status: 410 }) :
          new Response(png, { headers: { 'Content-Type': 'image/png' } });
      },
      async probe(bytes) {
        const result = await env.IMAGES.info(new Blob([bytes]).stream());
        return 'width' in result && result.width === 16;
      },
    });
    return Response.json(report);
  },
};

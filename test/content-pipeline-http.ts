import assert from 'node:assert/strict';
import { join } from 'node:path';
import sharp from 'sharp';
import { memorabilia, memorabiliaAsset, memorabiliaUrl } from '../src/content-pipeline/memorabilia.ts';
import { parsePublicManifest } from '../src/content-pipeline/manifest.ts';

const [origin, fixtureDirectory] = process.argv.slice(2);
if (!origin || !fixtureDirectory || !['127.0.0.1', 'localhost'].includes(new URL(origin).hostname)) {
  throw new Error('Usage: node test/content-pipeline-http.ts <loopback URL> <memorabilia fixture directory>');
}
const at = (path: string) => new URL(path, origin);

async function media(path: string, mime: string, expectedWidth: number) {
  const response = await fetch(at(path), { headers: { Accept: mime } });
  assert.equal(response.status, 200, path);
  assert.equal(response.headers.get('Content-Type'), mime, path);
  assert.equal(response.headers.get('Vary'), 'Accept', path);
  assert.match(response.headers.get('Cache-Control') ?? '', /immutable/, path);
  const etag = response.headers.get('ETag');
  assert(etag, path);
  const bytes = Buffer.from(await response.arrayBuffer());
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.width, expectedWidth, path);
  const conditional = await fetch(at(path), { headers: { Accept: mime, 'If-None-Match': `W/${etag}` } });
  assert.equal(conditional.status, 304, path);
  const head = await fetch(at(path), { method: 'HEAD', headers: { Accept: mime } });
  assert.equal(head.status, 200, path);
  assert.equal(head.headers.get('ETag'), etag, path);
  return { mime, width: metadata.width, height: metadata.height, bytes: bytes.length, etag };
}

const report = [];
for (const id of Object.keys(memorabilia)) {
  const path = memorabiliaUrl(id);
  const asset = memorabiliaAsset(id);
  assert(path && asset);
  // oxlint-disable-next-line eslint/no-await-in-loop -- Fixtures are read and decoded one card at a time.
  const metadata = await sharp(join(fixtureDirectory, `${id}.${asset.type.slice(6)}`)).metadata();
  const width = Math.min(1000, metadata.width);
  // oxlint-disable-next-line eslint/no-await-in-loop -- Keep concurrent image transformations bounded by card.
  const variants = await Promise.all(['image/avif', 'image/webp', 'image/jpeg'].map((type) => media(path, type, width)));
  assert.equal(new Set(variants.map(({ etag }) => etag)).size, 3);
  report.push({ id, original: { width: metadata.width, height: metadata.height, type: asset.type }, variants });
}

const manifestResponse = await fetch(at('/api/moodboard-manifest'));
assert.equal(manifestResponse.status, 200);
const etag = manifestResponse.headers.get('ETag');
assert(etag);
assert.equal((await fetch(at('/api/moodboard-manifest'), { headers: { 'If-None-Match': etag } })).status, 304);
const manifest = parsePublicManifest(await manifestResponse.json());
const video = manifest.items.find(({ title }) => title === 'R2 fixture video');
assert(video?.youtubeId);
assert.equal(manifest.items.length, 118);
assert(manifest.items.some(({ id }) => id === 'arena:9999999998'));
assert(manifest.items.some(({ mediaUrl }) => mediaUrl === '/moodboard-cover-fallback.png'));
assert.equal((await fetch(at('/moodboard-cover-fallback.png'))).headers.get('Content-Type'), 'image/png');

const poster = await media(video.mediaUrl, 'image/webp', 16);
const rejected = [
  '/api/moodboard-cover/' + 'c'.repeat(64),
  '/api/moodboard-cover/https%3A%2F%2Fexample.com',
  '/api/memorabilia-image/totk/' + 'c'.repeat(64),
];
for (const path of rejected) {
  // oxlint-disable-next-line eslint/no-await-in-loop -- Verify each disallowed route independently.
  const response = await fetch(at(path));
  assert.equal(response.status, 404, path);
}

process.stdout.write(JSON.stringify({ memorabilia: report, manifest: { etag, items: manifest.items.length, poster } }, null, 2) + '\n');

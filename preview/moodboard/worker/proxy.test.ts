import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Effect } from 'effect';
import sharp from 'sharp';
import { localLayer } from './local-layer.ts';
import { fixtureCovers, proxyImage, type ProxyTrace } from './proxy.ts';
import { readCover } from './source.ts';

const large = 'https://moodboard-fixtures.invalid/large.png';
const small = 'https://moodboard-fixtures.invalid/small.png';
const missing = 'https://moodboard-fixtures.invalid/missing.png';
const real = 'https://pbs.twimg.com/tweet_video_thumb/FMedKhzXMAU3tHz.jpg';

function request(url: string, method = 'GET'): Request {
  const proxy = new URL('https://moodboard.example/api/proxy-image');
  proxy.searchParams.set('url', url);
  return new Request(proxy, { method });
}

async function png(width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await sharp({
    create: { width, height, channels: 3, background: '#545eb4' },
  }).png().toBuffer());
}

test('retains small bytes, decodes a resized JPEG, and exposes a transparent fallback', async () => {
  const original = await png(96, 64);
  const assetByPath = new Map<string, Uint8Array<ArrayBuffer>>([
    [fixtureCovers[small].path, original],
    [fixtureCovers[large].path, await png(768, 384)],
  ]);
  const layer = localLayer(readCover(async (path) => {
    const image = assetByPath.get(path);
    return image
      ? new Response(image, { headers: { 'Content-Type': 'image/png' } })
      : new Response('Missing fixture', { status: 404 });
  }));
  const traces: ProxyTrace[] = [];
  const report = (trace: ProxyTrace) => { traces.push(trace); };

  const smallResponse = await proxyImage(request(small), layer, report);
  assert.equal(smallResponse.status, 200);
  assert.equal(smallResponse.headers.get('Access-Control-Allow-Origin'), '*');
  assert.deepEqual(new Uint8Array(await smallResponse.arrayBuffer()), original);

  const largeResponse = await proxyImage(request(large), layer, report);
  const { format, width, height } = await sharp(await largeResponse.arrayBuffer()).metadata();
  assert.deepEqual({ format, width, height }, { format: 'jpeg', width: 512, height: 256 });
  assert.equal(largeResponse.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(largeResponse.headers.get('X-Proxy-Fallback'), null);

  const missingResponse = await proxyImage(request(missing), layer, report);
  assert.equal(missingResponse.status, 200);
  assert.equal(missingResponse.headers.get('Cache-Control'), 'no-store');
  assert.equal(missingResponse.headers.get('X-Proxy-Fallback'), 'upstream-404');
  assert.equal(missingResponse.headers.get('Content-Type'), 'image/png');

  const raw = await sharp(await missingResponse.arrayBuffer()).raw().toBuffer({ resolveWithObject: true });
  assert.equal(raw.info.width, 1);
  assert.equal(raw.info.height, 1);
  assert.equal(raw.info.channels, 4);
  assert.deepEqual([...raw.data], [0, 0, 0, 0]);
  assert.deepEqual(traces.map(({ fixture, outcome }) => [fixture, outcome]), [
    ['small', 'retained'],
    ['large', 'resized'],
    ['missing', 'fallback'],
  ]);
  assert.equal(traces[2]?.trace, missingResponse.headers.get('X-Proxy-Trace'));
});

test('rejects other URLs and follows only approved redirect hosts', async () => {
  const requestedUrls: string[] = [];
  const upstream: typeof fetch = async (input) => {
    requestedUrls.push(String(input));
    return new Response(null, { status: 302, headers: { Location: 'https://example.com/internal' } });
  };
  const layer = localLayer(readCover(async () => new Response(null, { status: 404 }), upstream));

  assert.equal((await proxyImage(request(real + '?alt'), layer, () => {})).status, 403);
  assert.equal((await proxyImage(request('', 'GET'), layer, () => {})).status, 400);
  assert.equal((await proxyImage(request(real, 'POST'), layer, () => {})).status, 405);
  const response = await proxyImage(request(real), layer, () => {});
  assert.equal(response.headers.get('X-Proxy-Fallback'), 'upstream-redirect-denied');
  assert.deepEqual(requestedUrls, [real]);
});

test('propagates a programming defect so it cannot masquerade as a transparent texture', async () => {
  const layer = localLayer(() => Effect.die(new Error('fixture invariant')));
  await assert.rejects(proxyImage(request(small), layer, () => {}), /fixture invariant/);
});

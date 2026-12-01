import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { fixturePng, fixtureSizes } from './fixtures.mjs';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4381');
const expectedSha = process.argv[3] ?? 'local';
const matches =
  { large: { format: 'jpeg', width: 512, height: 256, type: 'image/jpeg', outcome: 'resized' },
    small: { format: 'png', ...fixtureSizes.small, type: 'image/png', outcome: 'retained' },
    missing: { format: 'png', width: 1, height: 1, type: 'image/png', outcome: 'fallback' } };
const realCard = {
  id: 'raindrop:370304615',
  title: 'Archillect on Twitter',
  url: 'https://pbs.twimg.com/tweet_video_thumb/FMedKhzXMAU3tHz.jpg',
};

async function probe(source) {
  const requestUrl = new URL('/api/proxy-image', origin);
  requestUrl.searchParams.set('url', source);
  const response = await fetch(requestUrl, { redirect: 'error' });
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(response.status, 200, requestUrl.href);

  const { format } = await sharp(bytes).metadata();
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const headers = Object.fromEntries(response.headers);
  assert.equal(headers['access-control-allow-origin'], '*');
  assert.match(headers['x-proxy-trace'], /^[a-f0-9-]{36}$/);
  return {
    requestUrl: requestUrl.href,
    status: response.status,
    headers,
    decoded: { format, width: info.width, height: info.height, channels: info.channels },
    sha256: createHash('sha256').update(bytes).digest('hex'),
    firstPixel: Array.from(data.subarray(0, 4)),
    bytes,
  };
}

const shaResponse = await fetch(new URL('/api/preview', origin));
assert.equal(shaResponse.status, 200);
assert.deepEqual(await shaResponse.json(), { sourceSha: expectedSha });

const verification = await Promise.all(Object.entries(matches).map(async ([name, expected]) => {
  const { bytes, ...result } = await probe('https://moodboard-fixtures.invalid/' + name + '.png');
  assert.equal(result.decoded.format, expected.format);
  assert.equal(result.decoded.width, expected.width);
  assert.equal(result.decoded.height, expected.height);
  assert.equal(result.headers['content-type'], expected.type);
  assert.equal(result.headers['x-proxy-outcome'], expected.outcome);
  assert.equal(result.headers['x-proxy-fixture'], name);

  if (name === 'missing') {
    assert.equal(result.decoded.channels, 4);
    assert.deepEqual(result.firstPixel, [0, 0, 0, 0]);
    assert.equal(result.headers['x-proxy-fallback'], 'upstream-404');
    assert.equal(result.headers['cache-control'], 'no-store');
  } else {
    assert.equal(result.headers['x-proxy-fallback'], undefined);
    if (name === 'small') assert.deepEqual(bytes, await fixturePng('small'));
  }
  return Object.assign(result, { fixture: name });
}));

if (!process.env.MOODBOARD_SKIP_REMOTE_CHECK) {
  const { bytes, ...result } = await probe(realCard.url);
  assert.equal(result.headers['x-proxy-fixture'], realCard.id);
  assert.equal(result.headers['x-proxy-fallback'], undefined);
  assert.ok(result.decoded.width > 1 && result.decoded.width <= 512);
  assert.ok(result.decoded.height > 1);
  assert.ok(bytes.length > 100);
  verification.push({ fixture: realCard.id, title: realCard.title, ...result });
}

const route = new URL('/moodboard', origin);
const [direct, reload] = await Promise.all([fetch(route, { redirect: 'error' }), fetch(route, {
  cache: 'reload',
  headers: { 'Cache-Control': 'no-cache' },
  redirect: 'error',
})]);
assert.equal(direct.status, 200);
assert.equal(reload.status, 200);
assert.match(direct.headers.get('Content-Type'), /^text\/html/);
const html = await direct.text();
assert.equal(await reload.text(), html);
assert.match(html, /<title>Moodboard<\/title>/);
const scriptPath = html.match(/<script[^>]+src="(\/assets\/[^"]+)"/)?.[1];
assert.ok(scriptPath, 'Expected a built module at /assets/');
const script = await fetch(new URL(scriptPath, origin), { redirect: 'error' });
assert.equal(script.status, 200);
assert.match(script.headers.get('Content-Type'), /javascript/);
assert.ok((await script.arrayBuffer()).byteLength > 0);

process.stdout.write(JSON.stringify({
  origin: origin.origin,
  sourceSha: expectedSha,
  routes: { moodboard: route.href, direct: direct.status, reload: reload.status, asset: scriptPath },
  verification,
}, null, 2) + '\n');

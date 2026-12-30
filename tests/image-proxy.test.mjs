import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import sharp from 'sharp';

import { GET as nodeProxy } from '../src/platform/image-proxy-netlify.ts';

const cover = 'https://rdl.ink/render/example?size=large&v=2';
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === 'cloudflare:workers' || id.endsWith('/data-adapter')) {
      const source =
        id === 'cloudflare:workers'
          ? 'export const env = { IMAGES: {} }'
          : `export const getMoodboardItems = () => [{ mediaUrl: '${cover}' }]`;
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(source) };
    }
    return next(id, context);
  }
});
const { GET: worker } = await import('../src/platform/image-proxy-cloudflare.ts');
const { env } = await import('cloudflare:workers');
hooks.deregister();

function request(variant, source = cover) {
  const url = new URL('https://site.example/api/proxy-image');
  url.searchParams.set('url', source);
  if (variant) url.searchParams.set('variant', variant);
  return { url };
}

async function checkFallback(response, reason) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Proxy-Fallback'), reason);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(response.headers.get('Content-Type'), 'image/png');
  const pixel = await sharp(await response.arrayBuffer())
    .ensureAlpha()
    .raw()
    .toBuffer();
  assert.deepEqual([...pixel], [0, 0, 0, 0]);
}

for (const [name, get] of Object.entries({ nodeProxy, worker })) {
  for (const width of [1024, 512, 320]) {
    test(`${name} selects the correct variant for a ${width}px Cover`, async (t) => {
      const bytes = await sharp({ create: { width, height: 100, channels: 3, background: 'red' } })
        .png()
        .toBuffer();
      t.mock.method(globalThis, 'fetch', async (url) => {
        assert.equal(String(url), cover);
        return new Response(bytes, { headers: { 'Content-Type': 'image/png' } });
      });
      const input = t.mock.fn(() => ({
        transform: (options) => ({
          output: async ({ quality }) => {
            const jpeg = await sharp(bytes).resize(options).jpeg({ quality }).toBuffer();
            return { response: () => new Response(jpeg) };
          }
        })
      }));
      env.IMAGES = { info: () => sharp(bytes).metadata(), input };
      await Promise.all(
        [undefined, 'detail', 'unknown'].map(async (variant) => {
          const response = await get(request(variant));
          assert.equal(response.headers.get('Cache-Control'), 'public, max-age=604800');
          assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
          assert.equal(response.headers.get('X-Proxy-Fallback'), null);
          const body = Buffer.from(await response.arrayBuffer());
          if (variant === 'detail' || width <= 512) {
            assert.equal(response.headers.get('Content-Type'), 'image/png');
            assert.deepEqual(body, bytes);
          } else {
            assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
            assert.equal((await sharp(body).metadata()).width, 512);
          }
        })
      );
      if (get === worker) assert.equal(input.mock.callCount(), width > 512 ? 2 : 0);
    });
  }

  test(`${name} returns a transparent pixel on upstream failure for both variants`, async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
    await Promise.all(
      [undefined, 'detail'].map(async (variant) => {
        await checkFallback(await get(request(variant)), 'upstream-404');
      })
    );
  });
}

test('Node preserves undecodable originals on both paths', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('broken', { headers: { 'Content-Type': 'image/gif' } }));
  await Promise.all(
    [undefined, 'detail'].map(async (variant) => {
      const response = await nodeProxy(request(variant));
      assert.equal(response.headers.get('Content-Type'), 'image/gif');
      assert.equal(await response.text(), 'broken');
    })
  );
});

test('Worker detail requests still require a Manifest cover and validated image', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.redirect('https://outside.example/'));
  assert.equal((await worker(request('detail', 'https://outside.example/'))).status, 403);
  assert.equal(fetchMock.mock.callCount(), 0);
  await checkFallback(await worker(request('detail')), 'upstream-redirect-denied');
  fetchMock.mock.mockImplementation(async () => new Response('bad', { headers: { 'Content-Type': 'text/html' } }));
  await checkFallback(await worker(request('detail')), 'upstream-unsupported-type');
  fetchMock.mock.mockImplementation(
    async () => new Response('bad', { headers: { 'Content-Type': 'image/png', 'Content-Length': '20000001' } })
  );
  await checkFallback(await worker(request('detail')), 'upstream-too-large');
  fetchMock.mock.mockImplementation(async () => new Response('bad', { headers: { 'Content-Type': 'image/png' } }));
  env.IMAGES = { info: () => ({}) };
  await checkFallback(await worker(request('detail')), 'invalid-cover');
});

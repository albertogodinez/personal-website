import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test, { type TestContext } from 'node:test';
import { createContext } from 'astro/middleware';
import type { APIContext } from 'astro';
import sharp from 'sharp';

import { GET as nodeProxy } from '../src/platform/image-proxy-netlify.ts';

const cover = 'https://rdl.ink/render/example?size=large&v=2';
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === 'cloudflare:workers' || id.endsWith('/data-adapter')) {
      const source =
        id === 'cloudflare:workers'
          ? 'export const env = { IMAGES: { info() {} } }'
          : `export const getMoodboardItems = () => [{ mediaUrl: '${cover}' }]`;
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(source) };
    }
    return next(id, context);
  }
});
const { GET: worker } = await import('../src/platform/image-proxy-cloudflare.ts');
const { env } = await import('cloudflare:workers');
hooks.deregister();

function request(variant?: string, source: string = cover): APIContext {
  const url = new URL('https://site.example/api/proxy-image');
  url.searchParams.set('url', source);
  if (variant) url.searchParams.set('variant', variant);
  return createContext({ request: new Request(url), defaultLocale: 'en' });
}

async function checkFallback(response: Response, reason: string): Promise<void> {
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

async function mockCover(t: TestContext, width: number): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = new Uint8Array(await sharp({
    create: { width, height: 100, channels: 3, background: 'red' },
  }).png().toBuffer());
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL) => {
    assert.equal(String(url), cover);
    return new Response(bytes, { headers: { 'Content-Type': 'image/png' } });
  });
  env.IMAGES = {
    info: async () => ({ width }),
    input: () => ({
      transform: (options) => ({
        output: async ({ quality }) => {
          const jpeg = await sharp(bytes).resize(options).jpeg({ quality }).toBuffer();
          return { response: () => new Response(new Uint8Array(jpeg)) };
        },
      }),
    }),
  };
  return bytes;
}

for (const [name, get] of Object.entries({ nodeProxy, worker })) {
  test(`${name} resizes a large Cover to 512px by default and preserves the original for detail`, async (t) => {
    const bytes = await mockCover(t, 1024);
    const resized = await get(request());
    assert.equal(resized.headers.get('Content-Type'), 'image/jpeg');
    const { format, width } = await sharp(await resized.arrayBuffer()).metadata();
    assert.deepEqual({ format, width }, { format: 'jpeg', width: 512 });

    const input = t.mock.method(env.IMAGES, 'input');
    const detail = await get(request('detail'));
    assert.equal(detail.headers.get('Cache-Control'), 'public, max-age=604800');
    assert.equal(detail.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(detail.headers.get('Content-Type'), 'image/png');
    assert.deepEqual(new Uint8Array(await detail.arrayBuffer()), bytes);
    if (get === worker) assert.equal(input.mock.callCount(), 0);
  });

  for (const width of [512, 320]) {
    test(`${name} skips resizing a ${width}px Cover by default`, async (t) => {
      const bytes = await mockCover(t, width);
      const input = t.mock.method(env.IMAGES, 'input');
      const response = await get(request());
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
      if (get === worker) assert.equal(input.mock.callCount(), 0);
    });
  }

  test(`${name} returns a transparent pixel on detail upstream failure`, async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
    await checkFallback(await get(request('detail')), 'upstream-404');
  });
}

test('Node preserves an undecodable Cover when resizing fails', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('broken', { headers: { 'Content-Type': 'image/gif' } }));
  const response = await nodeProxy(request());
  assert.equal(response.headers.get('Content-Type'), 'image/gif');
  assert.equal(await response.text(), 'broken');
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
  t.mock.method(env.IMAGES, 'info', async () => ({ format: 'image/svg+xml' }));
  await checkFallback(await worker(request('detail')), 'invalid-cover');
});

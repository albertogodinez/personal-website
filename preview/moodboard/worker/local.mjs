import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { fixturePng } from './fixtures.mjs';
import { localLayer } from './local-layer.ts';
import { proxyImage, proxyPath } from './proxy.ts';
import { readCover } from './source.ts';

const port = Number(process.env.MOODBOARD_WORKER_PORT ?? 4381);
const origin = 'http://127.0.0.1:' + port;
const dist = new URL('../dist/', import.meta.url);
const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const fixtureAssets = await Promise.all(['large', 'small'].map(async (name) => (
  ['/_preview-fixtures/' + name + '.png', await fixturePng(name)]
)));
const fixtureByPath = new Map(fixtureAssets);
const layer = localLayer(readCover(async (path) => {
  const image = fixtureByPath.get(path);
  return image
    ? new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/png' } })
    : new Response('Missing fixture', { status: 404 });
}));

async function route(request) {
  const { pathname } = new URL(request.url);
  if (pathname === proxyPath) {
    return proxyImage(request, layer, (trace) => process.stdout.write(JSON.stringify(trace) + '\n'));
  }

  if (pathname === '/api/preview' && request.method === 'GET') {
    return Response.json({ sourceSha: 'local' }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const assetPath = pathname === '/moodboard' || pathname === '/moodboard/' ? '/index.html' : pathname;
  if (assetPath === '/index.html' || /^\/assets\/[\w.-]+$/.test(assetPath)) {
    try {
      const bytes = await readFile(new URL('.' + assetPath, dist));
      return new Response(bytes, { headers: { 'Content-Type': types[extname(assetPath)] ?? 'application/octet-stream' } });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  return new Response('Not found', { status: 404 });
}

createServer(async (rawRequest, rawResponse) => {
  try {
    const request = new Request(new URL(rawRequest.url, origin), { method: rawRequest.method });
    const response = await route(request);
    rawResponse.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(rawResponse);
    else rawResponse.end();
  } catch (error) {
    process.stderr.write(String(error.stack ?? error) + '\n');
    rawResponse.writeHead(500).end('Unexpected preview proxy error');
  }
}).listen(port, '127.0.0.1', () => process.stdout.write(origin + '/moodboard\n'));

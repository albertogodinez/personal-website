import { Effect } from 'effect';
import type { WorkerEnv } from './alchemy.run.ts';
import { CoverUnavailable, imageProxyLayer, jpegQuality, maxWidth, proxyImage, proxyPath } from './proxy.ts';
import { readCover } from './source.ts';

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === proxyPath) {
      const layer = imageProxyLayer(
        readCover((path) => env.ASSETS.fetch(new Request(new URL(path, url)))),
        {
          info: (bytes) => Effect.tryPromise({
            try: async () => {
              const info = await env.IMAGES.info(new Blob([bytes]).stream());
              if (!('width' in info)) throw new Error('Unsupported image format');
              return { width: info.width };
            },
            catch: () => new CoverUnavailable({ reason: 'invalid-cover' }),
          }),
          resize: (bytes) => Effect.tryPromise({
            try: async () => {
              const transform = await env.IMAGES.input(new Blob([bytes]).stream())
                .transform({ width: maxWidth })
                .output({ format: 'image/jpeg', quality: jpegQuality });
              return transform.response();
            },
            catch: () => new CoverUnavailable({ reason: 'resize-failed' }),
          }),
        },
      );
      // oxlint-disable-next-line eslint/no-console -- Emit correlation data to Cloudflare Workers Logs.
      return proxyImage(request, layer, (trace) => console.info({ event: 'moodboard.image_proxy', ...trace }));
    }

    if (url.pathname === '/api/preview' && request.method === 'GET') {
      return Response.json({ sourceSha: env.SOURCE_SHA }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (url.pathname === '/moodboard' || url.pathname === '/moodboard/') {
      return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
    }

    return new Response('Not found', { status: 404 });
  },
};

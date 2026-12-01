# Selective SSR runs in Netlify's Node function, not at the edge

The site is `output: 'static'` with `prerender = false` on the one route that needs a server (`/api/proxy-image`). That route is bundled into Netlify's Node SSR function, and it must stay there: it uses `sharp` to downscale images, which needs Node-native bindings that Netlify's Deno-based edge runtime cannot load.

No adapter flag is involved. `@astrojs/netlify` v7 has no `edgeFunctions` option — a stale note in this repo once claimed otherwise and the config carried a no-op `edgeFunctions: true` for months. If you are reaching for an edge setting to make an API route work, you don't need one.

## Consequences

Proxy responses pay a cold start and are served from one region rather than the edge, which is acceptable because responses are immutable and cached for a year.

Cloudflare Workers also lack the native bindings Sharp needs, so the Workers build resizes images through the Cloudflare Images binding. The dedicated Worker passed browser and image checks on its workers.dev hostname. The public domain still uses Netlify's Node function for the image proxy while the registrar transfer and cutover are pending.

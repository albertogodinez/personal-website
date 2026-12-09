import cloudflare from '@astrojs/cloudflare';
import { defineConfig } from 'astro/config';
import { imageProxyRoute, siteConfig } from './astro.shared.mjs';

export default defineConfig({
  ...siteConfig,
  outDir: './dist/content-staging',
  integrations: [
    ...siteConfig.integrations,
    imageProxyRoute(new URL('./src/platform/image-proxy-cloudflare.ts', import.meta.url)),
    {
      name: 'content-staging-routes',
      hooks: {
        'astro:config:setup': ({ injectRoute }) => {
          const routes = [
            ['/api/memorabilia-image/[id]/[hash]', './src/platform/memorabilia-image.ts'],
            ['/api/moodboard-manifest', './src/platform/moodboard-manifest.ts'],
            ['/api/moodboard-cover/[hash]', './src/platform/moodboard-cover.ts'],
          ];
          for (const [pattern, entrypoint] of routes) {
            injectRoute({ pattern, entrypoint: new URL(entrypoint, import.meta.url), prerender: false });
          }
        },
      },
    },
  ],
  vite: { define: { 'import.meta.env.PUBLIC_CONTENT_PIPELINE': '"1"' } },
  session: false,
  adapter: cloudflare({
    imageService: 'compile',
    configPath: './wrangler.content-staging.jsonc',
  }),
});

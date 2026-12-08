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
          injectRoute({
            pattern: '/api/memorabilia-image/[id]/[hash]',
            entrypoint: new URL('./src/platform/memorabilia-image.ts', import.meta.url),
            prerender: false,
          });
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

import netlify from '@astrojs/netlify';
import { defineConfig } from 'astro/config';
import { imageProxyRoute, siteConfig } from './astro.shared.mjs';

export default defineConfig({
  ...siteConfig,
  integrations: [
    ...siteConfig.integrations,
    imageProxyRoute(new URL('./src/platform/image-proxy-netlify.ts', import.meta.url)),
  ],
  adapter: netlify({ cacheOnDemandPages: true }),
});

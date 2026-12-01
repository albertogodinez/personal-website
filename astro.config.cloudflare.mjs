import cloudflare from '@astrojs/cloudflare';
import { defineConfig } from 'astro/config';
import { imageProxyRoute, siteConfig } from './astro.shared.mjs';

export default defineConfig({
  ...siteConfig,
  outDir: './dist/cloudflare',
  integrations: [
    ...siteConfig.integrations,
    imageProxyRoute(new URL('./src/platform/image-proxy-cloudflare.ts', import.meta.url)),
  ],
  session: false,
  adapter: cloudflare({ imageService: 'compile' }),
});

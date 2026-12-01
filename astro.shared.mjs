import react from '@astrojs/react';

export const siteConfig = {
  integrations: [react()],
  output: 'static',
  // The toolbar lazy-loads files during screenshot runs and can cause a reload.
  devToolbar: { enabled: process.env.VERIFY_SITE !== '1' },
};

export function imageProxyRoute(entrypoint) {
  return {
    name: 'site-image-proxy',
    hooks: {
      'astro:config:setup': ({ injectRoute }) =>
        injectRoute({ pattern: '/api/proxy-image', entrypoint, prerender: false }),
    },
  };
}

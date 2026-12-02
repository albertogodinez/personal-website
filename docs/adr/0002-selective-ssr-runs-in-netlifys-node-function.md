# Selective SSR uses Cloudflare Workers in production

Astro prerenders the site. The one on-demand route, `/api/proxy-image`, runs on `personal-website-astro-production` through the Cloudflare Images binding. The handler serves small Covers at their original dimensions, resizes larger Covers to 512 pixels wide, and returns a transparent fallback with `Cache-Control: no-store` if the upstream image fails. Successful responses are cacheable for seven days.

The Netlify rollback build runs the same route in its Node SSR function. That implementation uses Sharp's native bindings. The Cloudflare Images binding supplies the resizing operation in Workers.

## Deployments and rollback

`pnpm build:cloudflare` builds the Worker and its static assets. After CI passes on `main`, Wrangler uploads a version labeled with the commit SHA and promotes that exact version. Set the GitHub Actions repository variables `CLOUDFLARE_ACCOUNT_ID` and `PUBLIC_CLOUDINARY_CLOUD_NAME`. Astro embeds the Cloudinary name in the memorabilia bundle at build time. Store `CLOUDFLARE_API_TOKEN` as a repository secret. Cloudflare offers a token scoped to the existing Worker in **Settings → Builds → API token for external CI/CD**.

Cloudflare manages the public `www.albertogodinez.me/*` route, HTTPS and apex redirects, and HSTS in the dashboard. Version upload and promotion leave those settings in place. To roll traffic back to Netlify, switch the two retained web CNAMEs to DNS only, then verify the apex redirect, `www` HTTPS, and the image proxy. `pnpm build` continues to produce the Netlify rollback build.

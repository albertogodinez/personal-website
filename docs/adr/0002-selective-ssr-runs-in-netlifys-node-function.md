# Selective SSR uses Cloudflare Workers in production

Astro prerenders the site. The one on-demand route, `/api/proxy-image`, runs on `personal-website-astro-production` through the Cloudflare Images binding. The handler serves small Covers at their original dimensions, resizes larger Covers to 512 pixels wide by default, serves the validated original for `variant=detail`, and returns a transparent fallback with `Cache-Control: no-store` if the upstream image fails. Successful responses are cacheable for seven days.

The Netlify rollback build runs the same route in its Node SSR function. That implementation uses Sharp's native bindings. The Cloudflare Images binding supplies the resizing operation in Workers.

## Deployments and rollback

`pnpm build:cloudflare` builds the Worker and its static assets. Alchemy uploads the prebuilt Astro modules and assets as a version of the existing `personal-website-astro-production` Worker. After CI passes on the current `main` revision, it deploys that version to 100% of traffic and records the commit SHA in the version message. The Alchemy resource manages releases through `version.parent`. Cloudflare keeps ownership of the Worker itself and its zone routing.

GitHub Actions uses the `CLOUDFLARE_ACCOUNT_ID` and `PUBLIC_CLOUDINARY_CLOUD_NAME` repository variables. Astro embeds the Cloudinary name in the memorabilia bundle at build time. GitHub Actions also needs `CLOUDFLARE_API_TOKEN` and access to the Cloudflare Alchemy state store. Bootstrap the store separately with an authorized operator profile, then verify CI can access it and deploy versions of the existing Worker. Alchemy documents the CI permissions for state-store authentication in [its setup guide](https://alchemy.run/environments/ci/).

Cloudflare manages the public `www.albertogodinez.me/*` route, HTTPS and apex redirects, and HSTS in the dashboard. Version upload and promotion leave those settings in place. To roll traffic back to Netlify, switch the two retained web CNAMEs to DNS only, then verify the apex redirect, `www` HTTPS, and the image proxy. `pnpm build` continues to produce the Netlify rollback build.

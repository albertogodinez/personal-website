# Migrate Astro hosting from Netlify to Cloudflare Workers

Status: needs-info

## Resume here

**Current blocker.** Netlify Support asked the domain owner on November 30, 2026 to reply from the email on their Netlify account to confirm the internal transfer. Wait for the owner to reply and Netlify to complete the move. Verify that `albertogodinez.me` appears in the owner's Name.com domain list before editing nameservers.

**Verified and ready.**

- The decision is to keep Astro and React. The Effect UI pilot is complete and its temporary Worker was removed. The hosting migration targets Cloudflare Workers.
- The full Astro preview and dedicated production Worker both passed browser and image checks. Production Worker `personal-website-astro-production` passed those checks at its [workers.dev URL](https://personal-website-astro-production.alberto-godinez90.workers.dev/). The intended deploy revision is `263a40a5afec481a9f89e4591518cf02a2751e34`. The verification script copied that SHA from the local build record. Remote revision confirmation is pending. The commit is on local branch `migration/astro-cloudflare` in the worktree at `.verify/cloudflare-migration/worktree` relative to the original checkout. The [production Worker checks](../../.verify/cloudflare-migration/production-worker.json) cover the site routes, theme, fonts, memorabilia and real Card picks. The [cover comparison](../../.verify/cloudflare-migration/cover-comparison.json) records 107 Covers that passed HTTP status and image metadata checks, plus the same four fallbacks as the prior workload. The separate browser run decoded two detail images and a fallback.
- The live domain still uses Netlify DNS and hosting. The apex redirects to `www.albertogodinez.me`. Cloudflare has a pending zone with imported DNS-only records. The owner approved the DNS move and production switch after verification. The [DNS handoff record](../../.verify/cloudflare-migration/production-cutover-status.json) contains both sets of nameservers, the verified temporary web targets, and the production Worker name.

**After Netlify completes the transfer.**

1. In the pending Cloudflare zone, replace the scanned Netlify web A/AAAA addresses with stable DNS-only records before changing delegation. Use an apex flattened CNAME to `apex-loadbalancer.netlify.com` and a `www` CNAME to `albertogodinez.netlify.app`. Both targets were tested over HTTPS with the live hostnames. Recheck the Proton Mail MX, SPF, DKIM, and DMARC records against the existing Netlify zone. Review the scanned ACME challenge TXT as a Netlify-managed validation record. Recheck the parent DS record before changing delegation.
2. With the site still served by Netlify, set the domain's nameservers in Name.com to `armfazh.ns.cloudflare.com` and `kara.ns.cloudflare.com`. Verify both at the parent delegation and confirm the Cloudflare zone is active. Check the apex redirect, the `www` HTTPS response, and mail DNS again.
3. Confirm that Cloudflare has active edge certificate coverage for both public hostnames. Then attach them to the verified production Worker and verify HTTPS on each hostname. Preserve the apex-to-`www` redirect, including path and query. Re-run browser and image checks on the public domain. Keep the staged Netlify targets available so they can be restored if routing or TLS fails.
4. After the public deployment is stable, finish the production deploy workflow from `main`, update the Netlify runtime ADR, and decide when to retire the Netlify project. The tested Worker was deployed from the local migration commit through Alchemy. Automatic Cloudflare deployment from `main` is still pending.

See the earlier [framework migration evaluation](../../docs/analysis/research-framework-migration-tanstack-cloudflare-local-first.md).

## Problem Statement

The site is hosted on Netlify while the work queued up behind it — the content
pipeline and the moodboard canvas — both invest in the Cloudflare ecosystem
(Workers, R2). As soon as either of those lands, the data layer lives on
Cloudflare and the site that reads it lives somewhere else. That split means two
dashboards, two CLIs, two sets of environment variables, and two mental models
for anyone debugging a deploy. It also blocks the cheapest version of the content
pipeline, where an R2 binding is simply available to the site at runtime rather
than reached across the public internet.

Migrating now, while the site is still small and the Cloudflare dependencies are
still hypothetical, is much cheaper than migrating later with R2 bindings and
Worker dependencies already wired through the codebase.

## Solution

Move the existing Astro site to Cloudflare Workers with static assets and keep Netlify available for rollback during cutover. The routes, components, content collections, and visual design stay the same. The one on-demand route, `/api/proxy-image`, uses the Cloudflare Images binding on Workers and retains the Sharp handler for the Netlify build.

## User Stories

1. As a site visitor, I want every page to load exactly as it did before, so that the migration is invisible to me.
2. As a site visitor, I want the landing page gradient background to render, so that the page doesn't look broken on first impression.
3. As a site visitor, I want the dark mode toggle to work and remember my choice across page loads, so that my preference persists.
4. As a site visitor, I want the custom fonts to render, so that the site's typography looks intentional rather than falling back to system faces.
5. As a site visitor, I want the memorabilia and favorites filters to work, so that I can browse the collection.
6. As a site visitor, I want the moodboard canvas to render and stay interactive, so that the most demanding page on the site survives the move.
7. As a site visitor, I want moodboard card images to load, so that the canvas isn't a grid of blank planes.
8. As a site visitor, I want the site served over HTTPS with no mixed-content warnings, so that the browser doesn't flag it as insecure.
9. As a site visitor, I want the site to stay reachable throughout the cutover, so that there is no window where the domain fails to resolve.
10. As the site owner, I want hosting on the same platform as my data layer, so that I manage one account, one CLI, and one set of secrets.
11. As the site owner, I want the production build to succeed with the Cloudflare adapter, so that deploys are not blocked by a build failure.
12. As the site owner, I want pushing to the main branch to trigger a deploy automatically, so that shipping does not require me to run a command.
13. As the site owner, I want to preview a production-like build locally before deploying, so that I catch platform-specific breakage before it reaches the domain.
14. As the site owner, I want environment variables configured on Workers, so that the image CDN integration keeps working.
15. As the site owner, I want the Node version pinned in the build settings, so that the deploy environment matches the toolchain I develop against.
16. As the site owner, I want to compare the new deployment against the old one side by side before cutting DNS, so that I find regressions while rollback is still trivial.
17. As the site owner, I want Netlify kept alive until the new deployment is verified, so that I can revert by pointing DNS back.
18. As the site owner, I want Netlify decommissioned once I'm confident, so that I stop paying attention to a platform I no longer use.
19. As the site owner, I want the now-dead Netlify-specific references removed from the codebase, so that nothing pretends to read a variable that will never be set again.
20. As a future maintainer, I want no leftover Netlify assumptions in the config, so that I don't waste time reasoning about a platform the site no longer uses.
21. As a future maintainer, I want the reason the site is on Cloudflare recorded, so that I don't undo a deliberate alignment decision by accident.

## Implementation Decisions

**Build the existing Astro site for both hosts during migration.** The migration worktree uses `pnpm build` for Netlify and `pnpm build:cloudflare` for Workers. `pnpm preview:cloudflare` runs the Workers build locally. Wrangler defines the Workers settings. Alchemy uploaded the built Astro artifact to the preview and production Workers with the authorized Cloudflare session. The Node, pnpm, and TypeScript 5 pins are preserved.

**Keep static output and one on-demand endpoint.** Astro prerenders the pages. The Workers image proxy derives its allowed URLs from the committed Manifest, retains smaller covers, resizes larger covers to 512 pixels wide, and returns an observable transparent fallback for an upstream failure. This is the planned successor to the Netlify runtime described in [ADR 0002](../../docs/adr/0002-selective-ssr-runs-in-netlifys-node-function.md).

**Preserve existing caching and CDN behavior.** Astro emitted immutable headers for its hashed assets on the Workers build. The image proxy retains cache headers for successful responses and `no-store` for fallbacks. Keep any existing Cloudinary integration. Moving content to R2 belongs to the content pipeline.

**Remove obsolete Netlify settings after cutover.** The existing adapter and build remain useful for rollback. After the Cloudflare deployment is stable, remove unused Netlify references such as the footer's build-time variable and revisit the default hosting configuration.

## Testing Decisions

**What a good test looks like here.** This is a migration, so the meaningful
assertion is *parity*: the new deployment behaves as the old one did. Tests
should observe externally visible behaviour — what a browser receives and
renders — and must not assert on adapter internals or build output structure,
which are exactly what the migration changes. There is no new application logic
to unit test.

**Build-level verification.** The production build completes with the Cloudflare
adapter, the type checker passes, and every expected page is present in the build
output. These are the cheapest signals and gate everything else.

**Local preview verification.** Run `pnpm build:cloudflare` and `pnpm preview:cloudflare` to exercise the Astro build in the local Workers runtime.

**Deployed preview verification, against the live Netlify site side by side.**
This is the load-bearing test and the reason for the pre-cutover preview
deployment. Cover each of these, because each is either a past regression or a
platform-sensitive behaviour:

- The landing page gradient background renders. This has broken in a production
  build before, on exactly this kind of build-configuration change, and is the
  single highest-value check.
- The dark mode toggle works and the choice survives a reload.
- Both custom fonts render rather than falling back.
- The React islands hydrate and work: the favorites filter, the accordion, and
  the dialog.
- Content collections render their entries.
- Images served through the CDN load, confirming environment variables reached
  the build.
- The moodboard canvas renders, pans, zooms, and switches layout modes, and its
  card images load — this exercises the proxy route and is where the runtime
  difference will surface if the proxy decision above was wrong.

**Cutover verification.** Verify the public hostnames, canonical redirect, and HTTPS after the switch. Repeat the deployed browser checks against the public domain. Screenshot parity masks the canvas, so pick real Cards and decode actual image responses, including the transparent fallback. Verify that the copied mail records remain published.

**Prior art.** The repo's own pre-push rule already prescribes this shape —
build, then compare the production build against local dev in a browser — so
this is that existing practice applied across two deployments instead of two
environments.

## Out of Scope

- Any change to the site's features, routes, content, or visual design.
- Replacing the image CDN with R2. That is the content pipeline workstream.
- Changes to the content pipeline or moodboard canvas beyond the image proxy runtime.
- Build pipeline changes beyond the adapter swap, environment configuration, and
  the Node version pin.
- Adding Cloudflare capabilities the site doesn't use yet: Workers beyond what
  the adapter generates, KV, D1, Durable Objects, or analytics.
- Performance optimisation. Parity is the goal; if Cloudflare happens to be
  faster, that is a side effect, not a success criterion.

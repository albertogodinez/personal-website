---
title: "cloudflare-r2-content-pipeline"
status: "active"
ticket: ""
ticket_url: ""
ticket_summary: ""
repos: ["personal-website"]
created: 2026-12-04
pr_links: []
transcripts: []
---

# Cloudflare R2 content pipeline

## Overview

Move owned website media to private R2 and retire the Netlify fallback after a Cloudflare rollback rehearsal. Move the memorabilia images first, then add the moodboard manifest and Cover storage. Keep the existing Astro Worker, public hostnames, and any existing R2 routes. Run ingestion in a separate Worker so upstream outages and backfills can be handled independently of site deploys.

## Setup

- PR #15 shipped the site and Alchemy state store. GitHub Actions deployed commit `06a2cc3` at 100% traffic, and the public site passed smoke checks. Base application changes on GitHub main in a dedicated worktree. The local main checkout was behind the deployed commit during this audit.
- Production scope changes need explicit user approval. Rehearse in a local emulator or a private staging environment before changing public traffic, DNS, existing R2 configuration, or third-party services.
- Read the [content pipeline spec](../.scratch/content-pipeline/spec.md) and [website feature map](../.agents/skills/factory-features-personal-website/features/README.md). Keep the spec as the product brief. This plan records implementation order and updates technical assumptions.
- Use separately named staging Worker and bucket resources with independent credentials. Start with committed fixtures and an empty staging bucket.

## Problem statement

**Observed.** The [moodboard adapter](../src/components/moodboard/data-adapter.ts) imports a checked-in Raindrop export. The export preserves upstream Cover URLs, and the current proxy can resize or serve a fallback for those URLs. A successful resize does not give the site a durable copy. [Memorabilia](../src/pages/memorabilia.astro) has a separate Cloudinary-backed media path.

## Verified baseline, December 7, 2026

| Dependency | Observed today | What the migration needs |
| --- | --- | --- |
| Production Astro Worker | Cloudflare returned the exact route `www.albertogodinez.me/*` for `personal-website-astro-production`. Its settings list Assets, Images, and text bindings. There is no R2 binding on this Worker. The apex redirects to `www`. | Preserve the route and Images binding. Keep the apex redirect, HTTPS upgrade, HSTS, and mail DNS in the cutover checklist. |
| Existing account R2 | The deploy profile got HTTP 403 from the account bucket list. The Worker settings only describe this Worker. Other Workers, R2 buckets, or bucket domains may already serve media. | Before choosing a bucket or creating a production binding, have the owner provide the existing bucket names, domains, routes, and consumers, or use a profile with read-only R2 metadata access. Do not import or modify an existing resource based on a name guess. |
| Memorabilia | `Card.tsx` uses Cloudinary auto format and quality with a 1000px width. The three current IDs, `totk`, `aj_cement_3_qx9fs8`, and `mizuno`, returned WebP with an image-capable client. The Cloudinary cloud name is still a required CI build input. | Stage the three untransformed delivery files, verify them against owner originals where available, and compare format, dimensions, visual quality, and crop. Check the account inventory for other consumers before retiring Cloudinary. |
| Moodboard | The checked-in Raindrop snapshot has 158 items. The current adapter includes 116 and excludes 42 with the expired Instagram hostname. The same-origin proxy allowlists current Manifest URLs, uses the Images binding, and emits a fallback when an upstream Cover fails. | Compare recoverable and missing Covers in staging. The 42 exclusions are a snapshot count. Whether their media can be recovered needs a fresh export or an owned source copy. Do not turn every link or upstream video into a copied file. |
| Netlify | The legacy project hostname still serves HTTP 200. The older cutover notes record proxied apex and `www` CNAMEs with Netlify targets. The current deploy profile can read Worker routes and received HTTP 403 from DNS record listing. The repo still ships a Netlify adapter, Sharp proxy, and Netlify-specific build and verification assumptions. | Verify the current CNAME targets and Netlify integration in the dashboards. Preserve rollback until a Cloudflare-only rollback works, then remove configuration and retire the service with approval. The latest [GitHub Actions run](https://github.com/albertogodinez/personal-website/actions/runs/47463738362/attempts/2) used Cloudflare. This does not establish whether Netlify's separate repository integration is still building. |

## Local rehearsal

- Downloaded the three public, untransformed Cloudinary delivery files. PNG, AVIF and PNG totaled 3,989,002 bytes. The local fixture manifest (local file `.verify/cloudflare-migration/remaining-services-inventory-2026-12-07/manifest.json`) records file types, sizes, and SHA-256 hashes. These are copies of delivered bytes. The Cloudinary account export is still needed to establish whether additional files or authoritative originals exist.
- The local R2 rehearsal (local file `.verify/cloudflare-migration/remaining-services-inventory-2026-12-07/local-r2-rehearsal.json`) read back all three media objects with matching bytes, MIME types and immutable cache metadata. Exactly one of two simultaneous conditional pointer writes succeeded, and rollback restored the previous pointer. Repeat these checks against a private staging bucket. The emulator does not verify Cloudflare Images transformations, public routing, or deployed Worker behavior.

## Provenance trace

Raindrop emits the bookmark ID, link and Cover URL. The [scaffold script](../src/scripts/scaffold-raindrop.ts) snapshots that response and the adapter derives the visitor-facing Manifest Item. The production image proxy consumes the remote URL independently and falls back if the origin fails. Are.na ingestion and a runtime R2 manifest reader are planned. Preserve source IDs, links and cross-posts. Seed with the current collection, and measure the number of recoverable Covers before making any recovery claims.

## Proposed solution

| Slice | Change | Exit check |
| --- | --- | --- |
| 1. Memorabilia on staging R2 | Audit existing R2 routes and inventory the Cloudinary account. Use the three verified local files as staging inputs. Put them in a private staging bucket with content-addressed keys and explicit MIME types. Serve an allowlisted media URL via the existing Worker architecture and its Images binding. Keep the Cloudinary URLs available for rollback, and compare browser format negotiation and performance. | All three cards render and filter correctly on the staging Worker. Cached and uncached fetches have the expected status, dimensions, content type and ETag. |
| 2. Contracts and fixture sync | Reuse the existing Manifest Item type, adding a versioned stored-manifest envelope and schema validation. Preserve each existing Item ID during the backfill or explicitly map any legacy ID. Build Raindrop pagination and idempotent upserts against fixtures. Normalize Are.na in the following slice after checking what private-channel access and real block payloads support. | Replays yield stable IDs, order, and media references. Missing or changed metadata gets an explicit outcome. |
| 3. Ingestion on Workers | Provision private R2 and one ingest Worker with Alchemy. Start with a bounded manual run and a UTC Cron Trigger. Add an authenticated trigger only to serve a verified caller. Check current Raindrop and Are.na auth, pagination, rate limits and automation during staging. Use incremental pages plus a periodic full reconciliation. | A repeated trigger is a no-op, two overlapping runs retain both sets of updates, and one source can fail while the other advances. |
| 4. Serve through the existing Worker | Add a read-only HTTP interface on the existing website Worker for a published manifest and approved media keys. Add its R2 binding explicitly to the Alchemy version configuration. Keep the bucket private. Keep the Astro moodboard page prerendered and load the runtime manifest at the client data boundary. Retain the checked-in export during rollout as a rollback source. | Newly published items appear without a site deploy. Manifest generation and media are usable if source APIs are down. Existing URL paths, filters, and Card selection continue to work. |
| 5. Cloudflare-only production and legacy retirement | With approval, release the validated Worker version and verify published media and the runtime Manifest. Keep the checked-in export and Cloudinary delivery available through rollback. Establish a Cloudflare-only fallback before changing any Netlify-backed DNS targets. Once both rollbacks are rehearsed and the rollback window is closed, remove Cloudinary and Netlify build inputs and integrations in separate changes, then retire the services with approval. Supersede ADR 0002 for the production Worker runtime and retain the CORS rationale in ADR 0001. | The existing public hostnames, redirects, mail DNS, media serving and CI pass with Cloudflare only. No other consumer uses a provider or resource proposed for retirement. |

**Publication and consistency.** Keep immutable generations and publish through a small current pointer. Upload media first, validate the new generation, then conditionally write the pointer against its current ETag. A losing writer reloads the new generation and reapplies its source changes. Conditional publication prevents two runs from silently dropping each other’s updates. Preserve the previous good generation and pause destructive cleanup until a retention and restore drill passes.

**Media and limits.** Use content-addressed media keys and keep a stable Item-to-object reference in the manifest. Deduplicate repeat downloads by checking whether the upstream URL and previously validated representation have changed. Use bounded concurrency, deadlines, streaming and size caps. Only fetch accepted public HTTPS media origins and revalidate redirects. Treat markup and MIME claims as untrusted. A failed download preserves the last good object when possible and otherwise publishes metadata with a fallback. Store video posters and existing embed references. Measure backfill and daily work against Worker invocation limits. Add Queues only if bounded pages and retries cannot meet the freshness target, with idempotent jobs because delivery can repeat.

**Cost baseline.** Use R2 Standard for the first rollout. Record total object bytes, sync writes per run, cache-hit rate, uncached manifest and media reads, Worker CPU per batch, and unique Images transformations. Cloudflare lists 10 GB-month of Standard storage, 1 million Class A writes and 10 million Class B reads per month in the included tier, and Images meters transformations separately. Compare staging measurements and account-wide usage before enabling scheduled sync or moving the Cloudinary inventory. Account-level R2 activation and the actual monthly usage remain to be checked.

**Caching and rollback.** Serve hashed objects with immutable caching and valid Content-Type. Serve the current manifest pointer with an ETag and short freshness, scoped to the intended public fields. Keep credentials, signed upstream URLs and logs out of public responses. Roll back publication by making the last verified generation current. For an application regression, restore the prior Worker version or switch the moodboard reader back to the committed export. Do a staging rollback before switching production reads.

**Source and host boundaries.** Raindrop and Are.na remain collection sources. Cloudflare becomes the runtime, storage and serving layer for owned content. Keep source credentials in the ingest Worker and separate ingest and release permissions. The media release preserves current DNS and routes. Any later Netlify DNS cleanup requires a separate approved change. The previous spec’s IFTTT/webhook behavior, fixed paging assumptions, and old missing-cover counts need fresh account-specific evidence before becoming cutover criteria.

## Acceptance criteria

- [ ] Staging shows repeatable bootstrap, a dry-run object inventory, then a real sync with source counts, added/updated/skipped/failed counts and last successful publication time.
- [ ] Two simultaneous publishes retain both sources. A partial or failed sync keeps a valid pointer, existing metadata and previously owned media. Unauthorized triggers perform no writes.
- [ ] Visitors see a newly synced Item without rebuilding Astro. An upstream outage, expired original URL, and missing Cover each produce the documented result.
- [ ] Direct media requests reject arbitrary keys or external URLs. Assets return the intended Content-Type, ETag, conditional response and cache policy.
- [ ] Run lint, build and dev/production parity. Replay Card selection, filtering, theme and video posters with a staging R2-backed manifest. Compare recoverable covers before and after cutover.
- [ ] Demonstrate manifest and Worker rollback in staging, plus a Cloudflare-only site fallback before touching Netlify DNS. Record the active Worker version and pointer before each production change.
- [ ] Verify all three memorabilia IDs against staging, including desktop and mobile filtering, thumbnail dimensions, format negotiation, cache behavior, and keyboard or pointer detail interaction. Confirm both providers remain usable for the rollback window.
- [ ] Confirm the owner’s inventory of existing R2 routes and all Cloudinary and Netlify consumers. Retire each provider only after traffic, CI, redirects, TLS, mail DNS, and rollback checks pass.

## Manual test plan

1. Run the staging sync with fixture credentials and inspect the run report and current manifest generation. Repeat and verify that Item counts, references and ordering stay stable.
2. Add a bookmark to the staging Raindrop collection and run the configured trigger. Open staging /moodboard, filter by type, select the new Card and close details. Confirm the same Item appears with source access disabled.
3. Force one source to fail and a Cover to return unavailable. Verify the retained Card, last known good object or fallback, and accurate run report.
4. Repoint staging to the previous manifest generation. Confirm the expected rollback in a fresh request, then verify the live configuration has no staging bindings before production cutover.

## Rollback sequence

1. If publishing a new Manifest fails, keep the previous pointer active. To roll back visible content, publish the last verified pointer conditionally and confirm a fresh request sees it. Keep immutable media for each retained generation.
2. If a media or application release regresses, restore the preceding verified Worker version and check the public homepage, memorabilia filters, moodboard canvas and Cover fallback. Keep the old Cloudinary delivery and the checked-in export usable during this window.
3. If a later DNS change regresses routing, restore the recorded web records and proxy statuses. Check HTTPS redirects, HSTS, and mail DNS. Keep the Netlify project online until the replacement rollback has passed and its retirement is approved.

## References

- [Cloudflare Images Workers binding](https://developers.cloudflare.com/images/optimization/binding/)
- [Cloudflare R2 access permissions](https://developers.cloudflare.com/r2/api/tokens/)
- [Cloudflare Worker routing](https://developers.cloudflare.com/workers/configuration/routing/)
- [Astro Cloudflare adapter](https://docs.astro.build/en/guides/integrations-guide/cloudflare/)
- [PR #15](https://github.com/albertogodinez/personal-website/pull/15)
- [R2 Workers API and conditional writes](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
- [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/)
- [Workers Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare Queues delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
- [Raindrop API](https://developer.raindrop.io/v1/raindrops)
- [Are.na v3 channel contents and pagination](https://www.are.na/developers/explore/channel/contents)
- [Alchemy Cloudflare Workers](https://alchemy.run/cloudflare/compute/workers/)
- [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Cloudflare Images pricing](https://developers.cloudflare.com/images/pricing/)

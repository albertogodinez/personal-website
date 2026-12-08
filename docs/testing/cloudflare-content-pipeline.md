# Cloudflare content pipeline verification

The content pipeline runs in the separate content staging build. The production Cloudflare and Netlify builds continue to use the committed Raindrop export, the existing image proxy, and Cloudinary memorabilia delivery. The staging site uses the Cloudinary URLs if an owned memorabilia image fails. A missing or invalid published Manifest makes the staging moodboard load the committed export.

## Reproduce locally

Use Node 24 and run the frozen pnpm install. The fixture Worker and Astro Worker use the same local Wrangler R2 state. For an empty rehearsal bucket, run in a fresh checkout.

```sh
node --test test/content-pipeline.test.ts
node src/scripts/seed-memorabilia.ts "$MEMORABILIA_FIXTURES" --inventory
node src/scripts/seed-memorabilia.ts "$MEMORABILIA_FIXTURES" --local
pnpm exec astro check --config astro.config.content-staging.mjs
pnpm exec astro build --config astro.config.content-staging.mjs
node alchemy.run.ts --content-staging
```

Set `MEMORABILIA_FIXTURES` to the directory containing `totk.png`, `aj_cement_3_qx9fs8.avif` and `mizuno.png`. The seed command verifies all three SHA-256 digests before the first upload. The inventory is dry-run and contains the local path, bytes, MIME type and R2 key.

Start the two Workers in separate terminals.

```sh
pnpm exec wrangler dev --ip 127.0.0.1 --port 4321 --config dist/content-staging/server/wrangler.json --persist-to .wrangler/state --local
pnpm exec wrangler dev --ip 127.0.0.1 --port 4322 --config test/fixtures/wrangler.content-fixture.jsonc --persist-to .wrangler/state --local --var FIXTURE_MODE:1
```

Bootstrap from the committed export and publish both fixture sources into the running Astro build.

```sh
curl -fsS -X POST 'http://127.0.0.1:4322/bootstrap?dryRun=1'
curl -fsS -X POST http://127.0.0.1:4322/bootstrap
curl -fsS -X POST http://127.0.0.1:4322/raindrop &
raindrop_job=$!
curl -fsS -X POST http://127.0.0.1:4322/arena &
arena_job=$!
wait "$raindrop_job" && wait "$arena_job"
node test/content-pipeline-http.ts http://127.0.0.1:4321 "$MEMORABILIA_FIXTURES"
```

A fresh run reads 158 Raindrop Items, preserves 116 IDs and leaves the 42 historical Instagram exclusions to the maintainer. The fixture bootstrap deliberately leaves the imported Covers on the fallback and publishes two separate fixture Items with one shared test image. The fixture image proves content-addressed storage without contacting either upstream service. Open `/memorabilia`, switch category and year, and open one of the displayed cards. On `/moodboard`, select Video and locate the published fixture Card, open its details, and press Escape to close. The Video poster comes from the owned Cover path.

Use the local fixture Worker to compare a successful repeat with a partial failure. A repeat of `POST /raindrop` keeps the current generation. `POST /partial` applies a Raindrop metadata change and reports a 410 Cover and an unavailable Are.na source. The previous owned Cover remains readable. `GET /unauthorized` returns 401 without touching R2. `POST /current` gives the current pointer ETag and generation. For the local rollback rehearsal, supply the saved generation and current pointer ETag as query parameters to `POST /rollback` and read the Astro manifest again.

## Account-backed staging

The maintainer verifies the Cloudflare account, R2 activation, nonproduction state access and permission to manage the two named staging Workers and the private bucket. They also verify the isolated private route or Access for the staging site, the intended Raindrop collection and Are.na channel, and the identity and private path of any trigger caller. The release code requires a matching staging account ID and an explicit staging enable flag. Both staging Workers have public `workers.dev` and preview URLs disabled. The stack declares no hostname or DNS changes.

Build and check the staging Astro bundle before deploying the `content-staging-bootstrap` stage. That stage provisions the Standard R2 bucket `personal-website-content-staging` and the staging site and ingest Workers. With verified sources, enable ingestion with `CONTENT_STAGING_ENABLE_SOURCES=1` and stage-scoped IDs and secrets. Raindrop uses a nonzero collection ID. Are.na accepts a private channel ID or slug and a read-scoped token. The pipeline has hourly incremental reads at minute 17 UTC and a daily full reconciliation at 03:00 UTC. Full runs inspect at most 10 pages per source, and reports mark truncation. Cover requests use three concurrent downloads at most, a per-source request budget, and an offset to rotate through pages on subsequent runs.

The operator can send authenticated `POST /sync?mode=full&dryRun=1` to the ingest Worker on its verified private path. A dry run fetches approved source metadata and inventories a bounded batch of Covers by key, byte count and MIME type. It writes neither media nor a Manifest. Use the reports to choose the next offset and compare the two sources after the real run. A successful report records added, updated, skipped, missing, deferred, copied and failed counts per source and the last successful publication time. An upstream failure retains prior source data. When a changed Cover cannot be fetched, the previously owned Cover remains available. Items without an owned Cover use the same-origin placeholder. The allowlist in `src/content-pipeline/covers.ts` limits outbound origins and validates every redirect.

Record the active staging Worker version and current Manifest pointer before the first rehearsal. The `content-staging` stage uploads an Astro version onto the already created private staging site. Its R2 binding references the same private bucket. For a Manifest rollback, send authenticated `POST /rollback?generation=<saved-generation>` with `If-Match` set to the quoted current R2 pointer ETag. The public Manifest ETag derives from the generation and serves a different purpose. Verify the restored Manifest and its Cover status through the staging site. For the separate Worker rollback, restore the recorded staging Worker version and replay the staging routes. Retain immutable media and Manifest generations for the approved rollback window.

Before scheduling source work or considering production cutover, record source access and limits, Cloudflare Images results and cache hits, Worker CPU, R2 counts and bytes, and the account's actual usage. Compare staging crops and browser responses against the retained Cloudinary delivery and verify Cloudflare-only rollback. The maintainer separately owns production routing, DNS, provider retirement, and recovery decisions for the 42 historical Covers.

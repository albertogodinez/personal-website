# 14 — Verify Moodboard interactions across dev and production

Status: ready-for-agent

## Historical merge gate

This repo's `AGENTS.md` requires that a production build be compared against
the local dev server before pushing to main. That check is still owed for the
moodboard branch, and it has caught real regressions here before — CSS imported
from inside a `client:only` component is extracted in dev but not in the static
build.

This is the merge gate for the whole feature, so it runs after the visible work
lands and after device verification.

## Do

1. Run `pnpm build`.
2. Serve the production output and open the moodboard page beside the dev
   server.
3. Compare layout, styles, fonts and assets — specifically check that
   `src/styles/moodboard-canvas.css` is present in the built output, since it
   is imported from the Astro page precisely to survive the static build.
4. Verify all three layout modes, the filter bar, the mode switch and the detail
   overlay render identically, and that proxied covers load in production.
5. Capture screenshots of both for the record.

## Done when

- Production output matches dev for all three modes and the overlay.
- No console errors in the production build.
- Screenshots and any differences found are recorded in the ticket comments.

## Comments

### 2026-12-04 closeout audit

The original merge gate is complete. [CI](../../../.github/workflows/ci.yml) and the [pre-push hook](../../../.husky/pre-push) now run the production build and dev/production visual comparison. [verify-site](../../../src/scripts/verify-site.ts) hides the canvas during parity, and its local static production server does not serve the deployed Image proxy. The [Dec 2 public Cloudflare replay](../../cloudflare-migration/spec.md#resume-here) exercised filtering, Card selection and proxied covers on production. Keep this issue open for the remaining comparison: drive all three layout modes and the detail overlay in dev and the deployed build, capture the visible canvas and record console errors. That desktop check can run independently of [physical-phone measurements](13-mobile-device-verification.md).

# 03 — Serve full-resolution images to the detail overlay

Status: ready-for-agent

`src/pages/api/proxy-image.ts` resizes every image to 512px wide. That cap is
correct for canvas textures — it was the load-bearing fix for the p99 texture
decode tail — but `src/components/moodboard/DetailOverlay.tsx` reuses the same
proxied URL, so opening a card shows a soft, upscaled image.

## Do

- Add an opt-out to the proxy so a caller can request an uncapped variant
  (e.g. a query parameter), keeping 512px as the default so canvas behaviour
  is unchanged by omission.
- Request the uncapped variant from `DetailOverlay` only.
- Keep the existing transparent-pixel fallback and `X-Proxy-Fallback` header
  behaviour on both paths.
- Keep the `sharp` failure fallback (animated GIFs and SVGs fall through to the
  original buffer) intact for both variants.

## Done when

- The overlay shows a full-resolution image; the canvas still receives 512px.
- Omitting the new parameter yields exactly today's behaviour.
- Proxy behaviour is covered by tests for both variants, the fallback pixel,
  and the resize-skip path.

## Comments

### 2026-12-04 closeout audit

Open. [DetailOverlay](../../../src/components/moodboard/DetailOverlay.tsx) requests the same Image proxy URL shape as [CardMesh](../../../src/components/moodboard/CardMesh.tsx). The [Netlify handler](../../../src/pages/api/proxy-image.ts) and the [deployed Workers design](../../cloudflare-migration/spec.md#implementation-decisions) both retain the 512-pixel cap for larger covers. A full-resolution detail variant and tests for both variants remain open. Coordinate with the Cloudflare workstream so the served production handler supports the chosen contract.

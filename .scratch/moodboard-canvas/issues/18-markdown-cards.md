# 18 — Markdown cards

Status: ready-for-agent

Genuinely blocked on the content-pipeline workstream at
`.scratch/content-pipeline/`, not on any ticket in this directory. The gate is
data: no markdown items exist to build against, and the pipeline is what would
produce them. There is no `Blocked by:` line because the convention only
resolves `NN` references within this directory.

Of the content-type coverage the canvas was meant to reach, video cards are done
(in-scene play badge plus autoplaying `youtube-nocookie` playback in the overlay).
Markdown cards remain unbuilt and have no backing data — nothing in the
Raindrop collection is markdown today.

Gated on data, not effort: building against no data risks designing for the
wrong content shape.

## Do

- Once the content pipeline produces markdown items, render them as cards:
  decide whether the card face shows rendered markdown as a texture or a
  styled title treatment, and what the detail overlay shows.
- Add `markdown` to content-type derivation in
  `src/components/moodboard/data-adapter.ts`, to the filter bar, and to cluster
  assignment in `src/components/moodboard/layouts/clustered.ts`.
- Check the cluster size before adding a cluster for it — see ticket 08, which
  exists because a two-item cluster reads as a mistake.

## Done when

- Markdown items render as cards in all three layout modes.
- They are filterable, and their cluster (if any) is large enough to not read
  as an outlier.
- Content-type derivation for markdown is covered by a test.

## Comments

### 2026-12-04 closeout audit

Open after the [Content sync pipeline](../../content-pipeline/spec.md) supplies actual Markdown Items. The [adapter](../../../src/components/moodboard/data-adapter.ts) and [filter](../../../src/components/moodboard/FilterBar.tsx) handle image, GIF, video, and link Items. The current Manifest produces zero Markdown Items. Use the first real Items to test rendering and filtering across all layout modes.

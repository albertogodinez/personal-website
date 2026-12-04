# 08 — Fold the gif cluster into video

Status: wontfix

The `gif` content type holds 2 items, so clustered mode shows one tiny outlier
group beside clusters of dozens. Visually it reads as a mistake.

## Do

- Decide whether `gif` folds into `video` for clustering purposes only, or for
  filtering too. Prefer clustering-only if the filter bar's `gif` option is
  still worth offering — the two concerns are separable.
- Implement in `src/components/moodboard/layouts/clustered.ts` (cluster
  assignment) and/or `src/components/moodboard/data-adapter.ts` (content-type
  derivation), depending on that decision.
- Record the decision in the ticket comments; if it changes what content types
  mean repo-wide, it belongs in `GLOSSARY.md` rather than only here.

## Done when

- Clustered mode has no two-item outlier group.
- The filter bar still behaves sensibly for whatever `gif` now means.
- Cluster assignment is covered by a test.

## Comments

### 2026-12-04 closeout audit

Closed for the current Manifest. Running the [adapter](../../../src/components/moodboard/data-adapter.ts) over the [checked-in Manifest](../../../src/content/moodboard/raindrop-collection.json) returned 82 image Items, 18 video Items, 16 link Items, and zero GIF Items. [Cluster assignment](../../../src/components/moodboard/layouts/clustered.ts) still reserves a separate GIF group, and the GIF filter remains. Revisit group assignment if a small GIF group actually reappears. Zero-match messaging is tracked in [02](02-empty-state.md).

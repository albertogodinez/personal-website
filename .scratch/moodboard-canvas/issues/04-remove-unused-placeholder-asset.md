# 04 — Remove the unreferenced placeholder card asset

Status: resolved

`public/placeholder-card.jpg` is not referenced anywhere. It became dead when
failed covers started skipping their mesh entirely rather than drawing a
placeholder — which is the behaviour we want.

## Do

- Confirm it is genuinely unreferenced (search source, styles and content JSON,
  not just component files).
- Delete it.

## Done when

- The asset is gone and the production build still succeeds.
- If the search turns up a reference, close this ticket as not-applicable and
  record where it is used instead of deleting.

## Comments

### 2026-12-04 closeout audit

Closed. Git's tracked tree at `8c72f90` contains no `public/placeholder-card.jpg` and a tracked-text search found the name only in this issue. The production build in the closeout checkout passed. No asset removal is needed.

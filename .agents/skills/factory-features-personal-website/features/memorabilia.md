---
id: memorabilia
title: Memorabilia
status: shipped
summary: Browse the favorites collection by category and year.
covers: ["route:/memorabilia"]
code:
  - path: src/pages/memorabilia.astro
  - path: src/components/selection/SelectionHandler.tsx
  - path: src/components/FavoritesCollectionHandler.tsx
last_verified: 2026-12-07
---

# Memorabilia

Browse the favorites collection by category and year.

## Sub-features

- category-picker
- year-picker

## How to get to it (user POV)

Open `/memorabilia` on the site.

## Driving it with a browser

Preconditions: The site is running locally.

- Capture the initial view with `pnpm verify:site shot /memorabilia`.
- Use `h1 .action-trigger` to open a heading picker and `[role="option"]` to choose a value. Use a tap on touch viewports.
- Select `sneakers`, then `2024` for an empty collection or `2023` for two cards. Wait for the collection to update after the heading changes. Open a card and check that its details are visible.
- For an R2 check, start the [local content staging build](../../../../docs/testing/cloudflare-content-pipeline.md), wait for the Images responses and confirm that all three `/api/memorabilia-image/` images decode before applying filters.

## Where to change it

- Change the pickers in SelectionHandler and the collection display in FavoritesCollectionHandler. The page loads the favorites collection.

## Gotchas

The filters update the card list after the heading changes. Check the resulting card count and image decode before taking a screenshot or opening details.

An R2 run also covers the separate moodboard Manifest. In Timeline mode, toggle `Shift+D`, let the camera settle after each drag, and hover the fixture Card before clicking. Press Escape to close its details. To check shared texture loading, delay the fixture Cover response until after switching layouts.

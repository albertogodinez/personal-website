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
last_verified: never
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
- Click the category or year in the heading. Choose an option in the dialog and inspect the filtered collection.

## Where to change it

- Change the pickers in SelectionHandler and the collection display in FavoritesCollectionHandler. The page loads the favorites collection.

## Gotchas

This older favorites browser and the moodboard have different data sources.

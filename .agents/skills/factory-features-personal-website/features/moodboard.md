---
id: moodboard
title: 3D moodboard
status: shipped
summary: Explore Raindrop cards on a pannable, zoomable 3D canvas.
covers: ["route:/moodboard"]
code:
  - path: src/pages/moodboard.astro
  - path: src/components/moodboard/MoodboardCanvas.tsx
  - path: src/components/moodboard/CameraRig.tsx
  - path: src/components/moodboard/layouts
  - path: src/components/moodboard/FilterBar.tsx
  - path: src/components/moodboard/DetailOverlay.tsx
  - path: src/components/moodboard/PerformanceStats.tsx
  - path: src/content/moodboard/raindrop-collection.json
last_verified: never
---

# 3D moodboard

Explore Raindrop cards on a pannable, zoomable 3D canvas.

## Sub-features

- camera
- layouts
- filters
- card-details
- debug-overlay

## How to get to it (user POV)

Open `/moodboard` on the site.

## Driving it with a browser

Preconditions: The site is running locally.

- Capture the initial view with `pnpm verify:site shot /moodboard`.
- Drag to pan and scroll to zoom. Switch between infinite (chunked), clustered and timeline at the top right. Select all, image, gif, video or link in the bottom filter bar and watch nonmatching cards dim. Click a card to open its details, press Escape to close, and toggle Shift+D for card, chunk and camera statistics.

## Where to change it

- Change panning or zoom in CameraRig, placement in layouts and scene rendering in MoodboardCanvas. FilterBar, DetailOverlay and PerformanceStats own their respective controls. The committed Raindrop export supplies the cards.

## Gotchas

Textures load through /api/proxy-image. Use a dev server for texture checks. Parity masks the canvas, so inspect the shot and the debug overlay for scene changes.

---
id: not-found
title: Page not found
status: shipped
summary: An unknown address displays a message and a looping ocean video.
covers: ["route:/404"]
code:
  - path: src/pages/404.astro
  - path: public/videos/ocean.mp4
last_verified: 2026-11-30
---

# Page not found

An unknown address displays a message and a looping ocean video.

## Sub-features

- missing-page
- ocean-video

## How to get to it (user POV)

Open `/404` on the site.

## Driving it with a browser

Preconditions: The site is running locally.

- Capture the initial view with `pnpm verify:site shot /404`.
- Open /404. The heading reads “sorry, nothing was found here 🫠” and the muted ocean video loops below it. Request an unknown URL to exercise the fallback.

## Where to change it

- Edit the heading and playback attributes in the page or replace the ocean clip in public/videos.

## Gotchas

A direct visit to /404 checks the content. An unknown URL also exercises the hosting fallback.

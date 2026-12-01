---
id: landing
title: Landing page
status: shipped
summary: Read the profile, expand work experience and switch themes.
covers: ["route:/"]
code:
  - path: src/pages/index.astro
  - path: src/styles/landing.css
  - path: src/layouts/BaseLayout.astro
last_verified: never
---

# Landing page

Read the profile, expand work experience and switch themes.

## Sub-features

- experience
- theme-toggle
- contact-links

## How to get to it (user POV)

Open `/` on the site.

## Driving it with a browser

Preconditions: The site is running locally.

- Capture the initial view with `pnpm verify:site shot /`.
- Click an experience row header to expand its details. Click the lamp in the sticky navbar to toggle dark mode, then reload to check persistence. The landing page fades in and provides its own email, LinkedIn and GitHub links.

## Where to change it

- Edit the experience rows, lamp control and contact links in the page. Adjust entrance timing in the landing stylesheet and the initial theme in BaseLayout.

## Gotchas

The layout hides the shared footer here. A saved theme takes precedence over the browser preference.

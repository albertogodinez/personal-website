---
name: factory-features-personal-website
description: Where a feature lives in personal-website, how to reach it and which files change its behavior.
user_invocable: true
---

# Personal website features

Open the [feature index](features/README.md) and follow the entry for the visitor action.

## Launch

Run `pnpm dev` from the repo root and open the local URL it prints. For a single screenshot, `pnpm verify:site shot /` manages its own server.

## Auth

All four pages are public.

## Doctor

Run `pnpm verify:site routes` to list the static pages. Check the index against them with `node .agents/skills/factory-feature-map/scripts/check-map.mjs --strict`.

## Drive

Open the route in the feature entry and follow its controls. Use dev mode for the moodboard image proxy.

## Evidence

Follow [verify-site](../verify-site/SKILL.md) for screenshots and parity. For a map verification, copy the screenshot into the feature's directory under `<stateRoot>/feature-map/personal-website/`. Resolve the root with `node .agents/skills/factory-context/scripts/resolve.mjs --field stateRoot`.

## Cleanup

Stop a dev server you started with Ctrl+C. The screenshot command closes its own server.

# Site design

Before proposing a visual change, open the affected route on mobile and desktop.
Use the [feature map](.agents/skills/factory-features-personal-website/features/README.md)
to reach the relevant state. Capture both views with `pnpm verify:site shot <route> --viewport mobile`
and again with `--viewport desktop`. Inspect the images. For shared changes, check all four routes.

## What ties the pages together

Keep the personal voice, compact type and green accents recognizable as visitors
move between pages. Let the content determine how much space each page needs.

- Start with [BaseLayout](src/layouts/BaseLayout.astro) and [global styles](src/styles/global.css).
  The layout supplies the gradient and optional footer. A saved theme takes
  precedence over the system preference. Check light and dark with `--theme light` and `--theme dark`.
- Reuse [theme tokens](src/styles/variables.css). Pair `--bg` with `--text`,
  reserve `--text-muted` for supporting details and use `--divider` for separation.
  Check contrast over the gradient and over media, especially for small labels.
- Use Departure Mono (`--font-primary`, with Space Mono fallback) for body text
  and controls. Butler (`--font-secondary`) gives selected headings more presence.
  Match the surrounding `--text-*` or fluid `--fs-*` scale and use `--space-*` for spacing.
- Look for an existing component before adding a variant. Keep route-specific
  treatments local. When extending a shared token, review its consumers in both themes.

## What each page needs

- [Home](src/pages/index.astro) pairs a lowercase introduction with expandable
  experience rows. Keep dates easy to scan when the columns stack. Reuse
  [Navbar](src/components/Navbar.astro) for the lamp and preserve the page’s own contact links.
- [Memorabilia](src/pages/memorabilia.astro) puts category and year directly in
  the centered Butler heading. Keep both choices visible above the favorites and
  reuse the [selection dialogs](src/components/selection/SelectionHandler.tsx).
- [Moodboard](src/pages/moodboard.astro) leaves the center free for Cards. Keep
  the Layout mode and filter controls at the edges using the existing
  [glass controls](src/styles/moodboard-canvas.css). A compact sci-fi readout
  could suit canvas diagnostics. Keep that treatment specific to this page.
- [404](src/pages/404.astro) pairs a short, friendly message with a looping
  ocean video. Make the message clear even before the video loads.

## Review the result

Repeat the captures at the same sizes, themes and interaction states. Include
the before and after images in the review. Check for clipping, visible keyboard
focus and usable touch controls. Exercise changed interactions with reduced motion.

Run `pnpm verify:site parity` to compare dev with the production build.
Inspect any diffs. Parity hides canvas and video, so check Card interaction
and video playback directly in the browser when affected. See the
[verification guide](.agents/skills/verify-site/SKILL.md) for details.

Judge the screenshots side by side. What draws the eye first? Can visitors
find the next action? Does the page still feel like part of the same site?

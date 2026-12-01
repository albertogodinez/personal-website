# Effect UI moodboard preview

This Vite entry uses the site's Manifest adapter, infinite layout mode and moodboard styles. Its own pnpm project pins Effect `4.1.6`, TypeScript `6.0.3` and Three.js `0.187.0`. The UI, UI Kit and Devtools snapshots report version `0.0.0` and all come from commit `9a74c8278e18ceea2ef0aa153d1b78fb69a8694a`. The Astro site uses its existing TypeScript 5 project. [Effect UI snapshot instructions](https://github.com/Effect-TS/ui/blob/9a74c8278e18ceea2ef0aa153d1b78fb69a8694a/README.md#snapshots)

Run the following from `preview/moodboard` with the repository's Node and pnpm pins.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm dev
```

Vite serves `/moodboard` and proxies image requests to the local Worker development server at `http://127.0.0.1:4381`. Start that server with `pnpm dev` in `preview/moodboard/worker`. Set `MOODBOARD_IMAGE_ORIGIN` to use another local origin. The Worker serves the files generated in `dist/`.

Run `MOODBOARD_DEVTOOLS=1 pnpm dev` for the local message inspector and its loopback MCP endpoint at `http://127.0.0.1:4774/mcp`. The Story and Scene exercise the five parent messages recorded from the image filter, two mesh picks, Escape and Close.

# Moodboard preview Worker

The Worker serves the standalone `/moodboard` build and its same-origin image proxy. The preview uses the Cloudflare Images binding. The Node fixture Layer and Alchemy's local workerd emulator provide two ways to check the same proxy operation locally. Both fetch real Card covers from the approved upstream URLs.

The allowlist contains SHA-256 digests of the exact 116 adapted media URLs at the baseline commit, paired with their Card IDs. The source loader checks each HTTPS redirect against the known hosts and never fetches an unlisted input URL. Two generated PNG assets exercise the 512-pixel cutoff. An absent asset exercises the observable upstream 404 fallback.

## Local checks

Use the repo's Node and pnpm pins. Run these from `preview/moodboard/worker` after the preview UI dependencies are installed.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm --dir .. build
node prepare-assets.mjs
pnpm exec alchemy dev --stage moodboard-pilot-local --no-input --fast-distilled
```

From a second shell in the Worker directory, run `pnpm --silent verify http://127.0.0.1:14361`. Set `MOODBOARD_PREVIEW_SOURCE_SHA` on the emulator command and pass the same SHA as the second argument to `verify` when checking an integrated commit. The Node fixture server runs with `pnpm dev` on port 4381. Use `pnpm --silent verify http://127.0.0.1:4381` for that server.

The verifier reads the preview SHA, checks direct navigation, reload and the bundled module, and decodes each image response. It records request URLs, headers, dimensions, format and pixel samples. Save its JSON alongside any browser evidence.

## Deploy the pilot stage

Sign in on the intended preview account and confirm the account's existing workers.dev subdomain. Use a named Alchemy profile or an existing short-lived token scoped to the preview account. For OAuth, run the following in an interactive terminal. [Alchemy profile documentation](https://alchemy.run/cli/profile/)

```sh
pnpm exec alchemy profile create moodboard-pilot
pnpm exec alchemy profile edit --profile moodboard-pilot --add Cloudflare
pnpm exec alchemy profile show --profile moodboard-pilot --no-input
```

Set `MOODBOARD_PREVIEW_SOURCE_SHA` to the full approved integrated SHA. In a clean checkout of that SHA, install the UI and Worker from their frozen lockfiles, build the UI, and run `node prepare-assets.mjs` as above. Review a read-only plan before deploying. It should contain a single new Worker with the Images binding and a source SHA variable.

```sh
test "$(git rev-parse HEAD)" = "$MOODBOARD_PREVIEW_SOURCE_SHA"
test -z "$(git status --porcelain --untracked-files=normal -- ..)"
pnpm exec alchemy plan --stage moodboard-pilot --profile moodboard-pilot --no-input --fast-distilled
pnpm exec alchemy deploy --stage moodboard-pilot --profile moodboard-pilot --no-input --yes --fast-distilled
pnpm --silent verify "$PREVIEW_URL" "$MOODBOARD_PREVIEW_SOURCE_SHA"
```

The deploy prints the Worker URL. Set `PREVIEW_URL` to that origin, and open `/moodboard` for independent browser checks. Keep the same checkout and local `.alchemy` state until cleanup. After the browser and proxy evidence is saved, remove the stage from that workspace with the same preview profile and source SHA.

```sh
pnpm exec alchemy destroy --stage moodboard-pilot --profile moodboard-pilot --no-input --yes --fast-distilled
```

The preview uses a SHA-specific workers.dev hostname and Alchemy local state. [Alchemy Worker configuration](https://alchemy.run/cloudflare/compute/workers/) · [Cloudflare Images binding](https://developers.cloudflare.com/images/optimization/binding/)

import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import { Effect } from 'effect';
import { existsSync, readFileSync } from 'node:fs';

const workerName = 'personal-website-astro-production';
const output = './dist/cloudflare';
const entry = 'entry.mjs';
const moduleGlobs = ['**/*.js', '**/*.mjs'];

function readWorkerBuild() {
  const config = JSON.parse(readFileSync(`${output}/server/wrangler.json`, 'utf8'));
  const expectedRules = [{ type: 'ESModule', globs: moduleGlobs }];
  if (
    config.name !== workerName ||
    config.main !== entry ||
    config.assets?.directory !== '../client' ||
    config.assets?.binding !== 'ASSETS' ||
    Object.keys(config.assets).length !== 2 ||
    config.images?.binding !== 'IMAGES' ||
    JSON.stringify(config.rules) !== JSON.stringify(expectedRules) ||
    typeof config.compatibility_date !== 'string' ||
    !Array.isArray(config.compatibility_flags) ||
    !existsSync(`${output}/server/${entry}`) ||
    !existsSync(`${output}/client/index.html`)
  ) {
    throw new Error('The Astro Worker build no longer matches the Alchemy release settings.');
  }
  return {
    main: `${output}/server/${entry}`,
    assets: `${output}/client`,
    compatibility: {
      date: config.compatibility_date as string,
      flags: config.compatibility_flags as string[]
    }
  };
}

if (import.meta.main) {
  readWorkerBuild();
  process.stdout.write('Astro Worker entry, assets and bindings match the Alchemy release.\n');
}

export default Alchemy.Stack(
  'PersonalWebsiteRelease',
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const sourceSha = process.env.GITHUB_SHA;
    if (stage !== 'production' || !sourceSha || !/^[0-9a-f]{40}$/.test(sourceSha)) {
      return yield* Effect.die(new Error('Select the production stage and set GITHUB_SHA to the full commit SHA.'));
    }

    const worker = yield* Cloudflare.Worker('AstroRelease', {
      ...readWorkerBuild(),
      bundle: false,
      rules: [{ globs: moduleGlobs }],
      env: { IMAGES: Cloudflare.Images.Images('IMAGES') },
      // A version of an existing script has no ownership of its routes or DNS.
      version: { parent: workerName, traffic: 100, message: sourceSha }
    });

    return { sourceSha, versionId: worker.versionId, deploymentId: worker.deploymentId };
  })
);

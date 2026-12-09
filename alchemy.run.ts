import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import { Config, Effect } from 'effect';
import { existsSync, readFileSync } from 'node:fs';
import { schedules } from './src/content-pipeline/ingest-worker.ts';

const workerName = 'personal-website-astro-production';
const stagingWorker = 'personal-website-content-staging';
const stagingIngest = 'personal-website-content-ingest-staging';
const stagingBucket = 'personal-website-content-staging';
const entry = 'entry.mjs';
const moduleGlobs = ['**/*.js', '**/*.mjs'];

function readWorkerBuild(name = workerName, output = './dist/cloudflare') {
  const expectedBucket = name === stagingWorker
    ? [{ binding: 'CONTENT_MEDIA', bucket_name: stagingBucket }]
    : [];
  const config = JSON.parse(readFileSync(`${output}/server/wrangler.json`, 'utf8'));
  const expectedRules = [{ type: 'ESModule', globs: moduleGlobs }];
  if (
    config.name !== name ||
    config.main !== entry ||
    config.assets?.directory !== '../client' ||
    config.assets?.binding !== 'ASSETS' ||
    Object.keys(config.assets).length !== 2 ||
    config.images?.binding !== 'IMAGES' ||
    JSON.stringify(config.r2_buckets ?? []) !== JSON.stringify(expectedBucket) ||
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
  if (process.argv.includes('--content-staging')) {
    readWorkerBuild(stagingWorker, './dist/content-staging');
  } else {
    readWorkerBuild();
  }
  process.stdout.write('Astro Worker entry, assets and bindings match the Alchemy release.\n');
}

export default Alchemy.Stack(
  'PersonalWebsiteRelease',
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const sourceSha = process.env.GITHUB_SHA;
    if (stage === 'content-staging-bootstrap' || stage === 'content-staging') {
      const stagingAccount = process.env.CONTENT_STAGING_ACCOUNT_ID;
      if (process.env.CONTENT_STAGING_APPROVED !== '1' || !stagingAccount ||
        stagingAccount !== process.env.CLOUDFLARE_ACCOUNT_ID ||
        !sourceSha || !/^[0-9a-f]{40}$/.test(sourceSha)) {
        return yield* Effect.die(new Error('Verify the isolated staging account, set CONTENT_STAGING_APPROVED=1, and set GITHUB_SHA.'));
      }
      const builtSite = readWorkerBuild(stagingWorker, './dist/content-staging');

      if (stage === 'content-staging') {
        const bucket = Cloudflare.R2.Bucket.lookup({ name: stagingBucket });
        const site = yield* Cloudflare.Worker('ContentStagingRelease', {
          ...builtSite,
          bundle: false,
          rules: [{ globs: moduleGlobs }],
          env: { CONTENT_MEDIA: bucket, IMAGES: Cloudflare.Images.Images('IMAGES') },
          version: { parent: stagingWorker, traffic: 100, message: sourceSha },
        });
        return { sourceSha, versionId: site.versionId, deploymentId: site.deploymentId };
      }

      const bucket = yield* Cloudflare.R2.Bucket('ContentStagingBucket', {
        name: stagingBucket,
        storageClass: 'Standard',
        publicAccess: false,
      });
      const enableSync = process.env.CONTENT_STAGING_ENABLE_SOURCES === '1';
      const sourceBindings: Cloudflare.WorkerBindingProps = enableSync ? {
        RAINDROP_COLLECTION_ID: Config.NonEmptyString('RAINDROP_COLLECTION_ID'),
        RAINDROP_API_TOKEN: Config.Redacted('RAINDROP_API_TOKEN'),
        ARENA_CHANNEL_ID: Config.NonEmptyString('ARENA_CHANNEL_ID'),
        ARENA_API_TOKEN: Config.Redacted('ARENA_API_TOKEN'),
        SYNC_TRIGGER_TOKEN: Config.Redacted('SYNC_TRIGGER_TOKEN'),
      } : {};
      const ingest = yield* Cloudflare.Worker('ContentStagingIngest', {
        main: './src/content-pipeline/ingest-worker.ts',
        name: stagingIngest,
        compatibility: builtSite.compatibility,
        workersDev: false,
        crons: enableSync ? schedules : [],
        env: { CONTENT_MEDIA: bucket, IMAGES: Cloudflare.Images.Images('IMAGES'), ...sourceBindings },
      });
      const site = yield* Cloudflare.Worker('ContentStagingSite', {
        ...builtSite,
        name: stagingWorker,
        workersDev: false,
        bundle: false,
        rules: [{ globs: moduleGlobs }],
        env: { CONTENT_MEDIA: bucket, IMAGES: Cloudflare.Images.Images('IMAGES') },
      });
      return { sourceSha, site: site.workerName, ingest: ingest.workerName, bucket: bucket.bucketName };
    }
    if (stage !== 'production' || !sourceSha || !/^[0-9a-f]{40}$/.test(sourceSha)) {
      return yield* Effect.die(new Error('Select the production stage and set GITHUB_SHA to the full commit SHA.'));
    }

    const worker = yield* Cloudflare.Worker('AstroRelease', {
      ...readWorkerBuild(),
      bundle: false,
      rules: [{ globs: moduleGlobs }],
      env: { IMAGES: Cloudflare.Images.Images('IMAGES') },
      version: { parent: workerName, traffic: 100, message: sourceSha }
    });

    return { sourceSha, versionId: worker.versionId, deploymentId: worker.deploymentId };
  })
);

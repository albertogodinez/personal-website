import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import { Effect } from 'effect';

const pilotStage = 'moodboard-pilot';
const localStage = 'moodboard-pilot-local';
const sourceSha = process.env.MOODBOARD_PREVIEW_SOURCE_SHA ?? 'local';

const worker = Cloudflare.Worker('MoodboardPreview', {
  name: 'personal-website-moodboard-pilot-' + sourceSha.slice(0, 12),
  main: './worker.ts',
  dev: { host: '127.0.0.1', port: 14361, strictPort: true },
  compatibility: { date: '2026-11-02' },
  assets: {
    directory: '../dist',
    htmlHandling: 'none',
    notFoundHandling: 'none',
    runWorkerFirst: ['/moodboard', '/moodboard/', '/api/*'],
  },
  env: { IMAGES: Cloudflare.Images.Images('IMAGES'), SOURCE_SHA: sourceSha },
  observability: { enabled: true },
  workersDev: { enabled: true, previewsEnabled: false },
});

export type WorkerEnv = Cloudflare.InferEnv<typeof worker>;

export default Alchemy.Stack(
  'PersonalWebsiteMoodboardPilot',
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    if (stage !== pilotStage && stage !== localStage) {
      return yield* Effect.die(new Error('Choose the dedicated moodboard pilot stage.'));
    }

    if (stage === pilotStage && !/^[a-f0-9]{40}$/.test(sourceSha)) {
      return yield* Effect.die(new Error('Set MOODBOARD_PREVIEW_SOURCE_SHA to the full integrated source SHA.'));
    }

    const deployed = yield* worker;
    return { url: deployed.url, sourceSha };
  }),
);

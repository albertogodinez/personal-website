import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { memorabilia, memorabiliaAsset } from '../content-pipeline/memorabilia.ts';
import { immutable } from '../content-pipeline/r2.ts';

const [fixtureDir, mode] = process.argv.slice(2);
if (!fixtureDir || !['--inventory', '--local'].includes(mode)) {
  throw new Error('Usage: node src/scripts/seed-memorabilia.ts <fixture directory> --inventory|--local');
}
const files = Object.keys(memorabilia).map((id) => {
  const asset = memorabiliaAsset(id);
  if (!asset) throw new Error(`Unknown fixture: ${id}`);
  const file = join(fixtureDir, `${id}.${asset.type.slice(6)}`);
  const bytes = readFileSync(file);
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== asset.sha256) throw new Error(`Fixture checksum mismatch: ${id}`);
  return { id, file, key: asset.key, type: asset.type, sha256: asset.sha256, bytes: bytes.byteLength };
});
process.stdout.write(JSON.stringify(files, null, 2) + '\n');

if (mode === '--local') {
  for (const file of files) {
    const result = spawnSync('pnpm', [
      'exec', 'wrangler', 'r2', 'object', 'put', `personal-website-content-staging/${file.key}`,
      '--config', 'wrangler.content-staging.jsonc', '--local', '--file', file.file,
      '--content-type', file.type, '--cache-control', immutable,
    ], { stdio: 'inherit' });
    if (result.status !== 0) throw result.error ?? new Error(`Fixture upload failed: ${file.id}`);
  }
}

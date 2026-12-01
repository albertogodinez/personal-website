import { mkdir, stat, writeFile } from 'node:fs/promises';
import { fixturePng, fixtureSizes } from './fixtures.mjs';

const dist = new URL('../dist/', import.meta.url);
await stat(new URL('index.html', dist));
const fixtureDir = new URL('_preview-fixtures/', dist);
await mkdir(fixtureDir, { recursive: true });
await Promise.all(Object.keys(fixtureSizes).map(async (name) => {
  const path = new URL(name + '.png', fixtureDir);
  await writeFile(path, await fixturePng(name));
}));

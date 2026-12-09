/* oxlint-disable eslint/no-await-in-loop -- Each conditional retry must reload and reapply changes to the winning Manifest. */
import { generationKey, parsePointer, parseStoredManifest, pointerKey, sha256 } from './manifest.ts';
import type { StoredItem, StoredManifest } from './manifest.ts';
import type { ContentBucket } from './r2.ts';

const json = { contentType: 'application/json' };
const attempts = 5;

export async function readGeneration(bucket: ContentBucket, generation: string) {
  const object = await bucket.get(generationKey(generation));
  if (!object) throw new Error('Missing Manifest generation');
  const contents = await new Response(object.body).text();
  if (await sha256(contents) !== generation) throw new Error('Manifest generation checksum mismatch');
  return parseStoredManifest(JSON.parse(contents));
}

export async function readCurrent(bucket: ContentBucket) {
  const object = await bucket.get(pointerKey);
  if (!object) return null;
  const { generation, previous } = parsePointer(await object.json());
  const manifest = await readGeneration(bucket, generation);
  return { manifest, generation, previous, etag: object.etag };
}

async function repoint(bucket: ContentBucket, generation: string, current: Awaited<ReturnType<typeof readCurrent>>) {
  return bucket.put(pointerKey, JSON.stringify({ version: 1, generation, previous: current?.generation }), {
    httpMetadata: json,
    onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: '*' },
  });
}

export async function rollback(bucket: ContentBucket, generation: string, expectedEtag: string) {
  const current = await readCurrent(bucket);
  if (current?.etag !== expectedEtag) return false;
  if (current.generation === generation) return true;
  await readGeneration(bucket, generation);
  return Boolean(await repoint(bucket, generation, current));
}

export type ItemChange = Omit<StoredItem, 'cover'> & { cover?: StoredItem['cover'] };
export type Difference = { added: number; updated: number; skipped: number };

export async function publish(bucket: ContentBucket, changes: ItemChange[], now: string, dryRun = false) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const current = await readCurrent(bucket);
    const items = new Map(current?.manifest.items.map((entry) => [entry.item.id, entry]));
    const counts = new Map<MoodboardPlatform, Difference>();
    for (const change of changes) {
      const { item, cover, sourceUpdated } = change;
      const platform = item.sourceMetadata.sourcePlatform;
      const count = counts.get(platform) ?? { added: 0, updated: 0, skipped: 0 };
      counts.set(platform, count);
      const old = items.get(item.id);
      const entry: StoredItem = { item, sourceUpdated, cover: cover ?? old?.cover ?? { state: 'missing' } };
      if (old && (Date.parse(old.sourceUpdated) > Date.parse(sourceUpdated) || JSON.stringify(old) === JSON.stringify(entry))) {
        count.skipped++;
        continue;
      }
      if (old) count.updated++;
      else count.added++;
      items.set(item.id, entry);
    }
    const changed = [...counts.values()].some(({ added, updated }) => added > 0 || updated > 0);
    if (dryRun || !changed) return { generation: current?.generation, lastPublished: current?.manifest.lastSync, counts, dryRun };

    const manifest: StoredManifest = {
      version: 1,
      lastSync: current && Date.parse(current.manifest.lastSync) > Date.parse(now)
        ? current.manifest.lastSync : now,
      items: [...items.values()].toSorted((a, b) =>
        Date.parse(b.item.date) - Date.parse(a.item.date) || a.item.id.localeCompare(b.item.id, 'en')),
    };
    parseStoredManifest(manifest);
    const encoding = JSON.stringify(manifest);
    const generation = await sha256(encoding);
    await bucket.put(generationKey(generation), encoding, {
      httpMetadata: json,
      onlyIf: { etagDoesNotMatch: '*' },
    });
    if (await repoint(bucket, generation, current)) {
      return { generation, lastPublished: manifest.lastSync, counts, dryRun };
    }
  }
  throw new Error('Manifest write contention; retry sync');
}

type MoodboardPlatform = StoredItem['item']['sourceMetadata']['sourcePlatform'];

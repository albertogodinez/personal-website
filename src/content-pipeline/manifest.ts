import type { MoodboardItem, MoodboardManifest } from '../types/moodboard.ts';
import { isDate, publicLink, record } from './source-values.ts';

export const coverTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'] as const;
export type CoverType = (typeof coverTypes)[number];
export type Cover =
  | { state: 'missing' }
  | { state: 'owned'; hash: string; sourceHash: string; type: CoverType };
export type StoredItem = { item: MoodboardItem; cover: Cover; sourceUpdated: string };
export type StoredManifest = { version: 1; lastSync: string; items: StoredItem[] };
export type ManifestPointer = { version: 1; generation: string; previous?: string };

const contentTypes = new Set(['image', 'gif', 'video', 'link', 'markdown']);
export const pointerKey = 'manifests/current.json';

export function isHash(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export function isCoverType(value: unknown): value is CoverType {
  return coverTypes.some((type) => type === value);
}

export function coverKey(hash: string) {
  return `media/covers/${hash}`;
}

export function coverUrl(hash: string) {
  return `/api/moodboard-cover/${hash}`;
}

export const missingCoverUrl = '/moodboard-cover-fallback.png';

export function generationKey(hash: string) {
  return `manifests/generations/${hash}.json`;
}

export async function sha256(value: string | ArrayBuffer) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function parsePointer(value: unknown): ManifestPointer {
  const raw = record(value);
  if (raw?.version !== 1 || !isHash(raw.generation)) throw new Error('Invalid Manifest pointer');
  if (raw.previous !== undefined && !isHash(raw.previous)) throw new Error('Invalid previous Manifest generation');
  return { version: 1, generation: raw.generation, previous: raw.previous };
}

function isItem(value: unknown): value is MoodboardItem {
  const item = record(value);
  const source = record(item?.sourceMetadata);
  if (!item || !source || !['arena', 'raindrop'].some((platform) => platform === source.sourcePlatform)) return false;
  return typeof item.id === 'string' && /^(arena|raindrop):[1-9]\d*$/.test(item.id) &&
    item.id.startsWith(`${source.sourcePlatform}:`) && typeof item.title === 'string' &&
    typeof item.description === 'string' && isDate(item.date) &&
    Array.isArray(item.tags) && item.tags.every((tag) => typeof tag === 'string') &&
    typeof item.contentType === 'string' && contentTypes.has(item.contentType) &&
    typeof item.mediaUrl === 'string' &&
    (typeof item.youtubeId === 'undefined' ||
      (typeof item.youtubeId === 'string' && /^[\w-]{11}$/.test(item.youtubeId))) &&
    typeof source.sourceDomain === 'string' &&
    typeof source.originalUrl === 'string' && source.originalUrl === publicLink(source.originalUrl);
}

export function parseStoredManifest(value: unknown): StoredManifest {
  const stored = record(value);
  if (stored?.version !== 1 || !isDate(stored.lastSync) || !Array.isArray(stored.items)) {
    throw new Error('Invalid stored Manifest');
  }
  const ids = new Set<string>();
  const items = stored.items.map((candidate: unknown): StoredItem => {
    const entry = record(candidate);
    const cover = record(entry?.cover);
    if (!entry || !isItem(entry.item) || !isDate(entry.sourceUpdated) || !cover ||
      entry.item.mediaUrl !== '' || ids.has(entry.item.id)) {
      throw new Error('Invalid stored Manifest Item');
    }
    const item = entry.item;
    ids.add(item.id);
    const sourceUpdated = entry.sourceUpdated;
    if (cover.state === 'missing') return { item, sourceUpdated, cover: { state: 'missing' } };
    if (cover.state === 'owned' && isHash(cover.hash) && isHash(cover.sourceHash) && isCoverType(cover.type)) {
      return { item, sourceUpdated, cover: { state: 'owned', hash: cover.hash, sourceHash: cover.sourceHash, type: cover.type } };
    }
    throw new Error('Invalid stored Cover reference');
  });
  return { version: 1, lastSync: stored.lastSync, items };
}

export function parsePublicManifest(value: unknown): MoodboardManifest {
  const raw = record(value);
  if (!raw || !isDate(raw.lastSync) || !Array.isArray(raw.items)) throw new Error('Invalid public Manifest');
  const ids = new Set<string>();
  const items = raw.items.map((item: unknown) => {
    if (!isItem(item) || ids.has(item.id) || (item.mediaUrl !== missingCoverUrl &&
      !/^\/api\/moodboard-cover\/[a-f0-9]{64}$/.test(item.mediaUrl))) {
      throw new Error('Invalid public Manifest Item');
    }
    ids.add(item.id);
    return item;
  });
  return { lastSync: raw.lastSync, items };
}

export function toPublicManifest(manifest: StoredManifest): MoodboardManifest {
  return {
    lastSync: manifest.lastSync,
    items: manifest.items.map(({ item, cover }) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      date: item.date,
      tags: item.tags,
      contentType: item.contentType,
      mediaUrl: cover.state === 'owned' ? coverUrl(cover.hash) : missingCoverUrl,
      ...(item.youtubeId ? { youtubeId: item.youtubeId } : {}),
      sourceMetadata: {
        originalUrl: item.sourceMetadata.originalUrl,
        sourceDomain: item.sourceMetadata.sourceDomain,
        sourcePlatform: item.sourceMetadata.sourcePlatform,
      },
    })),
  };
}

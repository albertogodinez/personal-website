import { useStore } from '@nanostores/react';
import { atom, onMount } from 'nanostores';
import { missingCoverUrl, parsePublicManifest } from '../../content-pipeline/manifest';
import type { MoodboardItem } from '../../types/moodboard';
import { getMoodboardItems } from './data-adapter';

const fallback = getMoodboardItems();
const items = atom(fallback);

onMount(items, () => {
  if (import.meta.env.PUBLIC_CONTENT_PIPELINE !== '1') return;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
  void (async () => {
    try {
      const response = await fetch('/api/moodboard-manifest', { signal });
      if (response.ok) {
        const manifest = parsePublicManifest(await response.json());
        if (!signal.aborted) items.set(manifest.items);
      } else if (!signal.aborted) {
        items.set(fallback);
      }
    } catch {
      if (!controller.signal.aborted) items.set(fallback);
    }
  })();
  return () => controller.abort();
});

export function useMoodboardItems() {
  return useStore(items);
}

export function itemCoverUrl(item: MoodboardItem) {
  if (item.mediaUrl === missingCoverUrl || item.mediaUrl.startsWith('/api/moodboard-cover/')) return item.mediaUrl;
  return `/api/proxy-image?url=${encodeURIComponent(item.mediaUrl)}`;
}

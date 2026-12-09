import type { MoodboardItem } from '../../types/moodboard';
import raindropData from '../../content/moodboard/raindrop-collection.json';
import { normalizeRaindrop } from '../../content-pipeline/raindrop';

export function getMoodboardItems(): MoodboardItem[] {
  return raindropData.flatMap((record) => {
    if (!record.cover || record.cover.includes('cdninstagram.com')) return [];
    const normalized = normalizeRaindrop(record);
    return normalized ? [{ ...normalized.item, mediaUrl: normalized.coverUrl }] : [];
  });
}

import { getMoodboardItems } from '../../../src/components/moodboard/data-adapter';
import type { MoodboardItem } from '../../../src/types/moodboard';

export const items = getMoodboardItems();
export const itemsById = new Map(items.map((item) => [item.id, item]));

export type Filter = 'all' | 'image';

export function imageProxyUrl(item: MoodboardItem) {
  return '/api/proxy-image?url=' + encodeURIComponent(item.mediaUrl);
}

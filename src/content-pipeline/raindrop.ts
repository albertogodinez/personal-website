import type { ContentType, MoodboardItem } from '../types/moodboard.ts';
import { isDate, publicLink, record, strings, text } from './source-values.ts';

export type Candidate = { item: MoodboardItem; coverUrl: string; sourceUpdated: string };

const youtubePatterns = [
  /[?&]v=([\w-]{11})(?![\w-])/,
  /youtu\.be\/([\w-]{11})(?![\w-])/,
  /\/(?:embed|shorts)\/([\w-]{11})(?![\w-])/,
];

export function extractYoutubeId(link: string): string | undefined {
  const hostname = link && new URL(link).hostname;
  if (!hostname || !/(^|\.)(youtube\.com|youtu\.be)$/.test(hostname)) return;
  for (const pattern of youtubePatterns) {
    const match = link.match(pattern);
    if (match) return match[1];
  }
}

function inferContentType(type: string, cover: string, link: string, youtubeId?: string): ContentType {
  if (youtubeId || type === 'video') return 'video';
  if (/\.gif(\?|$)/i.test(cover) || /\.gif(\?|$)/i.test(link)) return 'gif';
  if (type === 'link' || type === 'article') return 'link';
  return 'image';
}

export function normalizeRaindrop(value: unknown): Candidate | undefined {
  const data = record(value);
  if (!data || !Number.isSafeInteger(data._id) || Number(data._id) <= 0 || !isDate(data.created)) return;
  const originalUrl = publicLink(data.link);
  const cover = text(data.cover);
  const youtubeId = extractYoutubeId(originalUrl);
  return {
    coverUrl: youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : cover,
    sourceUpdated: isDate(data.lastUpdate) ? data.lastUpdate : data.created,
    item: {
      id: `raindrop:${data._id}`,
      title: text(data.title) || 'Untitled',
      description: text(data.excerpt),
      date: data.created,
      tags: strings(data.tags),
      contentType: inferContentType(text(data.type), cover, originalUrl, youtubeId),
      mediaUrl: '',
      ...(youtubeId ? { youtubeId } : {}),
      sourceMetadata: {
        originalUrl,
        sourceDomain: text(data.domain),
        sourcePlatform: 'raindrop',
      },
    },
  };
}

import type { ContentType } from '../types/moodboard.ts';
import { extractYoutubeId } from './raindrop.ts';
import type { Candidate } from './raindrop.ts';
import { isDate, publicLink, record, strings, text } from './source-values.ts';

const types: Record<string, ContentType> = {
  Text: 'markdown',
  Image: 'image',
  Embed: 'video',
  Link: 'link',
  Attachment: 'link',
};

function plain(value: unknown) {
  return text(record(value)?.markdown) || text(record(value)?.plain) || text(value);
}

export function normalizeArena(value: unknown): Candidate | undefined {
  const block = record(value);
  if (!block || !Number.isSafeInteger(block.id) || Number(block.id) <= 0 || !isDate(block.created_at)) return;
  const type = text(block.type);
  if (!Object.hasOwn(types, type)) return;
  const embed = record(block.embed);
  const source = record(block.source);
  const image = record(block.image);
  const originalUrl = publicLink(source?.url) || publicLink(embed?.url) || `https://www.are.na/block/${block.id}`;
  const youtubeId = extractYoutubeId(originalUrl);
  const coverUrl = text(image?.src) || text(embed?.thumbnail_url) ||
    (youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : '');
  const contentType = youtubeId ? 'video' : types[type] === 'image' && /\.gif(?:\?|$)/i.test(coverUrl) ? 'gif' : types[type];
  return {
    coverUrl,
    sourceUpdated: isDate(block.updated_at) ? block.updated_at : block.created_at,
    item: {
      id: `arena:${block.id}`,
      title: text(block.title) || 'Untitled',
      description: (type === 'Text' ? plain(block.content) : '') || plain(block.description),
      date: block.created_at,
      tags: strings(block.tags),
      contentType,
      mediaUrl: '',
      ...(youtubeId ? { youtubeId } : {}),
      sourceMetadata: {
        originalUrl,
        sourceDomain: new URL(originalUrl).hostname,
        sourcePlatform: 'arena',
      },
    },
  };
}

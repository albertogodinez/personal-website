import fallback from '../content/moodboard/raindrop-collection.json' with { type: 'json' };

export const historicalExclusions = new Set(fallback
  .filter(({ cover }) => cover.includes('cdninstagram.com'))
  .map(({ _id }) => `raindrop:${_id}`));

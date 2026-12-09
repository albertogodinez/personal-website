export function record(value: unknown): Record<string, unknown> | undefined {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
}

export function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    Number.isFinite(Date.parse(value));
}

export function publicLink(value: unknown): string {
  const link = text(value).trim();
  if (!link) return '';
  try {
    const url = new URL(link);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    const privateParameter = /^(?:(?:access|oauth|auth)_?token|token|sig|signature|policy|key-pair-id|x-(?:amz|goog)-.+|oe|oh)$/i;
    const fragment = new URLSearchParams(url.hash.slice(1));
    if ([...url.searchParams.keys(), ...fragment.keys()].some((key) => privateParameter.test(key))) {
      return '';
    }
    return link;
  } catch {
    return '';
  }
}

export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

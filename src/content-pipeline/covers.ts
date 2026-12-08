/* oxlint-disable eslint/no-await-in-loop -- Validate each redirect before issuing the next request. */
import { coverKey, isCoverType, sha256 } from './manifest.ts';
import type { Cover, CoverType } from './manifest.ts';
import { immutable } from './r2.ts';
import type { ContentBucket } from './r2.ts';
import { readBounded, SourceUnavailable } from './source-pages.ts';
import type { Fetcher } from './source-pages.ts';

const allowedHosts = new Set([
  'up.raindrop.io', 'rdl.ink', 'pbs.twimg.com', 'i.ytimg.com', 'jf.x.com', 'tim.blog', 'en.goodtimes.my',
  'images.are.na', 'd2w9rnfcy7mm78.cloudfront.net', 'arena-attachments.s3.amazonaws.com',
]);
const allowedDomains = ['cdninstagram.com', 'fbcdn.net'];
const redirects = new Set([301, 302, 303, 307, 308]);

function permitted(url: URL) {
  return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    (allowedHosts.has(url.hostname) ||
      allowedDomains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)));
}

function hasImageSignature(bytes: ArrayBuffer, type: CoverType) {
  const prefix = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 32));
  const ascii = new TextDecoder().decode(prefix);
  switch (type) {
    case 'image/jpeg': return prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff;
    case 'image/png': return ascii.slice(1, 8) === 'PNG\r\n\u001a\n' && prefix[0] === 0x89;
    case 'image/gif': return /^(GIF87a|GIF89a)/.test(ascii);
    case 'image/webp': return ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP';
    case 'image/avif': return ascii.slice(4, 8) === 'ftyp' && /avi[fs]/.test(ascii.slice(8));
  }
}

export type CoverInventory = { key: string; type: CoverType; bytes: number; alreadyStored: boolean };

export type ImageProbe = (bytes: ArrayBuffer) => Promise<boolean>;

export async function mirrorCover(
  bucket: ContentBucket,
  source: string,
  sourceHash: string,
  fetcher: Fetcher,
  probe: ImageProbe,
  dryRun: boolean,
): Promise<{ cover: Cover; writtenBytes: number; inventory: CoverInventory }> {
  let url = new URL(source);
  const signal = AbortSignal.timeout(4500);
  for (let hop = 0; hop <= 3; hop++) {
    if (!permitted(url)) throw new SourceUnavailable('cover-origin');
    const response = await fetcher(url, {
      redirect: 'manual',
      signal,
      headers: {
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif',
        'User-Agent': 'Personal Website Cover Sync',
      },
    });
    if (redirects.has(response.status)) {
      const redirect = response.headers.get('Location');
      await response.body?.cancel();
      if (!redirect || hop === 3) throw new SourceUnavailable('cover-redirect');
      url = new URL(redirect, url);
      continue;
    }

    const type = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
    if (!response.ok || !isCoverType(type)) {
      await response.body?.cancel();
      throw new SourceUnavailable(response.ok ? 'cover-type' : `cover-http-${response.status}`);
    }
    const bytes = await readBounded(response, 5_000_000);
    if (!hasImageSignature(bytes, type) || !await probe(bytes)) throw new SourceUnavailable('cover-invalid');
    const hash = await sha256(bytes);
    const key = coverKey(hash);
    const existing = await bucket.head(key);
    if (existing && existing.httpMetadata?.contentType !== type) throw new SourceUnavailable('cover-metadata');
    let writtenBytes = 0;
    if (!existing && !dryRun) {
      const stored = await bucket.put(key, bytes, {
        httpMetadata: { contentType: type, cacheControl: immutable },
        onlyIf: { etagDoesNotMatch: '*' },
      });
      if (stored) writtenBytes = bytes.byteLength;
    }
    return {
      cover: { state: 'owned', hash, sourceHash, type },
      writtenBytes,
      inventory: { key, type, bytes: bytes.byteLength, alreadyStored: Boolean(existing) },
    };
  }
  throw new SourceUnavailable('cover-redirect');
}

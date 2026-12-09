import { record } from './source-values.ts';

export type Fetcher = typeof fetch;
export type Source = 'arena' | 'raindrop';
export type ScanMode = 'incremental' | 'full';

export class SourceUnavailable extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}

export async function readBounded(response: Response, limit: number): Promise<ArrayBuffer> {
  if (!response.body || Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel();
    throw new SourceUnavailable('body-size');
  }
  let size = 0;
  const bounded = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > limit) throw new SourceUnavailable('body-size');
      controller.enqueue(chunk);
    },
  }));
  return new Response(bounded).arrayBuffer();
}

async function requestPage(fetcher: Fetcher, url: URL, token: string) {
  const response = await fetcher(url, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new SourceUnavailable(`http-${response.status}`);
  }
  return record(JSON.parse(new TextDecoder().decode(await readBounded(response, 4_000_000))));
}

export async function readSource(
  source: Source,
  collection: string | undefined,
  token: string | undefined,
  mode: ScanMode,
  fetcher: Fetcher,
) {
  if (!collection || !token) throw new SourceUnavailable('source-unconfigured');
  if (collection === '.' || collection === '..') throw new SourceUnavailable('invalid-collection');
  if (source === 'raindrop' && !/^[1-9]\d*$/.test(collection)) throw new SourceUnavailable('invalid-collection');
  const isRaindrop = source === 'raindrop';
  const pageSize = 50;
  const results: unknown[] = [];
  let page = isRaindrop ? 0 : 1;
  const limit = mode === 'full' ? 10 : 2;
  for (let count = 0; count < limit; count++) {
    const url = isRaindrop
      ? new URL(`https://api.raindrop.io/rest/v1/raindrops/${collection}`)
      : new URL(`https://api.are.na/v3/channels/${encodeURIComponent(collection)}/contents`);
    url.searchParams.set('page', String(page));
    url.searchParams.set(isRaindrop ? 'perpage' : 'per', String(pageSize));
    if (isRaindrop) url.searchParams.set('sort', '-created');
    // oxlint-disable-next-line eslint/no-await-in-loop -- The response supplies the next page and bounds source requests.
    const body = await requestPage(fetcher, url, token);
    const rows = isRaindrop ? body?.items : body?.data;
    if (!Array.isArray(rows) || rows.length > pageSize) throw new SourceUnavailable('invalid-source-page');
    results.push(...rows);
    if (isRaindrop) {
      if (rows.length < pageSize || (typeof body?.count === 'number' && results.length >= body.count)) {
        return { results, truncated: false };
      }
      page++;
    } else {
      const pagination = record(body?.meta);
      if (pagination?.next_page === null) return { results, truncated: false };
      if (pagination?.next_page !== page + 1) throw new SourceUnavailable('invalid-pagination');
      page = pagination.next_page;
    }
  }
  return { results, truncated: true };
}

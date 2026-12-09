/* oxlint-disable eslint/no-await-in-loop -- Sources run independently and Cover downloads are limited to three at a time. */
import { normalizeArena } from './arena.ts';
import { mirrorCover } from './covers.ts';
import type { CoverInventory, ImageProbe } from './covers.ts';
import { coverKey, sha256 } from './manifest.ts';
import { publish, readCurrent } from './publication.ts';
import type { ItemChange } from './publication.ts';
import { normalizeRaindrop } from './raindrop.ts';
import type { Candidate } from './raindrop.ts';
import type { ContentBucket } from './r2.ts';
import { SourceUnavailable } from './source-pages.ts';
import type { Fetcher, ScanMode, Source } from './source-pages.ts';

type LoadSource = () => Promise<{ results: unknown[]; truncated: boolean }>;
type RunOptions = {
  bucket: ContentBucket;
  sources: Partial<Record<Source, LoadSource>>;
  excludedRaindropIds: ReadonlySet<string>;
  probe: ImageProbe;
  fetcher?: Fetcher;
  dryRun: boolean;
  coverOffset: number;
  coverLimit: number;
  now?: string;
  mode: ScanMode;
};

type SourceReport = {
  received: number;
  excluded: number;
  invalid: number;
  truncated: boolean;
  missing: number;
  failed: number;
  alreadyOwned: number;
  deferred: number;
  copied: number;
  writtenBytes: number;
  coverFailures: Record<string, number>;
  inventory?: CoverInventory[];
  error?: string;
};

function failureReason(error: unknown, fallback: string) {
  return error instanceof SourceUnavailable ? error.reason : fallback;
}

export async function syncContent(options: RunOptions) {
  const { bucket, sources, dryRun, coverOffset, coverLimit, mode, excludedRaindropIds, probe } = options;
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? new Date().toISOString();
  const original = await readCurrent(bucket);
  const previous = new Map(original?.manifest.items.map((entry) => [entry.item.id, entry]));
  const changes: ItemChange[] = [];
  const reports: Partial<Record<Source, SourceReport>> = {};

  for (const [sourceName, load] of Object.entries(sources)) {
    const source = sourceName as Source;
    if (!load) continue;
    const report: SourceReport = {
      received: 0, excluded: 0, invalid: 0, truncated: false, missing: 0, failed: 0, alreadyOwned: 0,
      deferred: 0, copied: 0, writtenBytes: 0, coverFailures: {},
      ...(dryRun ? { inventory: [] } : {}),
    };
    reports[source] = report;

    try {
      const { results, truncated } = await load();
      report.received = results.length;
      report.truncated = truncated;
      const candidates = new Map<string, Candidate>();
      for (const result of results) {
        const candidate = source === 'arena' ? normalizeArena(result) : normalizeRaindrop(result);
        if (!candidate || candidates.has(candidate.item.id)) report.invalid++;
        else if (source === 'raindrop' && excludedRaindropIds.has(candidate.item.id)) report.excluded++;
        else candidates.set(candidate.item.id, candidate);
      }

      const entries = [...candidates.values()];
      const start = coverOffset % Math.max(1, entries.length);
      const ordered = [...entries.slice(start), ...entries.slice(0, start)];
      let mediaRequests = 0;
      let mediaAttempts = 0;
      const limitedFetch: Fetcher = (url, init) => {
        if (mediaRequests >= 12) throw new SourceUnavailable('cover-request-budget');
        mediaRequests++;
        return fetcher(url, init);
      };

      async function prepare(candidate: Candidate) {
        const { item, sourceUpdated, coverUrl } = candidate;
        const old = previous.get(item.id);
        const change: ItemChange = { item, sourceUpdated };
        if (old && Date.parse(old.sourceUpdated) > Date.parse(sourceUpdated)) return change;
        if (!coverUrl) {
          report.missing++;
          return change;
        }
        const sourceHash = await sha256(coverUrl);
        if (old?.cover.state === 'owned' && old.cover.sourceHash === sourceHash &&
          (await bucket.head(coverKey(old.cover.hash)))?.httpMetadata?.contentType === old.cover.type) {
          report.alreadyOwned++;
          return change;
        }
        if (mediaAttempts >= coverLimit) {
          report.deferred++;
          return change;
        }
        mediaAttempts++;
        try {
          const result = await mirrorCover(bucket, coverUrl, sourceHash, limitedFetch, probe, dryRun);
          change.cover = result.cover;
          report.writtenBytes += result.writtenBytes;
          report.copied++;
          report.inventory?.push(result.inventory);
        } catch (error) {
          report.failed++;
          const reason = failureReason(error, 'cover-unavailable');
          report.coverFailures[reason] = (report.coverFailures[reason] ?? 0) + 1;
        }
        return change;
      }

      const sourceChanges: ItemChange[] = [];
      for (let index = 0; index < ordered.length; index += 3) {
        sourceChanges.push(...await Promise.all(ordered.slice(index, index + 3).map(prepare)));
      }
      report.inventory = report.inventory?.toSorted((a, b) => a.key.localeCompare(b.key, 'en'));
      changes.push(...sourceChanges);
    } catch (error) {
      report.error = failureReason(error, 'source-unavailable');
    }
  }

  const applied = await publish(bucket, changes, now, dryRun);
  return {
    mode,
    dryRun,
    generation: applied.generation ?? null,
    lastSuccessfulPublication: applied.lastPublished ?? null,
    sources: Object.fromEntries(Object.entries(reports).map(([source, report]) => [
      source,
      { ...report, ...(applied.counts.get(source as Source) ?? { added: 0, updated: 0, skipped: 0 }) },
    ])),
  };
}

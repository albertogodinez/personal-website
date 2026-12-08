export type ObjectMetadata = {
  contentType?: string;
  cacheControl?: string;
};

export interface BucketObject {
  body: ReadableStream<Uint8Array>;
  etag: string;
  httpMetadata?: ObjectMetadata;
  json<T = unknown>(): Promise<T>;
}

export interface ContentBucket {
  get(key: string): Promise<BucketObject | null>;
  head(key: string): Promise<Pick<BucketObject, 'etag' | 'httpMetadata'> | null>;
  put(
    key: string,
    body: string | ArrayBuffer,
    options?: { httpMetadata?: ObjectMetadata; onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } },
  ): Promise<{ etag: string } | null>;
}

export const immutable = 'public, max-age=31536000, immutable';

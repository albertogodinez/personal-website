declare module 'cloudflare:workers' {
  export const env: {
    IMAGES: import('./owned-image').ImagesBinding;
    CONTENT_MEDIA?: import('../content-pipeline/r2').ContentBucket;
  };
}

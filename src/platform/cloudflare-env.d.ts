declare module 'cloudflare:workers' {
  export const env: {
    IMAGES: {
      info(body: ReadableStream<Uint8Array>): Promise<{ width: number } | { format: 'image/svg+xml' }>;
      input(body: ReadableStream<Uint8Array>): {
        transform(options: { width: number }): {
          output(options: { format: 'image/jpeg'; quality: number }): Promise<{ response(): Response }>;
        };
      };
    };
  };
}

import { Effect } from 'effect';
import sharp from 'sharp';
import { CoverUnavailable, imageProxyLayer, jpegQuality, maxWidth, type ReadCover } from './proxy.ts';

export const localLayer = (read: ReadCover) => imageProxyLayer(read, {
  info: (bytes) => Effect.tryPromise({
    try: async () => {
      const { width } = await sharp(bytes).metadata();
      return { width };
    },
    catch: () => new CoverUnavailable({ reason: 'invalid-cover' }),
  }),
  resize: (bytes) => Effect.tryPromise({
    try: async () => {
      const resized = await sharp(bytes).resize({ width: maxWidth }).jpeg({ quality: jpegQuality }).toBuffer();
      return new Response(new Uint8Array(resized), { headers: { 'Content-Type': 'image/jpeg' } });
    },
    catch: () => new CoverUnavailable({ reason: 'resize-failed' }),
  }),
});

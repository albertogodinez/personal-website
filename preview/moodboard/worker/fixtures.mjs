import sharp from 'sharp';

export const fixtureSizes = {
  large: { width: 768, height: 384 },
  small: { width: 96, height: 64 },
};

export async function fixturePng(name) {
  const size = Object.hasOwn(fixtureSizes, name) ? fixtureSizes[name] : undefined;
  if (!size) return undefined;

  const { width, height } = size;
  const pixels = Buffer.alloc(width * height * 3);
  for (let position = 0; position < pixels.length; position += 3) {
    const pixel = position / 3;
    pixels[position] = Math.floor(pixel / width) % 256;
    pixels[position + 1] = (pixel % width) % 256;
    pixels[position + 2] = 180;
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

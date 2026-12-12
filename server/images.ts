// server/images.ts — product photos: JPEG only, metadata stripped (EXIF/GPS, XMP, comments), size-limited.
// The browser already resizes and re-encodes; this is the server-side guarantee.
export const MAX_PHOTO_BYTES = 1_500_000;
export const MAX_PHOTO_SIDE = 2000;

export class ImageError extends Error {
  constructor(public code: 'PHOTO_NOT_JPEG' | 'PHOTO_TOO_BIG' | 'PHOTO_TOO_LARGE_DIMENSIONS' | 'PHOTO_CORRUPT', message: string) { super(message); }
}

/** Remove APP1..APP15 (EXIF, XMP, ICC, Photoshop) and COM segments; keep APP0 (JFIF) and image data. */
export function stripJpegMetadata(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new ImageError('PHOTO_NOT_JPEG', 'Only JPEG photos are accepted.');
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new ImageError('PHOTO_CORRUPT', 'The photo could not be read.');
    const marker = buf[i + 1];
    if (marker === 0xd9) { parts.push(buf.subarray(i, i + 2)); break; }
    if (marker === 0xda) { parts.push(buf.subarray(i)); break; } // start of scan: the rest is image data
    if (i + 4 > buf.length) throw new ImageError('PHOTO_CORRUPT', 'The photo could not be read.');
    const len = buf.readUInt16BE(i + 2);
    const end = i + 2 + len;
    if (end > buf.length) throw new ImageError('PHOTO_CORRUPT', 'The photo could not be read.');
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) parts.push(buf.subarray(i, end));
    i = end;
  }
  return Buffer.concat(parts);
}

/** Width and height from the first SOF segment. */
export function jpegSize(buf: Buffer): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    if (marker === 0xda) return null;
    i += 2 + len;
  }
  return null;
}

/** Validate and clean a product photo. Throws ImageError with a code. */
export function cleanProductPhoto(buf: Buffer): Buffer {
  const clean = stripJpegMetadata(buf);
  if (clean.length > MAX_PHOTO_BYTES) throw new ImageError('PHOTO_TOO_BIG', `The photo is over ${Math.round(MAX_PHOTO_BYTES / 1000)} KB.`);
  const size = jpegSize(clean);
  if (!size) throw new ImageError('PHOTO_CORRUPT', 'The photo could not be read.');
  if (size.width > MAX_PHOTO_SIDE || size.height > MAX_PHOTO_SIDE) throw new ImageError('PHOTO_TOO_LARGE_DIMENSIONS', `The photo is larger than ${MAX_PHOTO_SIDE}px.`);
  return clean;
}

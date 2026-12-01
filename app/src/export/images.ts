// A page's images, made ready for a PDF or Word file: decrypted, and kept
// as they are if PNG or JPEG (both take those as-is), else redrawn as PNG
// (WebP and GIF are what the picker and pastes leave, and neither takes
// them).
import {base64} from '@scure/base';

import type {Raster, RasterOptions} from '../editor/types';

export interface ExportImage {
  mime: 'image/png' | 'image/jpeg';
  data: Uint8Array;
  /** In pixels. */
  width: number;
  height: number;
}

export type Rasterize = (src: string, o: RasterOptions) => Promise<Raster>;

/** A PNG's or JPEG's size from its header, or null if it isn't one. */
export function imageSize(
  b: Uint8Array,
): {mime: ExportImage['mime']; width: number; height: number} | null {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return {mime: 'image/png', width: v.getUint32(16), height: v.getUint32(20)};
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1];
      const len = b[i + 2] * 256 + b[i + 3];
      // Start-of-frame markers, apart from DHT (c4), JPG (c8) and DAC (cc).
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        return {
          mime: 'image/jpeg',
          height: b[i + 5] * 256 + b[i + 6],
          width: b[i + 7] * 256 + b[i + 8],
        };
      }
      if (
        marker === 0xd8 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)
      )
        i += 2;
      else i += 2 + len;
    }
  }
  return null;
}

function fromDataUri(uri: string): Uint8Array | null {
  const m = /^data:[^;,]*;base64,([\s\S]*)$/.exec(uri);
  return m ? base64.decode(m[1]) : null;
}

/**
 * Loads every image, one at a time (they can be large). One that can't be
 * loaded maps to null, and the export says "[Image]" in its place.
 */
export async function loadImages(
  srcs: string[],
  resolve: (url: string) => Promise<string>,
  rasterize: Rasterize,
): Promise<Map<string, ExportImage | null>> {
  const out = new Map<string, ExportImage | null>();
  for (const src of srcs) {
    if (out.has(src)) continue;
    try {
      const uri = await resolve(src);
      const data = fromDataUri(uri);
      if (!data) throw new Error('not an image');
      const size = imageSize(data);
      if (size && size.width && size.height) {
        out.set(src, {...size, data});
      } else {
        const r = await rasterize(uri, {mime: 'image/png'});
        out.set(src, {
          mime: 'image/png',
          data: base64.decode(r.base64),
          width: r.width,
          height: r.height,
        });
      }
    } catch {
      out.set(src, null);
    }
  }
  return out;
}

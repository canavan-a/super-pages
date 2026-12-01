// Draws an image (a data: URI: an exported canvas's SVG, or a page's WebP or
// GIF) into a PNG or JPEG. It needs a DOM, so it runs where the editor does:
// straight in the browser, and in the WebView on Android, where the app has
// no way to decode or draw an image itself.

export interface RasterOptions {
  /** 'image/png' or 'image/jpeg'. */
  mime: string;
  /** The size to draw at; the image's own size when left out. */
  width?: number;
  height?: number;
  /** Filled in under the image (a JPEG has no transparency). */
  background?: string;
}

export interface Raster {
  /** The encoded image, standard base64 (no data: prefix). */
  base64: string;
  width: number;
  height: number;
}

/** Large enough for a canvas at 2x, small enough for a phone's memory. */
const MAX_SIDE = 4096;

export async function rasterize(
  src: string,
  o: RasterOptions,
): Promise<Raster> {
  if (!src.startsWith('data:image/'))
    throw new Error('Only images already here can be drawn.');
  const img = new Image();
  img.src = src;
  await img.decode();
  let width = Math.round(o.width ?? img.naturalWidth);
  let height = Math.round(o.height ?? img.naturalHeight);
  if (!width || !height) throw new Error("That image couldn't be read.");
  const k = Math.min(1, MAX_SIDE / Math.max(width, height));
  width = Math.max(1, Math.round(width * k));
  height = Math.max(1, Math.round(height * k));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("Couldn't draw the image.");
  if (o.background) {
    ctx.fillStyle = o.background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
  const mime = o.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const url = canvas.toDataURL(mime, 0.92);
  const comma = url.indexOf(',');
  if (!url.startsWith(`data:${mime}`) || comma < 0)
    throw new Error("Couldn't encode the image.");
  return {base64: url.slice(comma + 1), width, height};
}

// Exporting a page to a file: a page of text as PDF or Word, a canvas as an
// SVG, PNG or JPEG. Everything happens on this device, from the page as it
// is open now; nothing is sent anywhere, and the file is saved where the
// user picks (files.ts).
import {base64} from '@scure/base';

import type {DocKind} from '../crypto';
import {utf8} from '../crypto';
import {BOARD_H, BOARD_W, EXPORT_BACKGROUND} from '../editor/canvasModel';
import type {Snapshot} from '../editor/types';
import {saveFileAs, SavedFile} from '../files';
import {imagesIn, toBlocks} from './blocks';
import {toDocx} from './docx';
import {loadImages, Rasterize} from './images';
import {toPdf} from './pdf';

/**
 * What an export needs from the open editor. The canvas's SVG comes from it
 * because the drawing's shared state (Yjs) is only ever read where the
 * editor runs, never in the app itself.
 */
export interface ExportDeps {
  snapshot: () => Promise<Snapshot>;
  canvasSvg: () => Promise<string>;
  resolveImage: (url: string) => Promise<string>;
  rasterize: Rasterize;
}

export type ExportFormat = 'pdf' | 'docx' | 'svg' | 'png' | 'jpg';

export const FORMATS: Record<
  ExportFormat,
  {label: string; ext: string; mime: string}
> = {
  pdf: {label: 'PDF', ext: 'pdf', mime: 'application/pdf'},
  docx: {
    label: 'Word (.docx)',
    ext: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  svg: {label: 'SVG', ext: 'svg', mime: 'image/svg+xml'},
  png: {label: 'PNG', ext: 'png', mime: 'image/png'},
  jpg: {label: 'JPEG', ext: 'jpg', mime: 'image/jpeg'},
};

/** What a kind exports to (none yet for a deck). */
export const formatsFor = (kind: DocKind): ExportFormat[] =>
  kind === 'canvas'
    ? ['png', 'jpg', 'svg']
    : kind === 'deck'
    ? []
    : ['pdf', 'docx'];

/** Canvas images are drawn at twice the board's size, for sharp lines. */
const RASTER_SCALE = 2;

/** A name a file can have on any system, from the page's title. */
export function fileName(title: string, ext: string): string {
  const base =
    title
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.]+|[\s.]+$/g, '')
      .slice(0, 80) || 'Untitled';
  return `${base}.${ext}`;
}

/** The page's bytes in the given format. */
export async function exportBytes(
  format: ExportFormat,
  deps: ExportDeps,
): Promise<Uint8Array> {
  switch (format) {
    case 'pdf':
    case 'docx': {
      const snap = await deps.snapshot();
      const blocks = toBlocks(snap.title, snap.markdown);
      const images = await loadImages(
        imagesIn(blocks),
        deps.resolveImage,
        deps.rasterize,
      );
      const title = snap.title.trim() || 'Untitled';
      return format === 'pdf'
        ? toPdf(title, blocks, images)
        : toDocx(title, blocks, images);
    }
    case 'svg':
      return utf8(await deps.canvasSvg());
    case 'png':
    case 'jpg': {
      const svg = await deps.canvasSvg();
      const r = await deps.rasterize(
        `data:image/svg+xml;base64,${base64.encode(utf8(svg))}`,
        {
          mime: FORMATS[format].mime,
          width: BOARD_W * RASTER_SCALE,
          height: BOARD_H * RASTER_SCALE,
          background: EXPORT_BACKGROUND,
        },
      );
      return base64.decode(r.base64);
    }
  }
}

/** Asks where to save, then builds and writes the file. Null if cancelled. */
export function exportDoc(
  format: ExportFormat,
  title: string,
  deps: ExportDeps,
): Promise<SavedFile | null> {
  const f = FORMATS[format];
  return saveFileAs(fileName(title, f.ext), f.mime, () =>
    exportBytes(format, deps),
  );
}

import type {DocKind} from '../crypto';
import type {Theme} from '../theme';
import type {EditorColors, EditorUser, Peer, Snapshot} from './core';
import type {Raster, RasterOptions} from './rasterize';

export type {EditorUser, Peer, Raster, RasterOptions, Snapshot};

export interface DocEditorProps {
  /** A page of text (the default) or a canvas. */
  kind?: DocKind;
  /** The page as it was opened. Later changes come from the editor itself. */
  markdown: string;
  /** The shared state as it was opened (b64url), or null for a markdown-only page. */
  y: string | null;
  title: string;
  user: EditorUser;
  readOnly: boolean;
  autoFocus?: boolean;
  onChange: (markdown: string, local: boolean) => void;
  onTitle: (title: string) => void;
  onLocalChange: (update: string) => void;
  onAware: (aware: string) => void;
  onPickImage: () => void;
  resolveImage: (url: string) => Promise<string>;
  onOpenLink?: (href: string) => void;
}

export interface DocEditorRef {
  insertImage(url: string, alt?: string): void;
  applyChanges(updates: string[]): void;
  setPeers(peers: Peer[]): void;
  setTitle(title: string): void;
  snapshot(): Promise<Snapshot>;
  /** Draws a data: URI image into a PNG or JPEG (see rasterize.ts). */
  rasterize(src: string, o: RasterOptions): Promise<Raster>;
  /** A canvas as an SVG document (see canvasSvg.ts). */
  canvasSvg(): Promise<string>;
}

export function colorsFor(t: Theme): EditorColors {
  return {
    bg: t.bg,
    surface: t.surface,
    surfaceAlt: t.surfaceAlt,
    border: t.border,
    text: t.text,
    textMuted: t.textMuted,
    primary: t.primary,
    primaryText: t.primaryText,
    codeBg: t.codeBg,
    inlineCodeBg: t.inlineCodeBg,
  };
}

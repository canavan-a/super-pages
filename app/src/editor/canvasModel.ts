// What a canvas's shared state means, without the editor around it: shared
// by the board (canvas.ts) and the export (src/export/canvasSvg.ts), which
// runs in the app itself and mustn't pull in the editor.

/** The board, in board units: drawn at the same place on every screen. */
export const BOARD_W = 1000;
export const BOARD_H = 1400;
/** The theme's text color: dark on a light theme, light on a dark one. */
export const INK = 'ink';
/** The eraser is this much wider than the pen at the same size. */
export const ERASER_SCALE = 3;

export const HEX = /^#[0-9a-fA-F]{6}$/;

/** A stroke's drawn width from its stored one (bounded, and wider to erase). */
export function strokeWidth(w: unknown, erase: boolean): number {
  const n =
    typeof w === 'number' && isFinite(w) ? Math.min(Math.max(w, 1), 100) : 6;
  return erase ? n * ERASER_SCALE : n;
}

/** An exported canvas's page and ink (the ink follows the theme on screen). */
export const EXPORT_BACKGROUND = '#ffffff';
export const EXPORT_INK = '#1a1a1a';

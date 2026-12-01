// A canvas as an SVG, read from its shared state the way the board draws it
// (canvas.ts): each stroke a smoothed curve, or a dot when it's a single
// point, in order. An eraser stroke hides what was drawn before it, so it
// becomes a mask over everything under it. The ink color, which follows the
// theme on screen, is near-black here, on a white page.
import * as Y from 'yjs';

import {unb64} from '../crypto/encoding';
import {
  BOARD_H,
  BOARD_W,
  EXPORT_BACKGROUND,
  EXPORT_INK,
  HEX,
  INK,
  strokeWidth,
} from './canvasModel';

const n = (v: number) => (Math.round(v * 10) / 10).toString();

function shape(p: number[], w: number, color: string): string {
  if (p.length < 4)
    return `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${n(
      w / 2,
    )}" fill="${color}"/>`;
  let d = `M${n(p[0])} ${n(p[1])}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    d += `Q${n(p[i])} ${n(p[i + 1])} ${n((p[i] + p[i + 2]) / 2)} ${n(
      (p[i + 1] + p[i + 3]) / 2,
    )}`;
  }
  d += `L${n(p[p.length - 2])} ${n(p[p.length - 1])}`;
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(
    w,
  )}"/>`;
}

/** The canvas's shared state (b64url) as a standalone SVG document. */
export function canvasSvg(y: string): string {
  const ydoc = new Y.Doc();
  if (y) Y.applyUpdate(ydoc, unb64(y));
  const strokes = ydoc.getArray<Y.Map<unknown>>('strokes');

  let body = '';
  let defs = '';
  let masks = 0;
  // Erasers in a row share one mask.
  let erasing = '';
  const closeMask = () => {
    if (!erasing) return;
    if (body) {
      const id = `e${masks++}`;
      defs += `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${BOARD_W}" height="${BOARD_H}"><rect width="${BOARD_W}" height="${BOARD_H}" fill="#fff"/>${erasing}</mask>`;
      body = `<g mask="url(#${id})">${body}</g>`;
    }
    erasing = '';
  };

  strokes.forEach(m => {
    if (!(m instanceof Y.Map)) return;
    const ys = m.get('p');
    const p = (ys instanceof Y.Array ? ys.toArray() : []).filter(
      (v): v is number => typeof v === 'number' && isFinite(v),
    );
    if (p.length < 2) return;
    const erase = m.get('e') === true;
    const w = strokeWidth(m.get('w'), erase);
    if (erase) {
      erasing += shape(p, w, '#000');
      return;
    }
    closeMask();
    const c = m.get('c');
    const color =
      c !== INK && typeof c === 'string' && HEX.test(c) ? c : EXPORT_INK;
    body += shape(p, w, color);
  });
  closeMask();
  ydoc.destroy();

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${BOARD_W}" height="${BOARD_H}" viewBox="0 0 ${BOARD_W} ${BOARD_H}">
<defs>${defs}</defs>
<rect width="${BOARD_W}" height="${BOARD_H}" fill="${EXPORT_BACKGROUND}"/>
<g stroke-linecap="round" stroke-linejoin="round">${body}</g>
</svg>
`;
}

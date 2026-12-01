// A deck's shared state (see docs/decks.md): reading it safely, whatever
// another app wrote, and the changes the editor makes. No DOM here, so it's
// tested on its own.
import * as Y from 'yjs';

import {
  Align,
  BoxSpec,
  DEFAULT_THEME,
  DeckTheme,
  Role,
  themeById,
} from './themes';

export const SLIDE_W = 1600;
export const SLIDE_H = 900;
/** The smallest a box can be made, in slide units. */
export const MIN_BOX = 40;
/** Between slides in the outline (crypto/doc.ts's DECK_BREAK). */
export const OUTLINE_BREAK = '\n\n---\n\n';

export type Slide = Y.Map<unknown>;
export type Item = Y.Map<unknown>;

interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextItem extends Box {
  type: 'text';
  role: Role;
  align: Align;
  content: Y.XmlFragment;
}

export interface ImageItem extends Box {
  type: 'image';
  src: string;
  alt: string;
}

export type ItemView = TextItem | ImageItem;

export const slidesOf = (d: Y.Doc): Y.Array<Slide> =>
  d.getArray<Slide>('slides');

export function newItemId(): string {
  const a = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 12; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

const num = (v: unknown, d: number) =>
  typeof v === 'number' && isFinite(v) ? v : d;

/** A slide's items, as stored (anything that isn't a map left out). */
export function itemsOf(slide: Slide): Y.Array<Item> | null {
  const items = slide.get('items');
  return items instanceof Y.Array ? (items as Y.Array<Item>) : null;
}

export const slideId = (slide: Slide): string => String(slide.get('id') ?? '');
export const slideTheme = (slide: Slide): DeckTheme =>
  themeById(slide.get('theme'));

/** An item as the editor draws it: kept on the slide and to a sane size. */
export function readItem(m: unknown): ItemView | null {
  if (!(m instanceof Y.Map)) return null;
  const w = Math.min(Math.max(num(m.get('w'), 400), MIN_BOX), SLIDE_W * 2);
  const h = Math.min(Math.max(num(m.get('h'), 200), MIN_BOX), SLIDE_H * 2);
  const box = {
    id: String(m.get('id') ?? ''),
    x: Math.min(Math.max(num(m.get('x'), 0), -w + MIN_BOX), SLIDE_W - MIN_BOX),
    y: Math.min(Math.max(num(m.get('y'), 0), -h + MIN_BOX), SLIDE_H - MIN_BOX),
    w,
    h,
  };
  if (m.get('type') === 'text') {
    const content = m.get('content');
    if (!(content instanceof Y.XmlFragment)) return null;
    const role = m.get('role') === 'title' ? 'title' : 'body';
    const a = m.get('align');
    const align: Align = a === 'center' || a === 'right' ? a : 'left';
    return {...box, type: 'text', role, align, content};
  }
  if (m.get('type') === 'image') {
    const src = m.get('src');
    if (typeof src !== 'string') return null;
    return {...box, type: 'image', src, alt: String(m.get('alt') ?? '')};
  }
  return null;
}

export function readItems(slide: Slide): ItemView[] {
  const out: ItemView[] = [];
  itemsOf(slide)?.forEach(m => {
    const v = readItem(m);
    if (v) out.push(v);
  });
  return out;
}

// ---- making things ----

export function makeTextItem(
  spec: BoxSpec,
  role: Role,
  id = newItemId(),
): Item {
  const m = new Y.Map<unknown>();
  m.set('id', id);
  m.set('type', 'text');
  m.set('x', spec.x);
  m.set('y', spec.y);
  m.set('w', spec.w);
  m.set('h', spec.h);
  m.set('role', role);
  m.set('align', spec.align);
  m.set('content', new Y.XmlFragment());
  return m;
}

export function makeImageItem(
  src: string,
  alt: string,
  box: {x: number; y: number; w: number; h: number},
  id = newItemId(),
): Item {
  const m = new Y.Map<unknown>();
  m.set('id', id);
  m.set('type', 'image');
  m.set('src', src);
  m.set('alt', alt);
  m.set('x', box.x);
  m.set('y', box.y);
  m.set('w', box.w);
  m.set('h', box.h);
  return m;
}

/** A slide in a theme, with that theme's empty title and body boxes. */
export function makeSlide(
  theme: DeckTheme,
  layout: 'cover' | 'content',
  ids: {slide?: string; title?: string; body?: string} = {},
): Slide {
  const s = new Y.Map<unknown>();
  s.set('id', ids.slide ?? newItemId());
  s.set('theme', theme.id);
  const items = new Y.Array<Item>();
  const l = theme[layout];
  items.push([
    makeTextItem(l.title, 'title', ids.title),
    makeTextItem(l.body, 'body', ids.body),
  ]);
  s.set('items', items);
  return s;
}

/**
 * A new deck's first state: one cover slide in the default theme. Built the
 * same in every tab (fixed ids, fixed client id), so two tabs opening a new
 * deck at once make the same slide and it merges into one.
 */
export function seedDeck(): Uint8Array {
  const d = new Y.Doc();
  d.clientID = 1;
  slidesOf(d).push([
    makeSlide(DEFAULT_THEME, 'cover', {
      slide: 'first',
      title: 'first-title',
      body: 'first-body',
    }),
  ]);
  const out = Y.encodeStateAsUpdate(d);
  d.destroy();
  return out;
}

// ---- copying (Yjs types can't be moved, only remade) ----

/**
 * A deep copy, for putting in the document anew. With fresh ids, every map's
 * id is a new one (a duplicated slide's and its boxes'); otherwise ids are
 * kept (a slide moved). A copy can't be read until it's in the document, so
 * the ids change while copying.
 */
function cloneValue(v: unknown, freshIds: boolean): unknown {
  if (v instanceof Y.XmlFragment) {
    const f = new Y.XmlFragment();
    f.insert(
      0,
      v.toArray().map(n => n.clone() as Y.XmlElement | Y.XmlText),
    );
    return f;
  }
  if (v instanceof Y.Array) {
    const a = new Y.Array<unknown>();
    a.push(v.toArray().map(x => cloneValue(x, freshIds)));
    return a;
  }
  if (v instanceof Y.Map) {
    const m = new Y.Map<unknown>();
    v.forEach((val, key) =>
      m.set(
        key,
        freshIds && key === 'id' ? newItemId() : cloneValue(val, freshIds),
      ),
    );
    return m;
  }
  return v;
}

/** A copy of a slide and everything on it: under new ids unless it's a move. */
export function cloneSlide(slide: Slide, fresh = true): Slide {
  return cloneValue(slide, fresh) as Slide;
}

// ---- changes ----

export function indexOfSlide(d: Y.Doc, id: string): number {
  return slidesOf(d)
    .toArray()
    .findIndex(s => s instanceof Y.Map && slideId(s) === id);
}

/** Adds a slide after the given one, in its theme. Returns the new id. */
export function addSlideAfter(d: Y.Doc, index: number): string {
  const slides = slidesOf(d);
  const prev = slides.get(index);
  const theme = prev instanceof Y.Map ? slideTheme(prev) : DEFAULT_THEME;
  const s = makeSlide(theme, slides.length ? 'content' : 'cover');
  d.transact(() => slides.insert(Math.min(index + 1, slides.length), [s]));
  return slideId(s);
}

export function duplicateSlide(d: Y.Doc, index: number): string | null {
  const slides = slidesOf(d);
  const s = slides.get(index);
  if (!(s instanceof Y.Map)) return null;
  const c = cloneSlide(s);
  d.transact(() => slides.insert(index + 1, [c]));
  return slideId(c);
}

/** Moves a slide to sit at index `to` (counted after it's taken out). */
export function moveSlide(d: Y.Doc, from: number, to: number): void {
  const slides = slidesOf(d);
  const s = slides.get(from);
  if (!(s instanceof Y.Map) || from === to) return;
  const target = Math.max(0, Math.min(to, slides.length - 1));
  d.transact(() => {
    const c = cloneSlide(s, false);
    slides.delete(from, 1);
    slides.insert(target, [c]);
  });
}

/** Deletes a slide; the last one stays (a deck always has a slide). */
export function deleteSlide(d: Y.Doc, index: number): boolean {
  const slides = slidesOf(d);
  if (slides.length <= 1 || index < 0 || index >= slides.length) return false;
  d.transact(() => slides.delete(index, 1));
  return true;
}

export function setSlideTheme(d: Y.Doc, slides: Slide[], theme: DeckTheme) {
  d.transact(() => {
    for (const s of slides) s.set('theme', theme.id);
  });
}

export function findItem(
  slide: Slide,
  id: string,
): {m: Item; i: number} | null {
  const items = itemsOf(slide);
  if (!items) return null;
  const arr = items.toArray();
  const i = arr.findIndex(m => m instanceof Y.Map && m.get('id') === id);
  return i < 0 ? null : {m: arr[i], i};
}

export function deleteItem(d: Y.Doc, slide: Slide, id: string): void {
  const f = findItem(slide, id);
  if (f) d.transact(() => itemsOf(slide)!.delete(f.i, 1));
}

/** Brings an item to the front (drawn last) or sends it to the back. */
export function restackItem(
  d: Y.Doc,
  slide: Slide,
  id: string,
  front: boolean,
): void {
  const items = itemsOf(slide);
  const f = findItem(slide, id);
  if (!items || !f) return;
  const to = front ? items.length - 1 : 0;
  if (f.i === to) return;
  d.transact(() => {
    const c = cloneValue(f.m, false) as Item;
    items.delete(f.i, 1);
    items.insert(to, [c]);
  });
}

// ---- reading the text ----

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

type Node = Y.XmlElement | Y.XmlText | Y.XmlHook;

function textHtml(t: Y.XmlText): string {
  let out = '';
  for (const op of t.toDelta() as {
    insert?: unknown;
    attributes?: Record<string, unknown>;
  }[]) {
    if (typeof op.insert !== 'string') continue;
    let s = esc(op.insert);
    if (op.attributes?.italic) s = `<em>${s}</em>`;
    if (op.attributes?.bold) s = `<strong>${s}</strong>`;
    out += s;
  }
  return out;
}

const TAGS: Record<string, string> = {
  paragraph: 'p',
  bulletList: 'ul',
  orderedList: 'ol',
  listItem: 'li',
};

function nodeHtml(n: Node): string {
  if (n instanceof Y.XmlText) return textHtml(n);
  if (!(n instanceof Y.XmlElement)) return '';
  if (n.nodeName === 'hardBreak') return '<br>';
  const inner = n
    .toArray()
    .map(c => nodeHtml(c as Node))
    .join('');
  const tag = TAGS[n.nodeName];
  if (!tag) return inner;
  // An empty paragraph keeps its line.
  if (tag === 'p' && !inner) return '<p><br></p>';
  return `<${tag}>${inner}</${tag}>`;
}

/** A text box's content as HTML, for drawing it without an editor. */
export function fragmentHtml(f: Y.XmlFragment): string {
  return f
    .toArray()
    .map(n => nodeHtml(n as Node))
    .join('');
}

function nodeText(n: Node, out: string[]): void {
  if (n instanceof Y.XmlText) {
    for (const op of n.toDelta() as {insert?: unknown}[])
      if (typeof op.insert === 'string') out[out.length - 1] += op.insert;
    return;
  }
  if (!(n instanceof Y.XmlElement)) return;
  if (n.nodeName === 'hardBreak') {
    out.push('');
    return;
  }
  const block = n.nodeName === 'paragraph';
  if (block && out[out.length - 1] !== '') out.push('');
  n.toArray().forEach(c => nodeText(c as Node, out));
}

/** A text box's plain text, a line per paragraph. */
export function fragmentText(f: Y.XmlFragment): string {
  const out: string[] = [''];
  f.toArray().forEach(n => nodeText(n as Node, out));
  return out
    .map(l => l.trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * The deck's text, for its outline (stored beside the state for anything
 * that reads without the editor, and the source of the grid's snippet): each
 * slide's boxes top to bottom, slides apart by OUTLINE_BREAK.
 */
export function outline(d: Y.Doc): string {
  return slidesOf(d)
    .toArray()
    .filter((s): s is Slide => s instanceof Y.Map)
    .map(s =>
      readItems(s)
        .filter((i): i is TextItem => i.type === 'text')
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map(i => fragmentText(i.content))
        .filter(Boolean)
        .join('\n'),
    )
    .join(OUTLINE_BREAK);
}

// ---- snapping ----

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A centre line something snapped to: x = at (a vertical line), or y = at. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
}

/**
 * Where a box being moved lands once its centre snaps: to the slide's
 * centre lines, and to the other boxes' centre lines, each axis on its own,
 * when within `tol` (slide units) of one. The guides are the lines it
 * snapped to, for drawing.
 */
export function snapCenter(
  box: Rect,
  others: Rect[],
  tol: number,
): {x: number; y: number; guides: Guide[]} {
  const guides: Guide[] = [];
  const nearest = (c: number, targets: number[]) => {
    let best: number | null = null;
    for (const t of targets)
      if (
        Math.abs(t - c) <= tol &&
        (best === null || Math.abs(t - c) < Math.abs(best - c))
      )
        best = t;
    return best;
  };
  const tx = nearest(box.x + box.w / 2, [
    SLIDE_W / 2,
    ...others.map(o => o.x + o.w / 2),
  ]);
  const ty = nearest(box.y + box.h / 2, [
    SLIDE_H / 2,
    ...others.map(o => o.y + o.h / 2),
  ]);
  let {x, y} = box;
  if (tx !== null) {
    x = Math.round(tx - box.w / 2);
    guides.push({axis: 'x', at: tx});
  }
  if (ty !== null) {
    y = Math.round(ty - box.h / 2);
    guides.push({axis: 'y', at: ty});
  }
  return {x, y, guides};
}

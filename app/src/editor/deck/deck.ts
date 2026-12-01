// A deck: slides of text boxes and images, each slide in a theme (see
// docs/decks.md). In plain DOM like the page editor and the canvas, and
// mounted the same ways (straight into the page in the browser, inside the
// WebView on Android).
//
// The deck is one shared Yjs document (model.ts). The stage shows the slide
// being edited at its own size (1600 x 900), scaled to fit; its boxes are
// drawn (render.ts) except the one being typed in, which gets a small TipTap
// editor of its own (textbox.ts). The rail of previews, the theme menu and
// presenting all draw slides the same way. Where everyone is (which slide,
// which box) travels as their awareness state, like cursors in a page.
import type {Editor} from '@tiptap/core';
import {Awareness, encodeAwarenessUpdate} from 'y-protocols/awareness';
import * as Y from 'yjs';

import {
  applyPeers,
  BASE_CSS,
  css,
  EditorColors,
  EditorHandle,
  EditorOptions,
  fromB64,
  toB64,
} from '../core';
import {addDeckFonts} from './fonts';
import {
  addSlideAfter,
  deleteItem,
  deleteSlide,
  duplicateSlide,
  findItem,
  Guide,
  indexOfSlide,
  makeImageItem,
  makeTextItem,
  MIN_BOX,
  moveSlide,
  outline,
  readItem,
  readItems,
  Rect,
  restackItem,
  seedDeck,
  setSlideTheme,
  Slide,
  SLIDE_H,
  SLIDE_W,
  slideId,
  slidesOf,
  slideTheme,
  snapCenter,
} from './model';
import {
  fillItem,
  ImageCache,
  itemElement,
  placeBox,
  renderScaled,
  SLIDE_CSS,
  textStyle,
} from './render';
import {mountTextBox} from './textbox';
import {THEMES} from './themes';

const REMOTE = 'remote';
const LOAD = 'load';

/** How far a press can move and still be a tap, in screen pixels. */
const TAP_SLOP = 4;
/** How close a box's centre comes to a centre line to snap to it, in screen pixels. */
const SNAP_PX = 8;
/** Arrow keys move a selected box this far (Shift: 1). */
const NUDGE = 10;

const icon = (paths: string) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle">${paths}</svg>`;
const ICONS = {
  plus: icon('<path d="M5 12h14"/><path d="M12 5v14"/>'),
  text: icon('<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>'),
  image: icon(
    '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  ),
  theme: icon(
    '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  ),
  play: icon('<polygon points="6 3 20 12 6 21 6 3"/>'),
  list: icon(
    '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  ),
  numbered: icon(
    '<path d="M10 12h11"/><path d="M10 18h11"/><path d="M10 6h11"/><path d="M4 10h2"/><path d="M4 6h1v4"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>',
  ),
  left: icon('<path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/>'),
  center: icon('<path d="M17 12H7"/><path d="M19 18H5"/><path d="M21 6H3"/>'),
  right: icon('<path d="M21 12H9"/><path d="M21 18H7"/><path d="M21 6H3"/>'),
  front: icon(
    '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>',
  ),
  back: icon(
    '<rect x="3" y="3" width="13" height="13" rx="2"/><path d="M20 8v11a1 1 0 0 1-1 1H8"/>',
  ),
  trash: icon(
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  ),
  more: icon(
    '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  ),
  close: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

const DECK_CSS = `
.sp-deck { position:relative; }
.sp-deck .sp-toolbar { flex-wrap:wrap; row-gap:2px; align-items:center; }
.sp-deck .sp-toolbar button.dk-label { display:inline-flex; align-items:center; gap:6px; font-size:14px; font-weight:600; }
.sp-deck .sp-toolbar button:disabled { opacity:0.35; pointer-events:none; }
.sp-deck .dk-group { display:flex; gap:2px; align-items:center; }
.sp-deck .dk-grow { flex:1; }
.dk-body { flex:1; display:flex; min-height:0; }
.dk-rail { width:176px; flex:none; overflow-y:auto; overflow-x:hidden; box-sizing:border-box; padding:12px 10px 40px 4px;
  border-right:1px solid var(--border); background:var(--surface); display:flex; flex-direction:column; gap:12px; }
.dk-thumb { position:relative; display:flex; gap:6px; align-items:flex-start; cursor:pointer; flex:none; }
.dk-num { width:18px; flex:none; text-align:right; font-size:11px; line-height:1; padding-top:3px; color:var(--muted); }
.dk-thumb .dk-frame { border-radius:4px; box-shadow:0 0 0 1px var(--border); }
.dk-thumb.current .dk-frame { box-shadow:0 0 0 2.5px var(--primary); }
.dk-thumb.drop::before { content:''; position:absolute; left:24px; right:0; top:-7px; height:3px; border-radius:2px; background:var(--primary); }
.dk-thumb .dk-more { position:absolute; right:4px; top:4px; width:26px; height:22px; padding:0; border:0; border-radius:6px;
  background:rgba(0,0,0,0.55); color:#fff; cursor:pointer; display:none; }
.dk-thumb.current .dk-more { display:block; }
.readonly .dk-thumb .dk-more { display:none; }
.dk-dots { position:absolute; left:28px; bottom:5px; display:flex; gap:3px; }
.dk-dot { width:9px; height:9px; border-radius:5px; box-shadow:0 0 0 1.5px #fff; }
.dk-main { flex:1; min-width:0; min-height:0; position:relative; display:flex; align-items:center; justify-content:center;
  padding:24px; box-sizing:border-box; overflow:hidden; background:var(--bg); }
.dk-stage-frame { position:relative; flex:none; box-shadow:0 1px 4px rgba(0,0,0,0.25), 0 0 0 1px var(--border); }
.dk-stage-frame > .dk-slide { cursor:default; }
.editable .dk-stage-frame { touch-action:none; }
.editable .dk-stage-frame .dk-item { cursor:move; }
.editable .dk-stage-frame .dk-item.dk-editing { cursor:text; }
.dk-overlay { position:absolute; left:0; top:0; width:${SLIDE_W}px; height:${SLIDE_H}px; transform-origin:0 0; pointer-events:none; }
.dk-sel-box { position:absolute; box-sizing:border-box; border-style:solid; border-color:var(--primary); }
.dk-handle { position:absolute; box-sizing:border-box; border-radius:50%; background:#fff; border-style:solid;
  border-color:var(--primary); pointer-events:auto; touch-action:none; }
.dk-handle[data-c="nw"], .dk-handle[data-c="se"] { cursor:nwse-resize; }
.dk-handle[data-c="ne"], .dk-handle[data-c="sw"] { cursor:nesw-resize; }
.dk-guide { position:absolute; background:#ff2d87; }
.dk-peer-box { position:absolute; box-sizing:border-box; border-style:dashed; }
.dk-peer-label { position:absolute; left:0; bottom:100%; color:#fff; white-space:nowrap; border-radius:5px;
  font:600 12px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; transform-origin:0 100%; padding:1px 6px; }
/* The page editor's .ProseMirror rules (core.ts) don't apply here: a box being typed in looks just as it's drawn. */
.sp-deck .dk-editing .ProseMirror { max-width:none; margin:0; padding:0; outline:none; white-space:pre-wrap; word-wrap:break-word;
  overflow-wrap:break-word; min-height:100%; box-sizing:border-box; }
.sp-deck .dk-editing .ProseMirror > * + * { margin-top:0; }
.sp-deck .dk-editing .ProseMirror ul, .sp-deck .dk-editing .ProseMirror ol { margin:0; padding-left:1.25em; }
.dk-editing .ProseMirror p.is-editor-empty:first-child::before { content:attr(data-placeholder); float:left; height:0;
  pointer-events:none; opacity:0.35; }
.dk-menu { position:absolute; z-index:20; min-width:160px; padding:6px 0; border-radius:10px; background:var(--surface);
  border:1px solid var(--border); box-shadow:0 6px 24px rgba(0,0,0,0.25); }
.dk-menu button { display:block; width:100%; text-align:left; padding:9px 14px; border:0; background:none; color:var(--text);
  font:inherit; font-size:14px; cursor:pointer; }
.dk-menu button:hover { background:var(--surface-alt); }
.dk-menu button:disabled { opacity:0.4; pointer-events:none; }
.dk-menu button.danger { color:#e5484d; }
.dk-backdrop { position:absolute; inset:0; z-index:30; background:rgba(0,0,0,0.4); display:flex; align-items:center;
  justify-content:center; padding:16px; box-sizing:border-box; }
.dk-themes { width:100%; max-width:780px; max-height:100%; overflow-y:auto; box-sizing:border-box; padding:16px 18px 20px;
  border-radius:14px; background:var(--surface); color:var(--text); box-shadow:0 10px 40px rgba(0,0,0,0.35); }
.dk-themes-head { display:flex; align-items:center; gap:12px; margin-bottom:14px; }
.dk-themes-head h2 { margin:0; flex:1; font-size:18px; }
.dk-themes-head label { display:flex; align-items:center; gap:6px; font-size:14px; color:var(--muted); cursor:pointer; }
.dk-themes-head button { width:32px; height:32px; border:0; border-radius:8px; background:none; color:var(--text); cursor:pointer; }
.dk-theme-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(208px, 1fr)); gap:14px; }
.dk-theme-card { display:flex; flex-direction:column; align-items:center; gap:8px; padding:6px; border:2px solid transparent;
  border-radius:10px; background:none; color:var(--text); font:inherit; font-size:14px; font-weight:600; cursor:pointer; }
.dk-theme-card:hover { background:var(--surface-alt); }
.dk-theme-card.on { border-color:var(--primary); }
.dk-theme-card .dk-frame { border-radius:6px; box-shadow:0 0 0 1px var(--border); }
.dk-present { position:fixed; inset:0; z-index:2147483000; background:#000; display:flex; align-items:center;
  justify-content:center; outline:none; touch-action:none; user-select:none; -webkit-user-select:none; cursor:pointer; }
.dk-present-bar { position:absolute; right:14px; top:12px; display:flex; align-items:center; gap:10px; color:#fff;
  font:600 13px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; opacity:0.75; }
.dk-present-bar button { width:36px; height:36px; border:0; border-radius:18px; background:rgba(255,255,255,0.15);
  color:#fff; cursor:pointer; }
@media (max-width:700px) {
  .dk-body { flex-direction:column; }
  .dk-main { padding:10px; }
  .dk-rail { order:1; width:auto; height:92px; flex-direction:row; overflow-x:auto; overflow-y:hidden; gap:10px;
    padding:10px; border-right:0; border-top:1px solid var(--border); }
  .dk-num { display:none; }
  .dk-dots { left:4px; }
  .dk-thumb.drop::before { display:none; }
}
`;

type Corner = 'nw' | 'ne' | 'sw' | 'se';

interface Gesture {
  pointer: number;
  id: string;
  mode: 'move' | Corner;
  sx: number;
  sy: number;
  orig: {x: number; y: number; w: number; h: number};
  moved: boolean;
  /** It was already selected when pressed (a tap on it then types in it). */
  was: boolean;
  pending: {x: number; y: number; w: number; h: number} | null;
  frame: number;
  /** The slide's other boxes, for snapping to. */
  others: Rect[];
  /** The centre lines the box is snapped to now. */
  guides: Guide[];
}

interface PeerState {
  user?: {name?: string; color?: string};
  deck?: {slide?: string; item?: string | null};
}

const narrow = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(max-width:700px)').matches;

export function mountDeck(o: EditorOptions): EditorHandle {
  addDeckFonts();
  o.el.innerHTML = '';
  let colors: EditorColors = o.colors;
  let readOnly = o.readOnly;

  // ---- the shared deck ----

  const ydoc = new Y.Doc();
  Y.applyUpdate(ydoc, o.y ? fromB64(o.y) : seedDeck(), LOAD);
  // A deck saved before it had any slide (or emptied by an older app) gets
  // the same first slide as a new one.
  if (!slidesOf(ydoc).length) Y.applyUpdate(ydoc, seedDeck(), LOAD);
  const slides = slidesOf(ydoc);
  const ytitle = ydoc.getText('title');
  if (!o.y && o.title) ydoc.transact(() => ytitle.insert(0, o.title), LOAD);

  ydoc.on('update', (u: Uint8Array, origin: unknown) => {
    const local = origin !== REMOTE && origin !== LOAD;
    if (local) o.onLocalChange?.(toB64(u));
    o.onChange('', local);
  });
  ytitle.observe(ev => {
    if (ev.transaction.origin === REMOTE) o.onTitle?.(ytitle.toString());
  });

  // ---- the page around it ----

  const root = document.createElement('div');
  root.className = 'sp-editor sp-deck';
  root.tabIndex = -1;
  const style = document.createElement('style');
  const setStyle = () =>
    (style.textContent = BASE_CSS + css(colors) + SLIDE_CSS + DECK_CSS);
  setStyle();
  root.appendChild(style);
  const toolbar = document.createElement('div');
  toolbar.className = 'sp-toolbar';
  toolbar.setAttribute('role', 'toolbar');
  const body = document.createElement('div');
  body.className = 'dk-body';
  const rail = document.createElement('div');
  rail.className = 'dk-rail';
  rail.setAttribute('aria-label', 'Slides');
  const main = document.createElement('div');
  main.className = 'dk-main';
  const stageFrame = document.createElement('div');
  stageFrame.className = 'dk-stage-frame';
  const stage = document.createElement('div');
  stage.className = 'dk-slide';
  const overlay = document.createElement('div');
  overlay.className = 'dk-overlay';
  stageFrame.appendChild(stage);
  stageFrame.appendChild(overlay);
  main.appendChild(stageFrame);
  body.appendChild(rail);
  body.appendChild(main);
  root.appendChild(toolbar);
  root.appendChild(body);
  o.el.appendChild(root);

  const images = new ImageCache(o.resolveImage, () => {
    dirtyAll = true;
    requestRender();
  });

  // ---- where this tab is ----

  let currentId = slideId(slides.get(0));
  let lastIndex = 0;
  let selId: string | null = null;
  let editing: {id: string; editor: Editor} | null = null;
  let k = 1; // screen pixels per slide unit, on the stage

  const slideList = (): Slide[] =>
    slides.toArray().filter((s): s is Slide => s instanceof Y.Map);

  /** The slide being edited; the nearest one if it was deleted. */
  const current = (): Slide => {
    const list = slideList();
    let i = list.findIndex(s => slideId(s) === currentId);
    if (i < 0) {
      i = Math.min(lastIndex, list.length - 1);
      currentId = slideId(list[i]);
      selId = null;
    }
    lastIndex = i;
    return list[i];
  };
  const currentIndex = () => {
    current();
    return lastIndex;
  };

  const awareness = new Awareness(ydoc);
  awareness.setLocalStateField('tab', o.user.tab);
  awareness.setLocalStateField('user', {
    name: o.user.name.slice(0, 60),
    color: o.user.color,
  });
  awareness.on(
    'update',
    (
      {added, updated}: {added: number[]; updated: number[]},
      origin: unknown,
    ) => {
      if (
        origin === 'local' &&
        [...added, ...updated].includes(awareness.clientID)
      )
        o.onAware?.(
          toB64(encodeAwarenessUpdate(awareness, [awareness.clientID])),
        );
    },
  );
  awareness.on('change', (_c: unknown, origin: unknown) => {
    if (origin !== 'local') requestRender();
  });
  const sendWhere = () =>
    awareness.setLocalStateField('deck', {slide: currentId, item: selId});
  sendWhere();

  const peers = (): {
    color: string;
    name: string;
    deck: PeerState['deck'];
  }[] => {
    const out: {color: string; name: string; deck: PeerState['deck']}[] = [];
    awareness.getStates().forEach((st: PeerState, id: number) => {
      if (id === awareness.clientID || !st?.deck) return;
      const c = st.user?.color;
      out.push({
        color:
          typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#888',
        name: String(st.user?.name ?? 'Someone').slice(0, 60),
        deck: st.deck,
      });
    });
    return out;
  };

  // ---- drawing, batched to a frame ----

  let frame = 0;
  let dirtyAll = true;
  const dirtySlides = new Set<string>();

  function requestRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  slides.observeDeep(events => {
    for (const e of events) {
      if (e.target === slides) {
        dirtyAll = true;
        continue;
      }
      // Up to the slide this change is in.
      let t: Y.AbstractType<unknown> | null = e.target;
      while (t && t.parent !== slides)
        t = t.parent as Y.AbstractType<unknown> | null;
      if (t instanceof Y.Map) dirtySlides.add(slideId(t as Slide));
    }
    requestRender();
  });

  function render() {
    frame = 0;
    const cur = current();
    renderRail();
    renderStage(cur);
    renderOverlay(cur);
    refreshToolbar();
    if (presenting) renderPresent();
    dirtyAll = false;
    dirtySlides.clear();
  }

  // ---- the rail ----

  const thumbs = new Map<string, HTMLElement>();
  let railNarrow = narrow();

  function thumbFrame(s: Slide): HTMLElement {
    return renderScaled(s, railNarrow ? 112 : 144, {images});
  }

  function renderRail() {
    const list = slideList();
    const ids = list.map(slideId);
    const rebuild =
      dirtyAll ||
      ids.length !== rail.children.length ||
      ids.some((id, i) => (rail.children[i] as HTMLElement)?.dataset.id !== id);
    if (rebuild) {
      rail.innerHTML = '';
      thumbs.clear();
      list.forEach((s, i) => {
        const t = makeThumb(s, i);
        thumbs.set(slideId(s), t);
        rail.appendChild(t);
      });
    } else {
      for (const id of dirtySlides) {
        const t = thumbs.get(id);
        const s = list[ids.indexOf(id)];
        if (t && s)
          t.replaceChild(thumbFrame(s), t.querySelector('.dk-frame')!);
      }
    }
    // Which slide is current, and who's on which.
    const where = new Map<string, string[]>();
    for (const p of peers()) {
      const sid = p.deck?.slide;
      if (typeof sid === 'string')
        where.set(sid, [...(where.get(sid) ?? []), p.color]);
    }
    thumbs.forEach((t, id) => {
      t.classList.toggle('current', id === currentId);
      const dots = t.querySelector('.dk-dots')!;
      const cs = where.get(id) ?? [];
      dots.innerHTML = cs
        .slice(0, 5)
        .map(c => `<span class="dk-dot" style="background:${c}"></span>`)
        .join('');
    });
  }

  let dragFrom: number | null = null;

  function makeThumb(s: Slide, i: number): HTMLElement {
    const id = slideId(s);
    const t = document.createElement('div');
    t.className = 'dk-thumb';
    t.dataset.id = id;
    t.setAttribute('role', 'button');
    t.setAttribute('aria-label', `Slide ${i + 1}`);
    const n = document.createElement('span');
    n.className = 'dk-num';
    n.textContent = String(i + 1);
    t.appendChild(n);
    t.appendChild(thumbFrame(s));
    const dots = document.createElement('div');
    dots.className = 'dk-dots';
    t.appendChild(dots);
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'dk-more';
    more.innerHTML = ICONS.more;
    more.title = 'Slide options';
    more.setAttribute('aria-label', 'Slide options');
    more.addEventListener('click', ev => {
      ev.stopPropagation();
      openSlideMenu(more);
    });
    t.appendChild(more);
    t.addEventListener('click', () => go(id));
    // Dragging to reorder (a mouse; touch uses the slide's menu).
    t.draggable = !readOnly;
    t.addEventListener('dragstart', ev => {
      dragFrom = indexOfSlide(ydoc, id);
      ev.dataTransfer?.setData('text/plain', id);
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
    });
    t.addEventListener('dragover', ev => {
      if (dragFrom === null) return;
      ev.preventDefault();
      t.classList.add('drop');
    });
    t.addEventListener('dragleave', () => t.classList.remove('drop'));
    t.addEventListener('drop', ev => {
      ev.preventDefault();
      t.classList.remove('drop');
      const from = dragFrom;
      dragFrom = null;
      if (from === null) return;
      const to = indexOfSlide(ydoc, id);
      // Dropped on a slide: it goes before that one.
      moveSlide(ydoc, from, from < to ? to - 1 : to);
    });
    t.addEventListener('dragend', () => {
      dragFrom = null;
      rail.querySelectorAll('.drop').forEach(e => e.classList.remove('drop'));
    });
    return t;
  }

  /** Goes to a slide (by id). */
  function go(id: string) {
    if (id === currentId) return;
    exitEdit();
    currentId = id;
    selId = null;
    sendWhere();
    dirtyAll = true;
    requestRender();
    thumbs.get(id)?.scrollIntoView?.({block: 'nearest', inline: 'nearest'});
  }

  // ---- menus ----

  let menu: HTMLElement | null = null;
  const closeMenu = () => {
    menu?.remove();
    menu = null;
  };

  function openMenu(
    anchor: HTMLElement,
    entries: {
      label: string;
      run: () => void;
      disabled?: boolean;
      danger?: boolean;
    }[],
  ) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'dk-menu';
    m.setAttribute('role', 'menu');
    for (const e of entries) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = e.label;
      b.disabled = !!e.disabled;
      if (e.danger) b.className = 'danger';
      b.setAttribute('role', 'menuitem');
      b.addEventListener('click', ev => {
        ev.stopPropagation();
        closeMenu();
        e.run();
      });
      m.appendChild(b);
    }
    root.appendChild(m);
    const r = anchor.getBoundingClientRect();
    const rr = root.getBoundingClientRect();
    const left = Math.min(r.left - rr.left, rr.width - 170);
    m.style.left = `${Math.max(4, left)}px`;
    const below = r.bottom - rr.top + 4;
    m.style.top =
      below + m.offsetHeight > rr.height
        ? `${Math.max(4, r.top - rr.top - m.offsetHeight - 4)}px`
        : `${below}px`;
    menu = m;
  }

  function openSlideMenu(anchor: HTMLElement) {
    const i = currentIndex();
    const n = slides.length;
    openMenu(anchor, [
      {
        label: 'Duplicate',
        run: () => {
          const id = duplicateSlide(ydoc, i);
          if (id) go(id);
        },
      },
      {
        label: 'Move up',
        disabled: i === 0,
        run: () => moveSlide(ydoc, i, i - 1),
      },
      {
        label: 'Move down',
        disabled: i >= n - 1,
        run: () => moveSlide(ydoc, i, i + 1),
      },
      {
        label: 'Delete slide',
        danger: true,
        disabled: n <= 1,
        run: () => {
          exitEdit();
          deleteSlide(ydoc, i);
        },
      },
    ]);
  }

  root.addEventListener('pointerdown', ev => {
    if (menu && !menu.contains(ev.target as Node)) closeMenu();
  });

  // ---- the stage ----

  const itemEls = new Map<string, HTMLElement>();

  const layoutStage = () => {
    const r = main.getBoundingClientRect();
    const pad = narrow() ? 20 : 48;
    const w = Math.max(r.width - pad, 50);
    const h = Math.max(r.height - pad, 50);
    k = Math.min(w / SLIDE_W, h / SLIDE_H);
    stageFrame.style.width = `${SLIDE_W * k}px`;
    stageFrame.style.height = `${SLIDE_H * k}px`;
    stage.style.transform = `scale(${k})`;
    overlay.style.transform = `scale(${k})`;
    const n = narrow();
    if (n !== railNarrow) {
      railNarrow = n;
      dirtyAll = true;
    }
    requestRender();
  };
  const sizer = new ResizeObserver(layoutStage);
  sizer.observe(main);

  function renderStage(cur: Slide) {
    const theme = slideTheme(cur);
    stage.style.background = theme.background;
    const items = readItems(cur);
    const seen = new Set<string>();
    const ropts = {images, placeholders: !readOnly};
    items.forEach((it, i) => {
      seen.add(it.id);
      let el = itemEls.get(it.id);
      if (editing?.id === it.id && el && it.type === 'text') {
        // The box being typed in keeps its editor; only its look and place change.
        textStyle(el, theme, it.role, it.align);
        placeBox(el, it);
      } else if (el) {
        fillItem(el, it, theme, ropts);
        placeBox(el, it);
      } else {
        el = itemElement(it, theme, ropts);
        itemEls.set(it.id, el);
      }
      if (stage.children[i] !== el)
        stage.insertBefore(el, stage.children[i] ?? null);
    });
    for (const [id, el] of itemEls) {
      if (seen.has(id)) continue;
      if (editing?.id === id) exitEdit(false);
      el.remove();
      itemEls.delete(id);
    }
    if (selId && !seen.has(selId)) {
      selId = null;
      sendWhere();
    }
  }

  function renderOverlay(cur: Slide) {
    overlay.innerHTML = '';
    const items = new Map(readItems(cur).map(it => [it.id, it]));
    const line = 2 / k;
    for (const p of peers()) {
      if (p.deck?.slide !== currentId || !p.deck.item) continue;
      const it = items.get(p.deck.item);
      if (!it) continue;
      const b = document.createElement('div');
      b.className = 'dk-peer-box';
      placeBox(b, it);
      b.style.borderColor = p.color;
      b.style.borderWidth = `${line}px`;
      const label = document.createElement('div');
      label.className = 'dk-peer-label';
      label.style.background = p.color;
      label.style.transform = `scale(${1 / k})`;
      label.textContent = p.name;
      b.appendChild(label);
      overlay.appendChild(b);
    }
    // The centre lines a box being dragged is snapped to.
    for (const g of gesture?.guides ?? []) {
      const el = document.createElement('div');
      el.className = 'dk-guide';
      const s = el.style;
      if (g.axis === 'x') {
        s.left = `${g.at - line / 2}px`;
        s.top = '0';
        s.width = `${line}px`;
        s.height = `${SLIDE_H}px`;
      } else {
        s.top = `${g.at - line / 2}px`;
        s.left = '0';
        s.height = `${line}px`;
        s.width = `${SLIDE_W}px`;
      }
      overlay.appendChild(el);
    }
    const it = selId ? items.get(selId) : undefined;
    if (!it || readOnly) return;
    const box = document.createElement('div');
    box.className = 'dk-sel-box';
    placeBox(box, it);
    box.style.borderWidth = `${line}px`;
    overlay.appendChild(box);
    if (editing) return;
    const size = (narrow() ? 22 : 14) / k;
    for (const c of ['nw', 'ne', 'sw', 'se'] as Corner[]) {
      const h = document.createElement('div');
      h.className = 'dk-handle';
      h.dataset.c = c;
      h.style.width = h.style.height = `${size}px`;
      h.style.borderWidth = `${line}px`;
      h.style.left = `${(c[1] === 'w' ? it.x : it.x + it.w) - size / 2}px`;
      h.style.top = `${(c[0] === 'n' ? it.y : it.y + it.h) - size / 2}px`;
      overlay.appendChild(h);
    }
  }

  const select = (id: string | null) => {
    if (id === selId) return;
    selId = id;
    sendWhere();
    requestRender();
  };

  // ---- typing in a box ----

  function enterEdit(id: string) {
    if (readOnly) return;
    const f = findItem(current(), id);
    const it = f && readItem(f.m);
    const el = itemEls.get(id);
    if (!it || it.type !== 'text' || !el) return;
    exitEdit();
    selId = id;
    sendWhere();
    el.innerHTML = '';
    el.classList.add('dk-editing');
    const editor = mountTextBox({
      el,
      fragment: it.content,
      awareness,
      user: o.user,
      placeholder: it.role === 'title' ? 'Title' : 'Text',
      onUpdate: () => {
        refreshToolbar();
        grow();
      },
    });
    editing = {id, editor};
    editor.commands.focus('end');
    requestRender();
  }

  /** A box grows to fit what's typed in it (it never shrinks by itself). */
  function grow() {
    if (!editing) return;
    const f = findItem(current(), editing.id);
    const it = f && readItem(f.m);
    if (!f || !it) return;
    const need = Math.ceil(editing.editor.view.dom.scrollHeight);
    if (need > it.h + 1) ydoc.transact(() => f.m.set('h', need));
  }

  function exitEdit(rerender = true) {
    if (!editing) return;
    const {editor, id} = editing;
    editing = null;
    editor.destroy();
    awareness.setLocalStateField('cursor', null);
    const el = itemEls.get(id);
    if (el) {
      el.classList.remove('dk-editing');
      itemEls.delete(id);
      el.remove();
    }
    if (rerender) {
      dirtySlides.add(currentId);
      requestRender();
    }
  }

  // ---- moving and resizing ----

  let gesture: Gesture | null = null;

  const boxOf = (id: string) => {
    const f = findItem(current(), id);
    return f ? {f, it: readItem(f.m)} : null;
  };

  stageFrame.addEventListener('pointerdown', ev => {
    if (readOnly || ev.button > 0) return;
    const target = ev.target as HTMLElement;
    const handle = target.closest('.dk-handle') as HTMLElement | null;
    const itemEl = target.closest('.dk-item') as HTMLElement | null;
    if (itemEl && editing && itemEl.dataset.id === editing.id) return; // typing
    let id: string | undefined;
    let mode: Gesture['mode'] = 'move';
    if (handle && selId) {
      id = selId;
      mode = handle.dataset.c as Corner;
    } else if (itemEl?.dataset.id) {
      id = itemEl.dataset.id;
    }
    if (!id) {
      exitEdit();
      select(null);
      root.focus({preventScroll: true});
      return;
    }
    const b = boxOf(id);
    if (!b?.it) return;
    ev.preventDefault();
    const was = selId === id && !editing;
    exitEdit();
    select(id);
    root.focus({preventScroll: true});
    stageFrame.setPointerCapture(ev.pointerId);
    gesture = {
      pointer: ev.pointerId,
      id,
      mode,
      sx: ev.clientX,
      sy: ev.clientY,
      orig: {x: b.it.x, y: b.it.y, w: b.it.w, h: b.it.h},
      moved: false,
      was,
      pending: null,
      frame: 0,
      others: readItems(current())
        .filter(o => o.id !== id)
        .map(({x, y, w, h}) => ({x, y, w, h})),
      guides: [],
    };
  });

  const flushGesture = () => {
    const g = gesture;
    if (!g) return;
    g.frame = 0;
    const p = g.pending;
    g.pending = null;
    const b = p && boxOf(g.id);
    if (!p || !b) return;
    ydoc.transact(() => {
      for (const key of ['x', 'y', 'w', 'h'] as const)
        if (b.f.m.get(key) !== p[key]) b.f.m.set(key, p[key]);
    });
  };

  stageFrame.addEventListener('pointermove', ev => {
    const g = gesture;
    if (!g || ev.pointerId !== g.pointer) return;
    const sdx = ev.clientX - g.sx;
    const sdy = ev.clientY - g.sy;
    if (!g.moved && Math.hypot(sdx, sdy) < TAP_SLOP) return;
    g.moved = true;
    const dx = sdx / k;
    const dy = sdy / k;
    const o0 = g.orig;
    let next: {x: number; y: number; w: number; h: number};
    if (g.mode === 'move') {
      next = {
        ...o0,
        x: Math.round(
          Math.min(Math.max(o0.x + dx, -o0.w + MIN_BOX), SLIDE_W - MIN_BOX),
        ),
        y: Math.round(
          Math.min(Math.max(o0.y + dy, -o0.h + MIN_BOX), SLIDE_H - MIN_BOX),
        ),
      };
      // Its centre snaps to centre lines (the slide's, the other boxes');
      // Alt moves it freely.
      const was = g.guides.length;
      if (ev.altKey) {
        g.guides = [];
      } else {
        const s = snapCenter(next, g.others, SNAP_PX / k);
        next = {...next, x: s.x, y: s.y};
        g.guides = s.guides;
      }
      if (was || g.guides.length) requestRender();
    } else {
      const west = g.mode[1] === 'w';
      const north = g.mode[0] === 'n';
      let w = Math.max(MIN_BOX, o0.w + (west ? -dx : dx));
      let h = Math.max(MIN_BOX, o0.h + (north ? -dy : dy));
      // Images keep their shape.
      const it = boxOf(g.id)?.it;
      if (it?.type === 'image') {
        const r = o0.w / o0.h;
        if (w / h > r) h = w / r;
        else w = h * r;
      }
      w = Math.round(w);
      h = Math.round(h);
      next = {
        x: west ? o0.x + o0.w - w : o0.x,
        y: north ? o0.y + o0.h - h : o0.y,
        w,
        h,
      };
    }
    g.pending = next;
    if (!g.frame) g.frame = requestAnimationFrame(flushGesture);
  });

  const endGesture = (ev: PointerEvent) => {
    const g = gesture;
    if (!g || ev.pointerId !== g.pointer) return;
    if (g.frame) cancelAnimationFrame(g.frame);
    flushGesture();
    gesture = null;
    if (g.guides.length) requestRender();
    // A tap on a box already selected types in it.
    if (!g.moved && g.was && ev.type === 'pointerup' && g.mode === 'move') {
      const it = boxOf(g.id)?.it;
      if (it?.type === 'text') enterEdit(g.id);
    }
  };
  stageFrame.addEventListener('pointerup', endGesture);
  stageFrame.addEventListener('pointercancel', endGesture);
  stageFrame.addEventListener('dblclick', ev => {
    const el = (ev.target as HTMLElement).closest(
      '.dk-item',
    ) as HTMLElement | null;
    if (el?.dataset.id && editing?.id !== el.dataset.id)
      enterEdit(el.dataset.id);
  });

  // ---- keys ----

  root.addEventListener('keydown', ev => {
    if (presenting) return;
    if (editing) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        exitEdit();
        root.focus({preventScroll: true});
      }
      return;
    }
    const t = ev.target as HTMLElement;
    if (
      t !== root &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
    )
      return;
    if (selId && !readOnly) {
      const b = boxOf(selId);
      if (!b?.it) return;
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        ev.preventDefault();
        deleteItem(ydoc, current(), selId);
        select(null);
      } else if (ev.key === 'Escape') {
        select(null);
      } else if (ev.key === 'Enter' && b.it.type === 'text') {
        ev.preventDefault();
        enterEdit(selId);
      } else if (ev.key.startsWith('Arrow')) {
        ev.preventDefault();
        const d = ev.shiftKey ? 1 : NUDGE;
        const dx =
          ev.key === 'ArrowLeft' ? -d : ev.key === 'ArrowRight' ? d : 0;
        const dy = ev.key === 'ArrowUp' ? -d : ev.key === 'ArrowDown' ? d : 0;
        ydoc.transact(() => {
          if (dx) b.f.m.set('x', b.it!.x + dx);
          if (dy) b.f.m.set('y', b.it!.y + dy);
        });
      }
      return;
    }
    const list = slideList();
    const i = currentIndex();
    if (
      (ev.key === 'ArrowDown' || ev.key === 'PageDown') &&
      i < list.length - 1
    ) {
      ev.preventDefault();
      go(slideId(list[i + 1]));
    } else if ((ev.key === 'ArrowUp' || ev.key === 'PageUp') && i > 0) {
      ev.preventDefault();
      go(slideId(list[i - 1]));
    }
  });

  // ---- the toolbar ----

  interface Btn {
    el: HTMLButtonElement;
    on?: () => boolean;
    enabled?: () => boolean;
  }
  const btns: Btn[] = [];
  const button = (
    parent: HTMLElement,
    html: string,
    title: string,
    run: () => void,
    extra: Partial<Omit<Btn, 'el'>> & {label?: boolean} = {},
  ) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.innerHTML = html;
    el.title = title;
    el.setAttribute('aria-label', title);
    if (extra.label) el.className = 'dk-label';
    // mousedown, not click: keeps the text box's selection.
    el.addEventListener('mousedown', ev => ev.preventDefault());
    el.addEventListener('click', () => {
      run();
      refreshToolbar();
    });
    parent.appendChild(el);
    btns.push({el, on: extra.on, enabled: extra.enabled});
    return el;
  };
  const group = () => {
    const g = document.createElement('div');
    g.className = 'dk-group';
    toolbar.appendChild(g);
    return g;
  };
  const sep = (parent: HTMLElement) => {
    const s = document.createElement('span');
    s.className = 'sep';
    parent.appendChild(s);
  };

  const editGroup = group();
  button(
    editGroup,
    `${ICONS.plus}<span>Slide</span>`,
    'New slide',
    () => {
      exitEdit();
      go(addSlideAfter(ydoc, currentIndex()));
    },
    {label: true},
  );
  button(
    editGroup,
    `${ICONS.text}<span>Text</span>`,
    'Add a text box',
    addTextBox,
    {label: true},
  );
  button(editGroup, ICONS.image, 'Add an image', () => o.onPickImage());
  button(editGroup, `${ICONS.theme}<span>Theme</span>`, 'Theme', openThemes, {
    label: true,
  });

  const textGroup = group();
  sep(textGroup);
  const ed = () => editing?.editor;
  button(
    textGroup,
    '<b>B</b>',
    'Bold',
    () => ed()?.chain().focus().toggleBold().run(),
    {
      on: () => !!ed()?.isActive('bold'),
      enabled: () => !!editing,
    },
  );
  button(
    textGroup,
    '<i>I</i>',
    'Italic',
    () => ed()?.chain().focus().toggleItalic().run(),
    {
      on: () => !!ed()?.isActive('italic'),
      enabled: () => !!editing,
    },
  );
  button(
    textGroup,
    ICONS.list,
    'Bulleted list',
    () => ed()?.chain().focus().toggleBulletList().run(),
    {
      on: () => !!ed()?.isActive('bulletList'),
      enabled: () => !!editing,
    },
  );
  button(
    textGroup,
    ICONS.numbered,
    'Numbered list',
    () => ed()?.chain().focus().toggleOrderedList().run(),
    {
      on: () => !!ed()?.isActive('orderedList'),
      enabled: () => !!editing,
    },
  );
  const selected = () => {
    const b = selId ? boxOf(selId) : null;
    return b?.it ?? null;
  };
  const setOnSelected = (key: string, value: unknown) => {
    const b = selId ? boxOf(selId) : null;
    if (b) ydoc.transact(() => b.f.m.set(key, value));
  };
  for (const a of ['left', 'center', 'right'] as const) {
    button(textGroup, ICONS[a], `Align ${a}`, () => setOnSelected('align', a), {
      on: () => {
        const it = selected();
        return it?.type === 'text' && it.align === a;
      },
    });
  }
  button(
    textGroup,
    '<span>Title</span>',
    'Title text',
    () => {
      const it = selected();
      if (it?.type === 'text')
        setOnSelected('role', it.role === 'title' ? 'body' : 'title');
    },
    {
      label: true,
      on: () => {
        const it = selected();
        return it?.type === 'text' && it.role === 'title';
      },
    },
  );

  const itemGroup = group();
  sep(itemGroup);
  button(itemGroup, ICONS.front, 'Bring to front', () => {
    if (selId) restackItem(ydoc, current(), selId, true);
  });
  button(itemGroup, ICONS.back, 'Send to back', () => {
    if (selId) restackItem(ydoc, current(), selId, false);
  });
  button(itemGroup, ICONS.trash, 'Delete', () => {
    if (!selId) return;
    const id = selId;
    exitEdit(false);
    deleteItem(ydoc, current(), id);
    select(null);
  });

  const grow2 = document.createElement('span');
  grow2.className = 'dk-grow';
  toolbar.appendChild(grow2);
  button(
    toolbar,
    `${ICONS.play}<span>Present</span>`,
    'Present',
    () => present(currentIndex()),
    {label: true},
  );

  function refreshToolbar() {
    editGroup.style.display = readOnly ? 'none' : '';
    const it = readOnly ? null : selected();
    textGroup.style.display = it?.type === 'text' ? '' : 'none';
    itemGroup.style.display = it ? '' : 'none';
    for (const b of btns) {
      b.el.classList.toggle('on', !!b.on?.());
      if (b.enabled) b.el.disabled = !b.enabled();
    }
    root.classList.toggle('readonly', readOnly);
    root.classList.toggle('editable', !readOnly);
  }

  function addTextBox() {
    const theme = slideTheme(current());
    const items = current().get('items');
    if (!(items instanceof Y.Array)) return;
    const m = makeTextItem(
      {
        x: 400,
        y: 380,
        w: 800,
        h: Math.ceil(theme.body.size * theme.body.lineHeight) + 4,
        align: 'left',
      },
      'body',
    );
    ydoc.transact(() => items.push([m]));
    const id = String(m.get('id'));
    // Drawn first, then typed in.
    render();
    enterEdit(id);
  }

  // ---- the theme menu ----

  let themePanel: HTMLElement | null = null;

  function openThemes() {
    exitEdit();
    closeThemes();
    const cur = current();
    const mine = slideTheme(cur).id;
    const back = document.createElement('div');
    back.className = 'dk-backdrop';
    back.addEventListener('pointerdown', ev => {
      if (ev.target === back) closeThemes();
    });
    const panel = document.createElement('div');
    panel.className = 'dk-themes';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Theme');
    const head = document.createElement('div');
    head.className = 'dk-themes-head';
    head.innerHTML = '<h2>Theme</h2>';
    const allLabel = document.createElement('label');
    const all = document.createElement('input');
    all.type = 'checkbox';
    allLabel.appendChild(all);
    allLabel.appendChild(document.createTextNode('All slides'));
    head.appendChild(allLabel);
    const close = document.createElement('button');
    close.type = 'button';
    close.innerHTML = ICONS.close;
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeThemes);
    head.appendChild(close);
    panel.appendChild(head);
    const grid = document.createElement('div');
    grid.className = 'dk-theme-grid';
    for (const t of THEMES) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `dk-theme-card${t.id === mine ? ' on' : ''}`;
      card.setAttribute('aria-label', `${t.name} theme`);
      // This slide, as it would look.
      card.appendChild(renderScaled(cur, 200, {images, theme: t}));
      const name = document.createElement('span');
      name.textContent = t.name;
      card.appendChild(name);
      card.addEventListener('click', () => {
        setSlideTheme(ydoc, all.checked ? slideList() : [current()], t);
        closeThemes();
      });
      grid.appendChild(card);
    }
    panel.appendChild(grid);
    back.appendChild(panel);
    root.appendChild(back);
    themePanel = back;
  }

  function closeThemes() {
    themePanel?.remove();
    themePanel = null;
  }

  // ---- presenting ----

  let presenting: {el: HTMLElement; index: number; full: boolean} | null = null;

  function present(index: number) {
    exitEdit();
    closeThemes();
    closeMenu();
    const el = document.createElement('div');
    el.className = 'dk-present';
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Presenting');
    document.body.appendChild(el);
    presenting = {el, index, full: false};
    renderPresent();
    el.focus({preventScroll: true});
    el.addEventListener('keydown', ev => {
      const n = slideList().length;
      const p = presenting;
      if (!p) return;
      if (
        ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(ev.key)
      ) {
        p.index = Math.min(p.index + 1, n - 1);
      } else if (
        ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(ev.key)
      ) {
        p.index = Math.max(p.index - 1, 0);
      } else if (ev.key === 'Home') {
        p.index = 0;
      } else if (ev.key === 'End') {
        p.index = n - 1;
      } else if (ev.key === 'Escape') {
        stopPresenting();
      } else {
        return;
      }
      ev.preventDefault();
      renderPresent();
    });
    // A tap on the right two thirds goes on, the left third back; a swipe
    // goes the way it's swiped.
    let down: {x: number; y: number} | null = null;
    el.addEventListener('pointerdown', ev => {
      down = {x: ev.clientX, y: ev.clientY};
    });
    el.addEventListener('pointerup', ev => {
      const p = presenting;
      if (!down || !p || (ev.target as HTMLElement).closest('button')) return;
      const dx = ev.clientX - down.x;
      down = null;
      const n = slideList().length;
      const back = Math.abs(dx) > 50 ? dx > 0 : ev.clientX < el.clientWidth / 3;
      p.index = back ? Math.max(p.index - 1, 0) : Math.min(p.index + 1, n - 1);
      renderPresent();
    });
    const full = el.requestFullscreen?.bind(el);
    if (full)
      full()
        .then(() => presenting && (presenting.full = true))
        .catch(() => {});
  }

  function renderPresent() {
    const p = presenting;
    if (!p) return;
    const list = slideList();
    p.index = Math.min(p.index, list.length - 1);
    const s = list[p.index];
    const w = Math.min(
      window.innerWidth,
      (window.innerHeight * SLIDE_W) / SLIDE_H,
    );
    p.el.innerHTML = '';
    p.el.appendChild(renderScaled(s, w, {images}));
    const bar = document.createElement('div');
    bar.className = 'dk-present-bar';
    bar.innerHTML = `<span>${p.index + 1} / ${list.length}</span>`;
    const x = document.createElement('button');
    x.type = 'button';
    x.innerHTML = ICONS.close;
    x.setAttribute('aria-label', 'Stop presenting');
    x.addEventListener('click', stopPresenting);
    bar.appendChild(x);
    p.el.appendChild(bar);
  }

  function stopPresenting() {
    const p = presenting;
    if (!p) return;
    presenting = null;
    // Back in the editor on the slide that was showing.
    const s = slideList()[p.index];
    if (s) go(slideId(s));
    if (document.fullscreenElement === p.el)
      document.exitFullscreen?.().catch(() => {});
    p.el.remove();
    root.focus({preventScroll: true});
  }

  const onFullscreen = () => {
    // Leaving full screen (the browser's own Escape) ends presenting too.
    if (presenting?.full && !document.fullscreenElement) stopPresenting();
  };
  document.addEventListener('fullscreenchange', onFullscreen);
  const onResize = () => presenting && renderPresent();
  window.addEventListener('resize', onResize);

  // ---- start ----

  refreshToolbar();
  layoutStage();

  return {
    setEditable(editable) {
      readOnly = !editable;
      if (readOnly) {
        exitEdit();
        closeThemes();
        closeMenu();
        selId = null;
        sendWhere();
      }
      dirtyAll = true;
      requestRender();
    },
    setColors(c) {
      colors = c;
      setStyle();
    },
    insertImage(url, alt = '') {
      if (readOnly) return;
      exitEdit();
      const items = current().get('items');
      if (!(items instanceof Y.Array)) return;
      const box = {x: 400, y: 225, w: 800, h: 450};
      const m = makeImageItem(url, alt, box);
      ydoc.transact(() => items.push([m]));
      const id = String(m.get('id'));
      select(id);
      // Once it's loaded, the box takes the image's shape (unless it's been
      // resized by then).
      images.load(url).then(uri => {
        if (!uri) return;
        const img = new Image();
        img.onload = () => {
          const f = findItem(current(), id) ?? null;
          const it = f && readItem(f.m);
          if (!f || !it || it.w !== box.w || it.h !== box.h) return;
          if (!img.naturalWidth || !img.naturalHeight) return;
          const r = img.naturalWidth / img.naturalHeight;
          let w = box.w;
          let h = w / r;
          if (h > SLIDE_H - 100) {
            h = SLIDE_H - 100;
            w = h * r;
          }
          ydoc.transact(() => {
            f.m.set('w', Math.round(w));
            f.m.set('h', Math.round(h));
            f.m.set('x', Math.round((SLIDE_W - w) / 2));
            f.m.set('y', Math.round((SLIDE_H - h) / 2));
          });
        };
        img.src = uri;
      });
    },
    getMarkdown: () => outline(ydoc),
    applyChanges(updates) {
      for (const u of updates) {
        try {
          Y.applyUpdate(ydoc, fromB64(u), REMOTE);
        } catch {
          // not a Yjs update: skip it
        }
      }
    },
    setPeers: p => applyPeers(awareness, p),
    setTitle(title) {
      if (title === ytitle.toString()) return;
      ydoc.transact(() => {
        ytitle.delete(0, ytitle.length);
        ytitle.insert(0, title);
      }, 'title');
    },
    snapshot: () => ({
      markdown: outline(ydoc),
      title: ytitle.toString(),
      y: toB64(Y.encodeStateAsUpdate(ydoc)),
    }),
    focus: () => root.focus({preventScroll: true}),
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      exitEdit(false);
      if (presenting) stopPresenting();
      document.removeEventListener('fullscreenchange', onFullscreen);
      window.removeEventListener('resize', onResize);
      sizer.disconnect();
      awareness.destroy();
      ydoc.destroy();
      o.el.innerHTML = '';
    },
  };
}

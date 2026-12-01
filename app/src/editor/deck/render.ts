// Drawing a slide without an editor: for the rail's previews, the theme
// menu, presenting, and the boxes on the stage nobody here is typing in.
// A slide is drawn at its own size (1600 x 900) and scaled with a CSS
// transform, so text sizes are the theme's own numbers everywhere.
import {
  fragmentHtml,
  fragmentText,
  ItemView,
  readItems,
  Slide,
  SLIDE_H,
  SLIDE_W,
  slideTheme,
} from './model';
import {Align, DeckTheme, Role} from './themes';

/** Each image's data: URI once loaded (they're decrypted by the app). */
export class ImageCache {
  private uris = new Map<string, string>();
  private pending = new Map<string, Promise<string | null>>();

  constructor(
    private resolve: (url: string) => Promise<string>,
    private onLoad: () => void,
  ) {}

  /** The image if it's here; else starts loading it and says so when done. */
  get(src: string): string | undefined {
    const uri = this.uris.get(src);
    if (uri) return uri;
    if (!this.pending.has(src)) {
      const p = this.resolve(src)
        .then(u => {
          if (!u.startsWith('data:image/')) return null;
          this.uris.set(src, u);
          this.onLoad();
          return u;
        })
        .catch(() => null);
      this.pending.set(src, p);
    }
    return undefined;
  }

  /** Waits for an image (null if it can't be loaded). */
  load(src: string): Promise<string | null> {
    this.get(src);
    return this.uris.has(src)
      ? Promise.resolve(this.uris.get(src)!)
      : this.pending.get(src)!;
  }
}

export interface RenderOptions {
  images: ImageCache;
  /** Draw the slide in this theme instead of its own (the theme menu). */
  theme?: DeckTheme;
  /** Show "Title" / "Text" in empty boxes (while editing). */
  placeholders?: boolean;
}

export function textStyle(
  el: HTMLElement,
  theme: DeckTheme,
  role: Role,
  align: Align,
): void {
  const t = role === 'title' ? theme.title : theme.body;
  const s = el.style;
  s.fontFamily = t.font;
  s.fontSize = `${t.size}px`;
  s.fontWeight = String(t.weight);
  s.color = t.color;
  s.lineHeight = String(t.lineHeight);
  s.letterSpacing = t.letterSpacing ?? 'normal';
  s.textAlign = align;
  s.setProperty('--dk-accent', theme.accent);
}

export function placeBox(el: HTMLElement, it: ItemView): void {
  el.style.left = `${it.x}px`;
  el.style.top = `${it.y}px`;
  el.style.width = `${it.w}px`;
  el.style.height = `${it.h}px`;
}

const PLACEHOLDER: Record<Role, string> = {title: 'Title', body: 'Text'};

/** The inside of a box (not its place): text, or an image. */
export function fillItem(
  el: HTMLElement,
  it: ItemView,
  theme: DeckTheme,
  o: RenderOptions,
): void {
  el.className = `dk-item dk-${it.type}`;
  el.dataset.id = it.id;
  if (it.type === 'text') {
    textStyle(el, theme, it.role, it.align);
    const html = fragmentHtml(it.content);
    el.innerHTML =
      o.placeholders && !fragmentText(it.content)
        ? `<p class="dk-ph">${PLACEHOLDER[it.role]}</p>`
        : html;
  } else {
    const uri = o.images.get(it.src);
    el.innerHTML = '';
    if (uri) {
      const img = document.createElement('img');
      img.src = uri;
      img.alt = it.alt;
      img.draggable = false;
      el.appendChild(img);
    } else {
      el.classList.add('dk-loading');
    }
  }
}

export function itemElement(
  it: ItemView,
  theme: DeckTheme,
  o: RenderOptions,
): HTMLElement {
  const el = document.createElement('div');
  fillItem(el, it, theme, o);
  placeBox(el, it);
  return el;
}

/** The slide's own element, 1600 x 900, its background and boxes in it. */
export function renderSlide(slide: Slide, o: RenderOptions): HTMLElement {
  const theme = o.theme ?? slideTheme(slide);
  const el = document.createElement('div');
  el.className = 'dk-slide';
  el.style.background = theme.background;
  for (const it of readItems(slide)) el.appendChild(itemElement(it, theme, o));
  return el;
}

/** A slide scaled into a box `width` wide (a preview). */
export function renderScaled(
  slide: Slide,
  width: number,
  o: RenderOptions,
): HTMLElement {
  const k = width / SLIDE_W;
  const frame = document.createElement('div');
  frame.className = 'dk-frame';
  frame.style.width = `${width}px`;
  frame.style.height = `${SLIDE_H * k}px`;
  const s = renderSlide(slide, o);
  s.style.transform = `scale(${k})`;
  frame.appendChild(s);
  return frame;
}

/** What every drawn slide needs, wherever it's drawn. */
export const SLIDE_CSS = `
.dk-frame { position:relative; overflow:hidden; flex:none; }
.dk-slide { position:absolute; left:0; top:0; width:${SLIDE_W}px; height:${SLIDE_H}px; overflow:hidden;
  transform-origin:0 0; box-sizing:border-box; }
.dk-item { position:absolute; box-sizing:border-box; overflow:visible; word-wrap:break-word; overflow-wrap:break-word; }
.dk-text p { margin:0; min-height:1em; }
.dk-text ul, .dk-text ol { margin:0; padding-left:1.25em; }
.dk-text li::marker { color:var(--dk-accent); }
.dk-text li p { margin:0; }
.dk-text strong { font-weight:bolder; }
.dk-ph { opacity:0.35; }
.dk-image img { display:block; width:100%; height:100%; object-fit:contain; pointer-events:none; user-select:none; }
.dk-image.dk-loading { background:rgba(127,127,127,0.15); border-radius:8px; }
`;

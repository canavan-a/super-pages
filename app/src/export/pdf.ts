// A page as a PDF: the blocks from blocks.ts laid out on Letter pages with
// pdf-lib, which runs the same in the browser and in the app. Text is set in
// the PDF standard fonts (Helvetica, Courier), which every reader has; their
// character set is Western European, so a character outside it (an emoji,
// CJK) prints as "?".
import {
  PDFDocument,
  PDFFont,
  PDFImage,
  PDFPage,
  PDFString,
  rgb,
  RGB,
  StandardFonts,
} from 'pdf-lib';

import type {Block, Run} from './blocks';
import type {ExportImage} from './images';

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;
const TEXT_W = PAGE_W - 2 * MARGIN;
const BODY = 11;
const CODE = 9.5;
const LEADING = 1.45;
const LIST_INDENT = 20;
const QUOTE_INDENT = 16;
const HEADING_SIZES = [22, 18, 15, 13, 12, 11];

const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.38, 0.38, 0.38);
const LINK = rgb(0.02, 0.39, 0.76);
const RULE = rgb(0.78, 0.78, 0.78);
const CODE_BG = rgb(0.95, 0.95, 0.95);

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  boldItalic: PDFFont;
  mono: PDFFont;
  monoBold: PDFFont;
}

interface Seg {
  text: string;
  font: PDFFont;
  size: number;
  color: RGB;
  width: number;
  strike?: boolean;
  code?: boolean;
  link?: string;
}

interface Line {
  segs: Seg[];
  width: number;
  size: number;
}

/** What each font can draw, so the rest can be swapped for "?". */
const charsets = new WeakMap<PDFFont, Set<number>>();
function printable(font: PDFFont, s: string): string {
  let set = charsets.get(font);
  if (!set) {
    set = new Set(font.getCharacterSet());
    charsets.set(font, set);
  }
  let out = '';
  for (const ch of s.replace(/ /g, ' ').replace(/\t/g, '    ')) {
    out += set.has(ch.codePointAt(0)!) ? ch : '?';
  }
  return out;
}

class Layout {
  page!: PDFPage;
  /** The top of the next thing drawn, in PDF units from the page's bottom. */
  y = 0;
  private images = new Map<string, PDFImage | null>();
  /** Open quotes: their bar's x, and where it starts on this page. */
  private quotes: {x: number; top: number}[] = [];

  constructor(
    private doc: PDFDocument,
    private f: Fonts,
    private sources: Map<string, ExportImage | null>,
  ) {
    this.newPage();
  }

  private newPage(): void {
    for (const q of this.quotes) this.bar(q.x, q.top, MARGIN);
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.y = PAGE_H - MARGIN;
    for (const q of this.quotes) q.top = this.y;
  }

  private atTop = () => this.y >= PAGE_H - MARGIN - 0.01;

  /** Room for h more on this page, or a new page. */
  private ensure(h: number): void {
    if (this.y - h < MARGIN && !this.atTop()) this.newPage();
  }

  private gap(h: number): void {
    if (!this.atTop()) this.y -= h;
  }

  private bar(x: number, top: number, bottom: number): void {
    if (top - bottom < 1) return;
    this.page.drawRectangle({
      x,
      y: bottom,
      width: 2.5,
      height: top - bottom,
      color: RULE,
    });
  }

  private fontFor(r: Run, bold: boolean): PDFFont {
    const b = bold || !!r.bold;
    if (r.code) return b ? this.f.monoBold : this.f.mono;
    if (b && r.italic) return this.f.boldItalic;
    if (b) return this.f.bold;
    if (r.italic) return this.f.italic;
    return this.f.regular;
  }

  /** Breaks runs into lines no wider than width. */
  private lines(
    runs: Run[],
    width: number,
    size: number,
    color: RGB,
    bold = false,
    /** Keeps spaces as written (code), rather than collapsing them. */
    pre = false,
  ): Line[] {
    const lines: Line[] = [];
    let cur: Seg[] = [];
    let curW = 0;
    const push = () => {
      while (cur.length && !cur[cur.length - 1].text.trim()) {
        curW -= cur.pop()!.width;
      }
      lines.push({segs: cur, width: curW, size});
      cur = [];
      curW = 0;
    };
    const add = (
      proto: Omit<Seg, 'text' | 'width'>,
      text: string,
      w: number,
    ) => {
      const last = cur[cur.length - 1];
      if (
        last &&
        last.font === proto.font &&
        last.color === proto.color &&
        last.strike === proto.strike &&
        last.code === proto.code &&
        last.link === proto.link
      ) {
        last.text += text;
        last.width += w;
      } else {
        cur.push({...proto, text, width: w});
      }
      curW += w;
    };
    for (const r of runs) {
      if (r.br) {
        push();
        continue;
      }
      const font = this.fontFor(r, bold);
      const proto = {
        font,
        size,
        color: r.link ? LINK : color,
        strike: r.strike,
        code: r.code,
        link: r.link,
      };
      for (const piece of printable(font, r.text).split(/(\s+)/)) {
        if (!piece) continue;
        const w = font.widthOfTextAtSize(piece, size);
        if (!piece.trim() && pre) {
          if (curW + w > width && cur.length) push();
          add(proto, piece, w);
          continue;
        }
        if (!piece.trim()) {
          if (!cur.length) continue;
          if (curW + w > width) push();
          else
            add(
              proto,
              piece.replace(/\s+/g, ' '),
              font.widthOfTextAtSize(' ', size),
            );
          continue;
        }
        if (curW + w > width && cur.length) push();
        if (w <= width) {
          add(proto, piece, w);
          continue;
        }
        // A word wider than the line: broken wherever it has to be.
        let chunk = '';
        for (const ch of piece) {
          const cw = font.widthOfTextAtSize(chunk + ch, size);
          if (curW + cw > width && chunk) {
            add(proto, chunk, font.widthOfTextAtSize(chunk, size));
            push();
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        if (chunk) add(proto, chunk, font.widthOfTextAtSize(chunk, size));
      }
    }
    if (cur.length || !lines.length) push();
    return lines;
  }

  private drawLine(line: Line, x: number, lh = line.size * LEADING): void {
    this.ensure(lh);
    const base = this.y - lh + (lh - line.size) / 2 + line.size * 0.22;
    let at = x;
    for (const s of line.segs) {
      if (s.code) {
        this.page.drawRectangle({
          x: at - 1,
          y: base - s.size * 0.25,
          width: s.width + 2,
          height: s.size * 1.15,
          color: CODE_BG,
        });
      }
      this.page.drawText(s.text, {
        x: at,
        y: base,
        size: s.size,
        font: s.font,
        color: s.color,
      });
      if (s.strike)
        this.page.drawLine({
          start: {x: at, y: base + s.size * 0.3},
          end: {x: at + s.width, y: base + s.size * 0.3},
          thickness: s.size / 14,
          color: s.color,
        });
      if (s.link) {
        this.page.drawLine({
          start: {x: at, y: base - s.size * 0.12},
          end: {x: at + s.width, y: base - s.size * 0.12},
          thickness: 0.6,
          color: LINK,
        });
        if (/^(https?:|mailto:)/i.test(s.link))
          this.linkBox(s.link, at, base, s);
      }
      at += s.width;
    }
    this.y -= lh;
  }

  private linkBox(url: string, x: number, base: number, s: Seg): void {
    const ctx = this.doc.context;
    const annot = ctx.register(
      ctx.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [x, base - s.size * 0.3, x + s.width, base + s.size],
        Border: [0, 0, 0],
        A: {Type: 'Action', S: 'URI', URI: PDFString.of(url)},
      }),
    );
    this.page.node.addAnnot(annot);
  }

  private text(
    runs: Run[],
    x: number,
    width: number,
    size: number,
    color: RGB,
    bold = false,
  ) {
    for (const l of this.lines(runs, width, size, color, bold))
      this.drawLine(l, x);
  }

  private async image(
    src: string,
    alt: string,
    x: number,
    width: number,
    color: RGB,
  ) {
    let img = this.images.get(src);
    if (img === undefined) {
      const s = this.sources.get(src);
      try {
        img = s
          ? s.mime === 'image/png'
            ? await this.doc.embedPng(s.data)
            : await this.doc.embedJpg(s.data)
          : null;
      } catch {
        img = null;
      }
      this.images.set(src, img);
    }
    if (!img) {
      this.text(
        [{text: `[Image${alt ? `: ${alt}` : ''}]`, italic: true}],
        x,
        width,
        BODY,
        color,
      );
      return;
    }
    // Pixels at 96 per inch, shrunk to the column and to one page.
    let w = img.width * 0.75;
    let h = img.height * 0.75;
    const k = Math.min(1, width / w, (PAGE_H - 2 * MARGIN) / h);
    w *= k;
    h *= k;
    this.ensure(h);
    this.page.drawImage(img, {x, y: this.y - h, width: w, height: h});
    this.y -= h;
  }

  async blocks(
    bs: Block[],
    x: number,
    width: number,
    color: RGB,
    tight = false,
    level = 0,
  ): Promise<void> {
    for (const [i, b] of bs.entries()) {
      const after = tight ? 2 : 7;
      switch (b.type) {
        case 'heading': {
          const size = HEADING_SIZES[b.level - 1] ?? BODY;
          if (i || !tight) this.gap(size * 0.6);
          // A heading isn't left alone at the bottom of a page.
          this.ensure(size * LEADING + BODY * LEADING * 2);
          this.text(b.runs, x, width, size, color, true);
          this.y -= 4;
          break;
        }
        case 'paragraph':
          this.text(b.runs, x, width, BODY, color);
          this.gap(after);
          break;
        case 'code': {
          const lh = CODE * 1.35;
          const pad = 6;
          const src = b.text.replace(/\n$/, '').split('\n');
          this.ensure(lh + pad * 2);
          this.page.drawRectangle({
            x,
            y: this.y - pad,
            width,
            height: pad,
            color: CODE_BG,
          });
          this.y -= pad;
          for (const raw of src) {
            const ls = this.lines(
              [{text: raw, code: true}],
              width - pad * 2,
              CODE,
              color,
              false,
              true,
            );
            for (const l of ls) {
              this.ensure(lh);
              this.page.drawRectangle({
                x,
                y: this.y - lh,
                width,
                height: lh,
                color: CODE_BG,
              });
              this.drawLine(
                {...l, segs: l.segs.map(s => ({...s, code: false}))},
                x + pad,
                lh,
              );
            }
          }
          this.page.drawRectangle({
            x,
            y: this.y - pad,
            width,
            height: pad,
            color: CODE_BG,
          });
          this.y -= pad;
          this.gap(after + 2);
          break;
        }
        case 'rule':
          this.ensure(16);
          this.page.drawLine({
            start: {x, y: this.y - 8},
            end: {x: x + width, y: this.y - 8},
            thickness: 0.75,
            color: RULE,
          });
          this.y -= 16;
          break;
        case 'image':
          await this.image(b.src, b.alt, x, width, color);
          this.gap(after);
          break;
        case 'quote': {
          const q = {x, top: this.y};
          this.quotes.push(q);
          await this.blocks(
            b.blocks,
            x + QUOTE_INDENT,
            width - QUOTE_INDENT,
            MUTED,
            tight,
            level,
          );
          this.quotes.pop();
          this.bar(q.x, q.top, this.y + (tight ? 2 : 7));
          break;
        }
        case 'list': {
          const lh = BODY * LEADING;
          for (const [n, item] of b.items.entries()) {
            this.ensure(lh);
            const mid = this.y - lh / 2;
            if (item.checked !== null) {
              const s = 8.5;
              this.page.drawRectangle({
                x: x + 4,
                y: mid - s / 2,
                width: s,
                height: s,
                borderColor: color,
                borderWidth: 0.8,
                color: item.checked ? color : undefined,
              });
              if (item.checked) {
                const w = rgb(1, 1, 1);
                this.page.drawLine({
                  start: {x: x + 5.8, y: mid},
                  end: {x: x + 7.8, y: mid - 2},
                  thickness: 1.2,
                  color: w,
                });
                this.page.drawLine({
                  start: {x: x + 7.8, y: mid - 2},
                  end: {x: x + 11, y: mid + 2.4},
                  thickness: 1.2,
                  color: w,
                });
              }
            } else if (b.ordered) {
              const label = `${b.start + n}.`;
              const lw = this.f.regular.widthOfTextAtSize(label, BODY);
              this.page.drawText(label, {
                x: x + LIST_INDENT - 5 - lw,
                y: mid - BODY * 0.33,
                size: BODY,
                font: this.f.regular,
                color,
              });
            } else {
              this.page.drawCircle({
                x: x + 9,
                y: mid + 0.5,
                size: 2.2,
                color: level % 2 ? undefined : color,
                borderColor: color,
                borderWidth: level % 2 ? 0.8 : 0,
              });
            }
            await this.blocks(
              item.blocks,
              x + LIST_INDENT,
              width - LIST_INDENT,
              color,
              true,
              level + 1,
            );
          }
          if (!tight) this.gap(after);
          break;
        }
      }
    }
  }
}

export async function toPdf(
  title: string,
  bs: Block[],
  images: Map<string, ExportImage | null>,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title || 'Untitled');
  doc.setCreator('Super Pages');
  doc.setProducer('Super Pages');
  const fonts: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
    boldItalic: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    mono: await doc.embedFont(StandardFonts.Courier),
    monoBold: await doc.embedFont(StandardFonts.CourierBold),
  };
  const layout = new Layout(doc, fonts, images);
  await layout.blocks(bs, MARGIN, TEXT_W, INK);
  return doc.save();
}

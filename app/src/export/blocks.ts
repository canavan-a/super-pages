// A page's markdown as a short list of blocks, for the exports (pdf.ts,
// docx.ts) to lay out. It covers what the editor writes: headings,
// paragraphs with bold, italic, struck-through, code and links, bulleted,
// numbered and check lists (nested), quotes, code blocks, dividers and
// images. Anything else comes through as plain text.
import {marked, Token, Tokens} from 'marked';

import {decodeEntities} from '../crypto';

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string;
  /** A line break inside the paragraph (text is ''). */
  br?: boolean;
}

export interface ListItem {
  /** null for an ordinary item, else whether it's ticked. */
  checked: boolean | null;
  blocks: Block[];
}

export type Block =
  | {type: 'heading'; level: number; runs: Run[]}
  | {type: 'paragraph'; runs: Run[]}
  | {type: 'list'; ordered: boolean; start: number; items: ListItem[]}
  | {type: 'quote'; blocks: Block[]}
  | {type: 'code'; text: string}
  | {type: 'rule'}
  | {type: 'image'; src: string; alt: string};

type Style = Omit<Run, 'text' | 'br'>;

/** Soft line breaks read as spaces; &nbsp; and friends as what they are. */
const clean = (s: string) => decodeEntities(s).replace(/\n/g, ' ');

function inline(tokens: Token[] | undefined, style: Style, out: Run[]): void {
  for (const t of tokens ?? []) {
    switch (t.type) {
      case 'strong':
        inline(t.tokens, {...style, bold: true}, out);
        break;
      case 'em':
        inline(t.tokens, {...style, italic: true}, out);
        break;
      case 'del':
        inline(t.tokens, {...style, strike: true}, out);
        break;
      case 'codespan':
        out.push({...style, code: true, text: decodeEntities(t.text)});
        break;
      case 'link':
        inline(t.tokens, {...style, link: (t as Tokens.Link).href}, out);
        break;
      case 'br':
        out.push({text: '', br: true});
        break;
      case 'image':
        // Images are blocks of their own; one left inline keeps its words.
        if (t.text) out.push({...style, text: clean(t.text)});
        break;
      case 'text':
      case 'escape':
      case 'html':
        if ('tokens' in t && t.tokens?.length) inline(t.tokens, style, out);
        else out.push({...style, text: clean(t.text ?? '')});
        break;
      default:
        if ('text' in t && typeof t.text === 'string')
          out.push({...style, text: clean(t.text)});
    }
  }
}

const runsOf = (tokens: Token[] | undefined): Run[] => {
  const out: Run[] = [];
  inline(tokens, {}, out);
  return out;
};

/**
 * A paragraph, split around its images: the editor writes each image as a
 * paragraph of its own, but one between words still comes out in order.
 */
function paragraph(tokens: Token[] | undefined, out: Block[]): void {
  let pending: Token[] = [];
  const flush = () => {
    const runs = runsOf(pending);
    pending = [];
    if (runs.some(r => r.br || r.text.trim()))
      out.push({type: 'paragraph', runs});
  };
  for (const t of tokens ?? []) {
    if (t.type === 'image') {
      flush();
      out.push({
        type: 'image',
        src: (t as Tokens.Image).href,
        alt: t.text ?? '',
      });
    } else {
      pending.push(t);
    }
  }
  if (pending.length) {
    const runs = runsOf(pending);
    // The editor's empty paragraphs ("&nbsp;") stay, as blank lines.
    out.push({type: 'paragraph', runs});
  }
}

function blocks(tokens: Token[] | undefined): Block[] {
  const out: Block[] = [];
  for (const t of tokens ?? []) {
    switch (t.type) {
      case 'heading':
        out.push({
          type: 'heading',
          level: Math.min(Math.max((t as Tokens.Heading).depth, 1), 6),
          runs: runsOf(t.tokens),
        });
        break;
      case 'paragraph':
        paragraph(t.tokens, out);
        break;
      case 'text':
        // A tight list item's text.
        paragraph('tokens' in t && t.tokens ? t.tokens : [t], out);
        break;
      case 'list': {
        const l = t as Tokens.List;
        out.push({
          type: 'list',
          ordered: l.ordered,
          start: typeof l.start === 'number' ? l.start : 1,
          items: l.items.map(i => ({
            checked: i.task ? !!i.checked : null,
            blocks: blocks(i.tokens.filter(x => x.type !== 'checkbox')),
          })),
        });
        break;
      }
      case 'blockquote':
        out.push({type: 'quote', blocks: blocks(t.tokens)});
        break;
      case 'code':
        out.push({type: 'code', text: (t as Tokens.Code).text});
        break;
      case 'hr':
        out.push({type: 'rule'});
        break;
      case 'space':
      case 'def':
        break;
      case 'table': {
        // The editor doesn't make tables; a pasted one reads as its rows.
        const tb = t as Tokens.Table;
        for (const row of [tb.header, ...tb.rows]) {
          const runs: Run[] = [];
          row.forEach((cell, i) => {
            if (i) runs.push({text: '  |  '});
            runs.push(...runsOf(cell.tokens));
          });
          out.push({type: 'paragraph', runs});
        }
        break;
      }
      default:
        if ('text' in t && typeof t.text === 'string' && t.text.trim())
          out.push({type: 'paragraph', runs: [{text: clean(t.text)}]});
    }
  }
  return out;
}

/** The page as blocks, its title (kept apart from the text) first. */
export function toBlocks(title: string, markdown: string): Block[] {
  const body = blocks(marked.lexer(markdown, {gfm: true}));
  const t = title.trim();
  return t ? [{type: 'heading', level: 1, runs: [{text: t}]}, ...body] : body;
}

/** Every image in the blocks, in order, for loading ahead. */
export function imagesIn(bs: Block[]): string[] {
  const out: string[] = [];
  const walk = (list: Block[]) => {
    for (const b of list) {
      if (b.type === 'image') out.push(b.src);
      else if (b.type === 'quote') walk(b.blocks);
      else if (b.type === 'list') b.items.forEach(i => walk(i.blocks));
    }
  };
  walk(bs);
  return out;
}

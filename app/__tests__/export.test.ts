import {strFromU8, unzipSync} from 'fflate';
import {PDFDocument} from 'pdf-lib';
import * as Y from 'yjs';

import {b64} from '../src/crypto';
import {imagesIn, toBlocks} from '../src/export/blocks';
import {canvasSvg} from '../src/editor/canvasSvg';
import {toDocx} from '../src/export/docx';
import {ExportImage, imageSize, loadImages} from '../src/export/images';
import {fileName, formatsFor} from '../src/export';
import {toPdf} from '../src/export/pdf';

const IMG =
  'sp-img:AAAAAAAAAAAAAAAAAAAAAA#BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

// What the editor writes for a page using everything its toolbar has.
const MD = `# Plans

Some **bold**, *italic*, ~~gone~~, \`code\` and a [link](https://example.com) & more.
line two

&nbsp;

- [ ] todo
- [x] done
  - nested

1. one
2. two

> quoted

\`\`\`
let a = 1;
\`\`\`

---

![a cat](${IMG})
`;

// A 1x1 PNG.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  c => c.charCodeAt(0),
);

test('a page reads as blocks, title first', () => {
  const bs = toBlocks('My page', MD);
  expect(bs[0]).toEqual({type: 'heading', level: 1, runs: [{text: 'My page'}]});
  expect(bs.map(b => b.type)).toEqual([
    'heading',
    'heading',
    'paragraph',
    'paragraph',
    'list',
    'list',
    'quote',
    'code',
    'rule',
    'image',
  ]);
  const p = bs[2];
  if (p.type !== 'paragraph') throw new Error();
  expect(p.runs).toContainEqual({text: 'bold', bold: true});
  expect(p.runs).toContainEqual({text: 'gone', strike: true});
  expect(p.runs).toContainEqual({text: 'code', code: true});
  expect(p.runs).toContainEqual({text: 'link', link: 'https://example.com'});
  // Entities decoded, soft breaks as spaces.
  expect(p.runs.map(r => r.text).join('')).toContain(' & more. line two');
  const tasks = bs[4];
  if (tasks.type !== 'list') throw new Error();
  expect(tasks.items.map(i => i.checked)).toEqual([false, true]);
  expect(tasks.items[1].blocks[1].type).toBe('list');
  expect(imagesIn(bs)).toEqual([IMG]);
});

test('an untitled page has no title heading', () => {
  expect(toBlocks('  ', 'hello')[0].type).toBe('paragraph');
});

test('PNG and JPEG sizes come from their headers', () => {
  expect(imageSize(PNG)).toEqual({mime: 'image/png', width: 1, height: 1});
  const jpeg = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 3,
    0, 0, 0, 0,
  ]);
  expect(imageSize(jpeg)).toEqual({mime: 'image/jpeg', width: 40, height: 30});
  expect(imageSize(Uint8Array.from([1, 2, 3]))).toBeNull();
});

test('images that are not PNG or JPEG are redrawn, and missing ones skipped', async () => {
  const webp = 'data:image/webp;base64,UklGRgAAAABXRUJQ';
  const rasterize = jest.fn(async () => ({
    base64: btoa(String.fromCharCode(...PNG)),
    width: 1,
    height: 1,
  }));
  const m = await loadImages(
    ['a', 'b', 'c'],
    async url => {
      if (url === 'a')
        return `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`;
      if (url === 'b') return webp;
      throw new Error('gone');
    },
    rasterize,
  );
  expect(m.get('a')?.mime).toBe('image/png');
  expect(m.get('b')?.width).toBe(1);
  expect(rasterize).toHaveBeenCalledTimes(1);
  expect(m.get('c')).toBeNull();
});

const images = new Map<string, ExportImage | null>([
  [IMG, {mime: 'image/png', data: PNG, width: 800, height: 600}],
]);

test('a page exports as a Word document', () => {
  const zip = unzipSync(toDocx('My <page>', toBlocks('My <page>', MD), images));
  expect(Object.keys(zip)).toEqual(
    expect.arrayContaining([
      '[Content_Types].xml',
      'word/document.xml',
      'word/styles.xml',
      'word/numbering.xml',
      'word/media/image1.png',
    ]),
  );
  const doc = strFromU8(zip['word/document.xml']);
  expect(doc).toContain('<w:pStyle w:val="Heading1"/>');
  expect(doc).toContain('My &lt;page&gt;');
  expect(doc).toContain('<w:b/>');
  expect(doc).toContain('<w:hyperlink');
  expect(doc).toContain('☒');
  expect(doc).toContain('<w:numPr>');
  expect(doc).toContain('<wp:inline');
  const rels = strFromU8(zip['word/_rels/document.xml.rels']);
  expect(rels).toContain('https://example.com');
  expect(rels).toContain('media/image1.png');
});

test('a page exports as a PDF, and characters it can’t print become ?', async () => {
  const long = Array.from(
    {length: 120},
    (_, i) => `Paragraph ${i} 🙂 日本`,
  ).join('\n\n');
  const bytes = await toPdf('My page', toBlocks('My page', MD + long), images);
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getTitle()).toBe('My page');
  expect(pdf.getPageCount()).toBeGreaterThan(1);
});

test('a canvas exports as an SVG, erasers masking what is under them', () => {
  const ydoc = new Y.Doc();
  const strokes = ydoc.getArray<Y.Map<unknown>>('strokes');
  const stroke = (c: string, p: number[], e = false) => {
    const m = new Y.Map<unknown>();
    m.set('c', c);
    m.set('w', 6);
    m.set('e', e);
    const ys = new Y.Array<number>();
    ys.push(p);
    m.set('p', ys);
    return m;
  };
  strokes.push([
    stroke('ink', [10, 10, 20, 20, 30, 10]),
    stroke('#e5484d', [50, 50]),
    stroke('ink', [0, 0, 100, 100], true),
    stroke('<script>', [5, 5, 6, 6]),
  ]);
  const svg = canvasSvg(b64(Y.encodeStateAsUpdate(ydoc)));
  expect(svg).toContain('viewBox="0 0 1000 1400"');
  expect(svg).toContain('<path d="M10 10Q20 20 25 15L30 10"');
  expect(svg).toContain('<circle cx="50" cy="50" r="3" fill="#e5484d"/>');
  expect(svg).toContain('<mask id="e0"');
  expect(svg).toContain('stroke-width="18"');
  // Ink and anything that isn't a color draw near-black.
  expect(svg).not.toContain('<script>');
  expect(svg.match(/#1a1a1a/g)).toHaveLength(2);
  expect(canvasSvg('')).toContain('<svg');
});

test('formats and file names', () => {
  expect(formatsFor('page')).toEqual(['pdf', 'docx']);
  expect(formatsFor('canvas')).toEqual(['png', 'jpg', 'svg']);
  expect(fileName('Q3: plans / ideas?', 'pdf')).toBe('Q3 plans ideas.pdf');
  expect(fileName('  ', 'png')).toBe('Untitled.png');
});

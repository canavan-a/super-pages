import * as Y from 'yjs';

import {
  DECK_BREAK,
  decodeBody,
  encodeBody,
  makeHead,
  newDocKey,
  openHead,
  sealHead,
} from '../src/crypto';
import {
  addSlideAfter,
  deleteItem,
  deleteSlide,
  duplicateSlide,
  fragmentHtml,
  fragmentText,
  itemsOf,
  makeImageItem,
  moveSlide,
  OUTLINE_BREAK,
  outline,
  readItem,
  readItems,
  restackItem,
  seedDeck,
  setSlideTheme,
  Slide,
  slideId,
  slidesOf,
  slideTheme,
  snapCenter,
  TextItem,
} from '../src/editor/deck/model';
import {THEMES, themeById} from '../src/editor/deck/themes';

const fresh = () => {
  const d = new Y.Doc();
  Y.applyUpdate(d, seedDeck());
  return d;
};
const ids = (d: Y.Doc) => slidesOf(d).toArray().map(slideId);
const slide = (d: Y.Doc, i: number) => slidesOf(d).get(i) as Slide;

/** Types into a text box the way the editor's ProseMirror binding stores it. */
function type(item: TextItem, paras: {text: string; bold?: boolean}[][]) {
  const f = item.content;
  f.doc!.transact(() => {
    for (const runs of paras) {
      const p = new Y.XmlElement('paragraph');
      const t = new Y.XmlText();
      p.insert(0, [t]);
      f.push([p]);
      let at = 0;
      for (const r of runs) {
        t.insert(at, r.text, r.bold ? {bold: {}} : {});
        at += r.text.length;
      }
    }
  });
}

test('a new deck is one cover slide in Paper, the same from every tab', () => {
  expect(seedDeck()).toEqual(seedDeck());
  const a = fresh();
  const b = fresh();
  // Two tabs that each seeded it merge into one slide, not two.
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  expect(slidesOf(a).length).toBe(1);
  const s = slide(a, 0);
  expect(slideTheme(s).id).toBe('paper');
  const items = readItems(s);
  expect(items.map(i => i.type === 'text' && i.role)).toEqual([
    'title',
    'body',
  ]);
  expect(items.map(i => i.type === 'text' && i.align)).toEqual([
    'center',
    'center',
  ]);
});

test('+ slide goes after the current one, in its theme, with empty boxes', () => {
  const d = fresh();
  setSlideTheme(d, [slide(d, 0)], themeById('ocean'));
  const second = addSlideAfter(d, 0);
  const third = addSlideAfter(d, 0);
  expect(ids(d)).toEqual(['first', third, second]);
  const s = slide(d, 1);
  expect(slideTheme(s).id).toBe('ocean');
  const [title, body] = readItems(s) as TextItem[];
  expect([title.role, body.role]).toEqual(['title', 'body']);
  // The content layout, not the cover.
  expect(title.y).toBe(THEMES[3].content.title.y);
  expect(fragmentText(title.content)).toBe('');
});

test('slides duplicate, move and delete; the last one stays', () => {
  const d = fresh();
  const [title] = readItems(slide(d, 0)) as TextItem[];
  type(title, [[{text: 'Hello'}]]);
  const copy = duplicateSlide(d, 0)!;
  expect(ids(d)).toEqual(['first', copy]);
  const copied = readItems(slide(d, 1))[0] as TextItem;
  expect(fragmentText(copied.content)).toBe('Hello');
  expect(copied.id).not.toBe(title.id);
  expect(readItems(slide(d, 1))[1].id).not.toBe('first-body');
  // A copy, not the same text: editing one leaves the other.
  type(copied, [[{text: 'Again'}]]);
  expect(fragmentText(title.content)).toBe('Hello');
  moveSlide(d, 1, 0);
  expect(ids(d)).toEqual([copy, 'first']);
  expect(deleteSlide(d, 0)).toBe(true);
  expect(deleteSlide(d, 0)).toBe(false);
  expect(ids(d)).toEqual(['first']);
});

test('items restack and delete', () => {
  const d = fresh();
  const s = slide(d, 0);
  const img = makeImageItem('sp-img:x#y', 'cat', {x: 1, y: 2, w: 300, h: 200});
  d.transact(() => itemsOf(s)!.push([img]));
  const id = String(img.get('id'));
  restackItem(d, s, id, false);
  expect(readItems(s)[0]).toMatchObject({
    type: 'image',
    id,
    src: 'sp-img:x#y',
    alt: 'cat',
  });
  restackItem(d, s, id, true);
  expect(readItems(s)[2].id).toBe(id);
  deleteItem(d, s, id);
  expect(readItems(s).map(i => i.type)).toEqual(['text', 'text']);
});

test('what another app wrote is read safely', () => {
  const d = new Y.Doc();
  const s = new Y.Map<unknown>();
  slidesOf(d).push([s]);
  s.set('theme', 'nope');
  const bad = new Y.Map<unknown>();
  s.set('items', Y.Array.from([bad, 'junk' as unknown as Y.Map<unknown>]));
  bad.set('type', 'image');
  bad.set('src', 'sp-img:a#b');
  bad.set('x', 1e9);
  bad.set('w', -5);
  bad.set('h', 'tall');
  expect(slideTheme(s).id).toBe('paper');
  const it = readItem(bad)!;
  expect(it.w).toBe(40);
  expect(it.h).toBe(200);
  expect(it.x).toBeLessThan(1600);
  expect(readItems(s)).toHaveLength(1);
  const noText = new Y.Map<unknown>();
  s.set('x', noText);
  noText.set('type', 'text');
  expect(readItem(noText)).toBeNull();
});

test('text boxes draw as escaped HTML and read as plain text', () => {
  const d = fresh();
  const [title, body] = readItems(slide(d, 0)) as TextItem[];
  type(title, [[{text: 'Big '}, {text: '<news>', bold: true}]]);
  type(body, [[{text: 'one'}], [], [{text: 'two'}]]);
  expect(fragmentHtml(title.content)).toBe(
    '<p>Big <strong>&lt;news&gt;</strong></p>',
  );
  expect(fragmentHtml(body.content)).toBe('<p>one</p><p><br></p><p>two</p>');
  expect(fragmentText(body.content)).toBe('one\ntwo');
  addSlideAfter(d, 0);
  const [t2] = readItems(slide(d, 1)) as TextItem[];
  type(t2, [[{text: 'Second'}]]);
  expect(outline(d)).toBe(`Big <news>\none\ntwo${OUTLINE_BREAK}Second`);
});

test('a deck is stored as its state and outline, and its head counts slides', () => {
  expect(OUTLINE_BREAK).toBe(DECK_BREAK);
  const body = encodeBody({markdown: 'Hi', y: 'abc', kind: 'deck'});
  expect(decodeBody(body)).toEqual({markdown: 'Hi', y: 'abc', kind: 'deck'});
  const head = makeHead(
    'Talk',
    `Intro\nmore${DECK_BREAK}Two${DECK_BREAK}`,
    'deck',
  );
  expect(head).toEqual({
    title: 'Talk',
    snippet: 'Intro\nmore',
    kind: 'deck',
    slides: 3,
  });
  const key = newDocKey();
  expect(openHead(key, 'doc', 1, sealHead(key, 'doc', 1, head))).toEqual(head);
  // Older apps' kinds still read as before.
  expect(
    decodeBody(encodeBody({markdown: '', y: 'q', kind: 'canvas'})).kind,
  ).toBe('canvas');
  expect(
    decodeBody(encodeBody({markdown: '# x', y: 'q'})).kind,
  ).toBeUndefined();
});

test('a moved box snaps its centre to the slide and other boxes', () => {
  // Near the slide's centre on both axes: snaps to both.
  expect(snapCenter({x: 503, y: 347, w: 600, h: 200}, [], 8)).toEqual({
    x: 500,
    y: 350,
    guides: [
      {axis: 'x', at: 800},
      {axis: 'y', at: 450},
    ],
  });
  // Too far: stays put.
  expect(snapCenter({x: 520, y: 100, w: 600, h: 200}, [], 8)).toEqual({
    x: 520,
    y: 100,
    guides: [],
  });
  // To another box's centre line, the nearer target winning.
  const other = {x: 100, y: 600, w: 200, h: 100}; // centre (200, 650)
  expect(snapCenter({x: 154, y: 0, w: 100, h: 40}, [other], 8)).toEqual({
    x: 150,
    y: 0,
    guides: [{axis: 'x', at: 200}],
  });
});

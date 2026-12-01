// A page as a Word document (.docx): the blocks from blocks.ts written out as
// WordprocessingML and zipped. Headings use Word's own heading styles (so
// they show in its navigation pane), lists its numbering, and images are
// embedded at their own size, shrunk to fit the page.
import {strToU8, zipSync} from 'fflate';

import type {Block, Run} from './blocks';
import type {ExportImage} from './images';

/** The text column of a Letter page with 1" margins, in EMUs. */
const TEXT_WIDTH_EMU = 6.5 * 914400;
/** How tall an image may be, so it fits on a page: 9", in EMUs. */
const MAX_IMAGE_EMU = 8.5 * 914400;
/** EMUs per CSS pixel (96 per inch). */
const EMU_PER_PX = 9525;
/** Twips (1/20 pt) each list level or quote indents by. */
const INDENT = 360;

// XML 1.0 can't hold most control characters at all, even escaped.
// eslint-disable-next-line no-control-regex
const BAD_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;
const esc = (s: string) =>
  s
    .replace(BAD_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

interface Ctx {
  /** Twips to indent by (quotes, and list items' later paragraphs). */
  indent: number;
  quote: boolean;
}

class Writer {
  body: string[] = [];
  rels: string[] = [];
  media: Record<string, Uint8Array> = {};
  nums: string[] = [];
  private nextRel = 10;
  private nextImage = 1;
  private nextNum = 1;

  constructor(private images: Map<string, ExportImage | null>) {}

  rel(type: string, target: string, external = false): string {
    const id = `rId${this.nextRel++}`;
    this.rels.push(
      `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${esc(
        target,
      )}"${external ? ' TargetMode="External"' : ''}/>`,
    );
    return id;
  }

  /** A numbering instance: each list restarts its own count. */
  num(ordered: boolean, start: number): number {
    const id = this.nextNum++;
    this.nums.push(
      `<w:num w:numId="${id}"><w:abstractNumId w:val="${ordered ? 1 : 0}"/>${
        ordered
          ? `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride>`
          : ''
      }</w:num>`,
    );
    return id;
  }

  runs(runs: Run[]): string {
    let out = '';
    for (const r of runs) {
      if (r.br) {
        out += '<w:r><w:br/></w:r>';
        continue;
      }
      if (!r.text) continue;
      const props =
        (r.link ? '<w:rStyle w:val="Hyperlink"/>' : '') +
        (r.code
          ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>'
          : '') +
        (r.bold ? '<w:b/>' : '') +
        (r.italic ? '<w:i/>' : '') +
        (r.strike ? '<w:strike/>' : '') +
        (r.code ? '<w:shd w:val="clear" w:color="auto" w:fill="F0F0F0"/>' : '');
      // Tabs are their own element in a run.
      const parts = r.text.split('\t');
      const body = parts
        .map(p => `<w:t xml:space="preserve">${esc(p)}</w:t>`)
        .join('<w:tab/>');
      const run = `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${body}</w:r>`;
      out +=
        r.link && /^(https?:|mailto:)/i.test(r.link)
          ? `<w:hyperlink r:id="${this.rel(
              'hyperlink',
              r.link,
              true,
            )}">${run}</w:hyperlink>`
          : run;
    }
    return out;
  }

  para(content: string, ctx: Ctx, extra = '', style = ''): void {
    const ind = ctx.indent ? `<w:ind w:left="${ctx.indent}"/>` : '';
    const bar = ctx.quote
      ? '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="C8C8C8"/></w:pBdr>'
      : '';
    const st = style ? `<w:pStyle w:val="${style}"/>` : '';
    this.body.push(
      `<w:p><w:pPr>${st}${extra}${bar}${ind}</w:pPr>${content}</w:p>`,
    );
  }

  image(src: string, alt: string, ctx: Ctx): void {
    const img = this.images.get(src);
    if (!img) {
      this.para(
        this.runs([{text: `[Image${alt ? `: ${alt}` : ''}]`, italic: true}]),
        ctx,
      );
      return;
    }
    const ext = img.mime === 'image/png' ? 'png' : 'jpeg';
    const name = `image${this.nextImage++}.${ext}`;
    this.media[`word/media/${name}`] = img.data;
    const rid = this.rel('image', `media/${name}`);
    let cx = img.width * EMU_PER_PX;
    let cy = img.height * EMU_PER_PX;
    const k = Math.min(
      1,
      (TEXT_WIDTH_EMU - ctx.indent * 635) / cx,
      MAX_IMAGE_EMU / cy,
    );
    cx = Math.round(cx * k);
    cy = Math.round(cy * k);
    const n = this.nextImage;
    const drawing = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}" descr="${esc(
      alt,
    )}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    this.para(drawing, ctx);
  }

  blocks(bs: Block[], ctx: Ctx, level = 0): void {
    for (const b of bs) {
      switch (b.type) {
        case 'heading':
          this.para(this.runs(b.runs), ctx, '', `Heading${b.level}`);
          break;
        case 'paragraph':
          this.para(this.runs(b.runs), ctx);
          break;
        case 'code':
          this.para(
            this.runs(
              b.text
                .split('\n')
                .flatMap((line, i) => [
                  ...(i ? [{text: '', br: true}] : []),
                  {text: line},
                ]),
            ),
            ctx,
            '',
            'CodeBlock',
          );
          break;
        case 'rule':
          this.para(
            '',
            ctx,
            '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFBFBF"/></w:pBdr>',
          );
          break;
        case 'image':
          this.image(b.src, b.alt, ctx);
          break;
        case 'quote':
          this.blocks(
            b.blocks,
            {indent: ctx.indent + INDENT, quote: true},
            level,
          );
          break;
        case 'list': {
          const lvl = Math.min(level, 8);
          const isTask = b.items.some(i => i.checked !== null);
          const numId = isTask ? 0 : this.num(b.ordered, b.start);
          // Where the text of this level's items starts.
          const textAt = ctx.indent + INDENT * (lvl + 1);
          for (const item of b.items) {
            const [first, ...rest] = item.blocks;
            const lead =
              item.checked === null
                ? ''
                : `<w:r><w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol"/></w:rPr><w:t xml:space="preserve">${
                    item.checked ? '☒' : '☐'
                  } </w:t></w:r>`;
            const numPr = isTask
              ? ''
              : `<w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${numId}"/></w:numPr>`;
            if (
              first &&
              (first.type === 'paragraph' || first.type === 'heading')
            ) {
              this.para(
                lead + this.runs(first.runs),
                {indent: isTask ? textAt : 0, quote: ctx.quote},
                numPr,
              );
            } else {
              this.para(
                lead,
                {indent: isTask ? textAt : 0, quote: ctx.quote},
                numPr,
              );
              if (first) rest.unshift(first);
            }
            for (const r of rest) {
              if (r.type === 'list') this.blocks([r], ctx, level + 1);
              else this.blocks([r], {indent: textAt, quote: ctx.quote}, level);
            }
          }
          break;
        }
      }
    }
  }
}

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

const HEADING_SIZES = [32, 26, 22, 20, 18, 18]; // half-points

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${HEADING_SIZES.map(
  (sz, i) =>
    `<w:style w:type="paragraph" w:styleId="Heading${
      i + 1
    }"><w:name w:val="heading ${
      i + 1
    }"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${
      i ? 200 : 240
    }" w:after="80"/><w:outlineLvl w:val="${i}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`,
).join('\n')}
<w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F3F3F3"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>
</w:styles>`;

const level = (i: number, fmt: string, text: string) =>
  `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${
    INDENT * (i + 1)
  }" w:hanging="${INDENT}"/></w:pPr></w:lvl>`;
const BULLETS = ['•', '◦', '▪'];
const NUM_FMTS = ['decimal', 'lowerLetter', 'lowerRoman'];

const numbering = (
  nums: string[],
) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="0">${Array.from({length: 9}, (_, i) =>
  level(i, 'bullet', BULLETS[i % 3]),
).join('')}</w:abstractNum>
<w:abstractNum w:abstractNumId="1">${Array.from({length: 9}, (_, i) =>
  level(i, NUM_FMTS[i % 3], `%${i + 1}.`),
).join('')}</w:abstractNum>
${nums.join('\n')}
</w:numbering>`;

export function toDocx(
  title: string,
  bs: Block[],
  images: Map<string, ExportImage | null>,
): Uint8Array {
  const w = new Writer(images);
  w.blocks(bs, {indent: 0, quote: false});
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${NS}><w:body>${w.body.join(
    '',
  )}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
${w.rels.join('\n')}
</Relationships>`;
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml':
      strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Default Extension="jpeg" ContentType="image/jpeg"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`),
    '_rels/.rels':
      strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`),
    'docProps/core.xml':
      strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(
        title,
      )}</dc:title></cp:coreProperties>`),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(STYLES),
    'word/numbering.xml': strToU8(numbering(w.nums)),
    'word/_rels/document.xml.rels': strToU8(rels),
    ...w.media,
  };
  return zipSync(files);
}

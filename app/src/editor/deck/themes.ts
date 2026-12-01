// A deck's built-in themes. A slide names its theme by id; everything about
// how its text looks (font, size, weight, color) comes from the theme and the
// text box's role, so changing a slide's theme restyles all of it. Sizes are
// in slide units (a slide is 1600 x 900).

export type Role = 'title' | 'body';
export type Align = 'left' | 'center' | 'right';

export interface TextStyle {
  font: string;
  size: number;
  weight: number;
  color: string;
  lineHeight: number;
  letterSpacing?: string;
}

/** Where a new slide's box goes, and how its text is aligned. */
export interface BoxSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  align: Align;
}

export interface Layout {
  title: BoxSpec;
  body: BoxSpec;
}

export interface DeckTheme {
  id: string;
  name: string;
  /** Any CSS background: a color or a gradient. */
  background: string;
  title: TextStyle;
  body: TextStyle;
  /** List markers and the like. */
  accent: string;
  /** The first slide's boxes. */
  cover: Layout;
  /** Every later slide's boxes. */
  content: Layout;
}

// The font families, as fonts.ts declares them, each with system fallbacks
// for what the bundled (Latin) files don't cover.
export const FONTS = {
  sans: '"Deck Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  serif: '"Deck Fraunces", Georgia, "Noto Serif", "Times New Roman", serif',
  grotesk:
    '"Deck Space Grotesk", "Deck Inter", -apple-system, "Segoe UI", Roboto, sans-serif',
  mono: '"Deck JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, "Droid Sans Mono", monospace',
};

const CENTERED: Layout = {
  title: {x: 120, y: 260, w: 1360, h: 200, align: 'center'},
  body: {x: 200, y: 490, w: 1200, h: 150, align: 'center'},
};
const LEFT_COVER: Layout = {
  title: {x: 120, y: 330, w: 1360, h: 200, align: 'left'},
  body: {x: 120, y: 540, w: 1200, h: 150, align: 'left'},
};
const CONTENT: Layout = {
  title: {x: 100, y: 70, w: 1400, h: 140, align: 'left'},
  body: {x: 100, y: 240, w: 1400, h: 590, align: 'left'},
};

export const THEMES: DeckTheme[] = [
  {
    id: 'paper',
    name: 'Paper',
    background: '#ffffff',
    title: {
      font: FONTS.sans,
      size: 76,
      weight: 700,
      color: '#111827',
      lineHeight: 1.15,
      letterSpacing: '-0.02em',
    },
    body: {
      font: FONTS.sans,
      size: 38,
      weight: 400,
      color: '#374151',
      lineHeight: 1.45,
    },
    accent: '#2563eb',
    cover: CENTERED,
    content: CONTENT,
  },
  {
    id: 'midnight',
    name: 'Midnight',
    background: '#0b1020',
    title: {
      font: FONTS.sans,
      size: 76,
      weight: 700,
      color: '#f8fafc',
      lineHeight: 1.15,
      letterSpacing: '-0.02em',
    },
    body: {
      font: FONTS.sans,
      size: 38,
      weight: 400,
      color: '#cbd5e1',
      lineHeight: 1.45,
    },
    accent: '#60a5fa',
    cover: CENTERED,
    content: CONTENT,
  },
  {
    id: 'classic',
    name: 'Classic',
    background: '#f7f1e3',
    title: {
      font: FONTS.serif,
      size: 82,
      weight: 600,
      color: '#2b2118',
      lineHeight: 1.12,
    },
    body: {
      font: FONTS.serif,
      size: 38,
      weight: 400,
      color: '#4a3f35',
      lineHeight: 1.5,
    },
    accent: '#9c3d22',
    cover: CENTERED,
    content: CONTENT,
  },
  {
    id: 'ocean',
    name: 'Ocean',
    background: 'linear-gradient(135deg, #0b3d91 0%, #0e7490 100%)',
    title: {
      font: FONTS.grotesk,
      size: 80,
      weight: 700,
      color: '#ffffff',
      lineHeight: 1.1,
      letterSpacing: '-0.01em',
    },
    body: {
      font: FONTS.grotesk,
      size: 38,
      weight: 400,
      color: '#e0f2fe',
      lineHeight: 1.45,
    },
    accent: '#67e8f9',
    cover: LEFT_COVER,
    content: CONTENT,
  },
  {
    id: 'sunset',
    name: 'Sunset',
    background:
      'linear-gradient(135deg, #ff7a59 0%, #ff3d77 55%, #7b2ff7 100%)',
    title: {
      font: FONTS.serif,
      size: 86,
      weight: 800,
      color: '#ffffff',
      lineHeight: 1.08,
    },
    body: {
      font: FONTS.sans,
      size: 38,
      weight: 500,
      color: '#fff6f0',
      lineHeight: 1.45,
    },
    accent: '#ffe08a',
    cover: CENTERED,
    content: CONTENT,
  },
  {
    id: 'terminal',
    name: 'Terminal',
    background: '#0d1117',
    title: {
      font: FONTS.mono,
      size: 64,
      weight: 700,
      color: '#7ee787',
      lineHeight: 1.2,
    },
    body: {
      font: FONTS.mono,
      size: 34,
      weight: 400,
      color: '#c9d1d9',
      lineHeight: 1.5,
    },
    accent: '#7ee787',
    cover: LEFT_COVER,
    content: CONTENT,
  },
];

export const DEFAULT_THEME = THEMES[0];

/** The theme a slide names, or the default for one this app doesn't know. */
export function themeById(id: unknown): DeckTheme {
  return THEMES.find(t => t.id === id) ?? DEFAULT_THEME;
}

// The fonts decks' themes use, from their Fontsource npm packages (SIL Open
// Font License), imported at build time: the web build serves each as a
// file, and the Android editor bundle (a library build) inlines them, since
// its WebView loads nothing from the network. Each is a variable font (all
// weights in one file) with Latin only; other scripts fall back to the
// system's fonts (see FONTS in themes.ts).
import fraunces from '@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2?url';
import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import mono from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';
import grotesk from '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2?url';

const face = (family: string, url: string, weights: string) =>
  `@font-face { font-family:"${family}"; font-style:normal; font-display:swap; font-weight:${weights};
  src:url("${url}") format("woff2-variations"), url("${url}") format("woff2"); }`;

export const FONT_CSS = [
  face('Deck Inter', inter, '100 900'),
  face('Deck Fraunces', fraunces, '100 900'),
  face('Deck Space Grotesk', grotesk, '300 700'),
  face('Deck JetBrains Mono', mono, '100 800'),
].join('\n');

let added = false;

/**
 * Declares the fonts once per document. They go in the document's head, not
 * the editor's own style tag, so they stay loaded across remounts.
 */
export function addDeckFonts(): void {
  if (added || typeof document === 'undefined') return;
  added = true;
  const style = document.createElement('style');
  style.setAttribute('data-deck-fonts', '');
  style.textContent = FONT_CSS;
  document.head.appendChild(style);
}

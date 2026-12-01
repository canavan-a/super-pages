# Decks

A deck is the third kind of document, beside pages and canvases: slides of
text boxes and images, each slide in a theme. Like the others it's end-to-end
encrypted and edited live together, and it can be published.

## What's stored

A deck's body is `{"v":2,"md":<outline>,"y":<state>,"kind":"deck"}`. The
shared state (Yjs, `y`) is the deck; `md` is only an outline of its text
(each slide's text, slides apart by `\n\n---\n\n`) for whatever reads without
the editor. The head carries `kind: "deck"`, the first slide's text as its
snippet, and `slides`, the number of slides.

The shared state:

```
title:  Y.Text
slides: Y.Array<Y.Map>
  id:    string
  theme: string                 // a theme's id; an unknown one shows as Paper
  items: Y.Array<Y.Map>         // later in the list is drawn on top
    id, type: 'text' | 'image'
    x, y, w, h: number          // in slide units: a slide is 1600 x 900
    text:  role: 'title' | 'body', align: 'left' | 'center' | 'right',
           content: Y.XmlFragment   (paragraphs, bold, italic, lists)
    image: src (sp-img:, sealed like a page's images), alt
```

A text box's look (font, size, color) comes from its slide's theme and its
role, never from the box, so changing a slide's theme restyles all of it.

A new deck starts with one cover slide in Paper. That first state is built
the same way in every tab (fixed ids, fixed client id), so two people opening
a brand-new deck at once don't get two first slides.

## Themes

Built in (`app/src/editor/deck/themes.ts`): Paper, Midnight, Classic, Ocean,
Sunset and Terminal. Each sets the background, the title and body fonts,
sizes and colors, an accent, and where a new slide's title and body boxes go
(a cover layout for the first slide, a content layout after).

The fonts (Inter, Fraunces, Space Grotesk, JetBrains Mono: variable, Latin)
come from their Fontsource npm packages, imported at build time: the web
build serves them as files, and the Android editor bundle inlines them (the
WebView loads nothing from the network). Other scripts fall back to the
system's fonts.

## Editing

- A rail of slide previews on the left (a strip under the slide on a phone):
  tap to go to a slide; drag to reorder (desktop), or the current slide's
  menu: duplicate, move up or down, delete.
- **+ Slide** adds a slide after the current one, in the current slide's
  theme, with that theme's empty title and body boxes.
- **Text** adds a body text box, in the current slide's theme.
- **Image** (the header's image button) adds an image to the current slide.
- **Theme** opens every theme drawn with the current slide's content; tap one
  to use it, on this slide or (a checkbox) all of them.
- Tap a box to select it (drag to move, corners to resize, Delete to remove);
  tap it again, or double-click, to type in it.
- Who's where shows live: others' selected boxes are outlined in their
  color, the slides they're on are marked in the rail, and their text
  cursors show in a box being edited.

## Presenting

**Present** fills the screen with one slide at a time: arrow keys, space,
tap or swipe to move; Escape or × to leave. A published deck (`/p/…`) shows
the slides and the rail with Present as its only control, and it can't be
edited from there.

## Not yet

Exporting decks (PDF, PowerPoint), shapes, tables, animations and
transitions, speaker notes.

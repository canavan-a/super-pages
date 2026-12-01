// Typing in a deck's text box: a small TipTap editor bound to the box's own
// shared text (a Yjs fragment inside the deck), so two people can type in it
// at once, with each other's cursors. Only the box being typed in here has
// an editor; the rest are drawn (render.ts). Its formatting is kept to what
// render.ts draws: paragraphs, bold, italic, and lists.
import {Editor} from '@tiptap/core';
import {Collaboration} from '@tiptap/extension-collaboration';
import {CollaborationCaret} from '@tiptap/extension-collaboration-caret';
import {Placeholder} from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import type {Awareness} from 'y-protocols/awareness';
import type * as Y from 'yjs';

import type {EditorUser} from '../core';

export interface TextBoxOptions {
  el: HTMLElement;
  fragment: Y.XmlFragment;
  awareness: Awareness;
  user: EditorUser;
  placeholder: string;
  /** Something changed here: the selection, or the text. */
  onUpdate: () => void;
}

export function mountTextBox(o: TextBoxOptions): Editor {
  const editor = new Editor({
    element: o.el,
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        code: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        link: false,
        dropcursor: false,
        gapcursor: false,
        trailingNode: false,
        // Collaboration brings its own undo history.
        undoRedo: false,
      }),
      Collaboration.configure({fragment: o.fragment}),
      CollaborationCaret.configure({
        provider: {awareness: o.awareness},
        user: {name: o.user.name.slice(0, 60), color: o.user.color},
        render: user => {
          const caret = document.createElement('span');
          caret.className = 'sp-caret';
          caret.style.borderColor = user.color;
          const label = document.createElement('span');
          label.className = 'sp-caret-label';
          label.style.backgroundColor = user.color;
          label.textContent = user.name;
          caret.appendChild(label);
          return caret;
        },
      }),
      Placeholder.configure({placeholder: o.placeholder}),
    ],
    editorProps: {attributes: {spellcheck: 'true', 'aria-label': 'Text box'}},
    onUpdate: o.onUpdate,
    onSelectionUpdate: o.onUpdate,
  });
  return editor;
}

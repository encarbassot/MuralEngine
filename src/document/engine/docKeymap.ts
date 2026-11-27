/**
 * docKeymap.ts — Enter means "new block" on a document surface.
 *
 * In a plain markdown editor Enter is a line break and a paragraph ends where
 * you leave a blank line. On a document surface the paragraph is the unit the
 * host works with (segments.ts), so Enter at the end of one opens the next —
 * it writes the blank line for you — and Shift-Enter is the soft break.
 *
 * Lists, quotes and fences keep their own rules (markdownKeymap continues a
 * list item, a fence takes a plain newline): this binding declines there and
 * falls through. Install at the highest precedence, BEFORE markdownKeymap.
 */

import { EditorView, keymap, type KeyBinding } from '@codemirror/view'
import { Prec, type EditorState, type Extension } from '@codemirror/state'

const RE_LIST = /^\s*(?:[-*+]|\d+\.)\s/
const RE_QUOTE = /^\s*>/
const RE_FENCE = /^\s*(```|~~~)/

function inFence(state: EditorState, lineNumber: number): boolean {
  let open = false
  for (let n = 1; n <= lineNumber; n++) {
    if (RE_FENCE.test(state.doc.line(n).text)) open = !open
  }
  return open
}

/** Enter: a new block after this one, unless the line has its own rule. */
function enterNewBlock(view: EditorView): boolean {
  const { state } = view
  const sel = state.selection.main
  if (!sel.empty) return false
  const line = state.doc.lineAt(sel.head)
  if (RE_LIST.test(line.text) || RE_QUOTE.test(line.text)) return false
  if (RE_FENCE.test(line.text) || inFence(state, line.number)) return false
  if (line.text.trim() === '') return false

  // At the end: open a new block. In the middle: split, the tail becomes the
  // next block (its first half keeps the segment id — segments.ts).
  const insert = '\n\n'
  view.dispatch({
    changes: { from: sel.head, insert },
    selection: { anchor: sel.head + insert.length },
    scrollIntoView: true,
    userEvent: 'input',
  })
  return true
}

function softBreak(view: EditorView): boolean {
  const sel = view.state.selection.main
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: '\n' },
    selection: { anchor: sel.from + 1 },
    scrollIntoView: true,
    userEvent: 'input',
  })
  return true
}

export interface DocKeymapOptions {
  /** Backspace at position 0, or ArrowUp on the first line: leave upwards. */
  onExitTop?: () => void
}

export function docKeyBindings(opts: DocKeymapOptions = {}): KeyBinding[] {
  const exitTop = (view: EditorView, onlyAtStart: boolean): boolean => {
    if (!opts.onExitTop) return false
    const sel = view.state.selection.main
    if (!sel.empty) return false
    if (onlyAtStart ? sel.head !== 0 : view.state.doc.lineAt(sel.head).number !== 1) return false
    opts.onExitTop()
    return true
  }
  return [
    { key: 'Enter', run: enterNewBlock },
    { key: 'Shift-Enter', run: softBreak },
    { key: 'Backspace', run: (view) => exitTop(view, true) },
    { key: 'ArrowUp', run: (view) => exitTop(view, false) },
  ]
}

/** The extension, at the precedence the document surface needs. */
export function docKeymap(opts: DocKeymapOptions = {}): Extension {
  return Prec.highest(keymap.of(docKeyBindings(opts)))
}

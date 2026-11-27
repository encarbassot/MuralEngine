// @ts-nocheck — vendored from the mural.ink playground. Kept verbatim; its types
// are looser than this repo's strict config. Behavior validated at runtime.
import {
  EditorState,
  EditorSelection,
  Compartment,
  Prec,
  Transaction,
  type Extension,
} from '@codemirror/state'
import {
  EditorView,
  keymap,
  drawSelection,
  dropCursor,
  placeholder as cmPlaceholder,
  rectangularSelection,
} from '@codemirror/view'
import {
  history,
  defaultKeymap,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands'
import {
  selectNextOccurrence,
} from '@codemirror/search'
import { markdown } from '@codemirror/lang-markdown'
import { decoConfigCompartment, makeDecoExtension, type DecoConfig, DEFAULT_DECO_CONFIG } from './decorations'
import { markdownKeymap } from './keymaps'
import { taskBoxClose } from './tasks'
import { taskStamps } from './taskStamp'
import { autolink } from './autolink'
import { linkBubble } from './linkBubble'
import { noteLinks } from './noteLinks'
import { appTheme } from './theme'

export interface EditorStateOptions {
  doc: string
  onChange: (value: string) => void
  placeholder?: string
  readOnly?: boolean
  decoConfig?: DecoConfig
  /**
   * Host extensions, installed BEFORE the markdown keymap so a binding here
   * at Prec.highest runs first (a document surface's Enter, block widgets…).
   */
  extensions?: Extension[]
}

/**
 * Read-only lives in a compartment so a surface can flip it without rebuilding
 * its state — rebuilding drops every field (segment ids, history, widgets).
 */
export const readOnlyCompartment = new Compartment()

export function readOnlyExtension(readOnly: boolean): Extension {
  return [
    EditorState.readOnly.of(readOnly),
    // Read-only = non-editable DOM (no caret, not focusable) so an unfocused note
    // reads as static prose ("input → p"), not a live-looking editor.
    EditorView.editable.of(!readOnly),
  ]
}

/** Is this a change the host pushed in (not the user typing)? */
export function isRemoteTransaction(tr: Transaction): boolean {
  return !!tr.annotation(Transaction.remote)
}

export function createEditorState(options: EditorStateOptions): EditorState {
  const {
    doc, onChange, placeholder: placeholderText, readOnly = false,
    decoConfig = DEFAULT_DECO_CONFIG, extensions: hostExtensions = [],
  } = options

  const extensions: Extension[] = [
    // ── History (undo/redo) ────────────────────────────────────────
    history(),

    // ── Drawing / selection ────────────────────────────────────────
    drawSelection(),
    dropCursor(),

    // ── Multiple cursors — VS Code's controls ──────────────────────
    // Cmd+D selects next occurrence, Option+Click adds a cursor,
    // Cmd+Option+Up/Down adds one above/below, Shift+Option+drag selects a
    // column. Cmd+Click is NOT a cursor: it promotes/opens (noteLinks.ts).
    EditorState.allowMultipleSelections.of(true),
    EditorView.clickAddsSelectionRange.of((e) => e.altKey && !e.shiftKey),
    rectangularSelection({ eventFilter: (e) => e.altKey && e.shiftKey }),

    // ── Markdown language (provides lezer syntax tree) ─────────────
    markdown(),

    // ── Notes pointing at notes (Obsidian) ─────────────────────────
    // Cmd+click a list item = its own note; `[[` = pick a note. Before the
    // keymaps below so the picker's Enter wins over list continuation.
    noteLinks(),

    // ── In-place decorations ───────────────────────────────────────
    decoConfigCompartment.of(makeDecoExtension(decoConfig)),

    // ── Done stamps ────────────────────────────────────────────────
    // Ticking a task writes WHEN into the line as an HTML comment; the editor
    // hides it and shows the age on hover. See engine/taskStamp.ts and
    // MARKDOWN.md for the dialect rule.
    taskStamps(),

    // ── Links ──────────────────────────────────────────────────────
    // A finished bare url becomes `[url](url)`; hovering a link (or the caret
    // inside one) shows the open/edit bubble. engine/autolink.ts, linkBubble.ts.
    autolink(),
    linkBubble(),

    // ── Host extensions ────────────────────────────────────────────
    ...hostExtensions,

    // ── Keymaps ────────────────────────────────────────────────────
    // Prec.highest is required, not cosmetic: markdown() installs its own
    // Enter/Backspace handlers at Prec.high. Its list continuation only knows
    // the commonmark tree, so Enter on `- [] buy` produced a bare `- ` and ate
    // our checkbox. Ours runs first; anything it declines (blockquotes…) still
    // falls through to markdown()'s handlers below.
    Prec.highest(keymap.of([
      // Ctrl+D — select next occurrence
      { key: 'Mod-d', run: selectNextOccurrence },
      // All custom markdown shortcuts
      ...markdownKeymap,
    ])),
    keymap.of([
      // Tab with indentation support
      indentWithTab,
      // History shortcuts (Ctrl+Z, Ctrl+Shift+Z)
      ...historyKeymap,
      // CM6 defaults (arrow keys, delete, etc.)
      ...defaultKeymap,
    ]),

    // ── Theme ──────────────────────────────────────────────────────
    appTheme,

    // ── Read-only ──────────────────────────────────────────────────
    readOnlyCompartment.of(readOnlyExtension(readOnly)),

    // ── Placeholder ────────────────────────────────────────────────
    ...(placeholderText ? [cmPlaceholder(placeholderText)] : []),

    // ── onChange listener ──────────────────────────────────────────
    // A change the host pushed in is not something to report back to it.
    EditorView.updateListener.of((update) => {
      if (update.docChanged && !update.transactions.every(isRemoteTransaction)) {
        onChange(update.state.doc.toString())
      }
    }),

    // ── Soft line wrapping ─────────────────────────────────────────
    EditorView.lineWrapping,

    // ── A todo box comes with its space ────────────────────────────
    // `[` + `]` at the head of a line is a checkbox; the space after it is
    // part of the box (tasks.ts taskBoxClose), so it is typed for you.
    EditorView.inputHandler.of((view, from, to, text) => {
      if (text !== ']' || from !== to || view.state.selection.ranges.length !== 1) return false
      const line = view.state.doc.lineAt(from)
      const insert = taskBoxClose(line.text.slice(0, from - line.from), line.text.slice(from - line.from))
      if (!insert) return false
      view.dispatch({
        changes: { from, insert },
        selection: { anchor: from + insert.length },
        scrollIntoView: true,
        userEvent: 'input.type',
      })
      return true
    }),

    // ── Bracket / pair wrapping ────────────────────────────────────
    // When the user has a non-empty selection and types an opening
    // bracket, wrap the selection instead of replacing it.
    EditorView.inputHandler.of((view, _from, _to, text) => {
      const PAIRS: Record<string, string> = { '(': ')', '{': '}', '[': ']', '<': '>' }
      const close = PAIRS[text]
      if (!close) return false

      const { state } = view
      // Only act when every selection range is non-empty
      if (state.selection.ranges.every(r => r.empty)) return false

      const newRanges = state.changeByRange(range => {
        if (range.empty) return { range }
        const selected = state.doc.sliceString(range.from, range.to)
        return {
          changes: { from: range.from, to: range.to, insert: `${text}${selected}${close}` },
          range: EditorSelection.range(range.from + 1, range.from + 1 + selected.length),
        }
      })

      view.dispatch(view.state.update(newRanges, { scrollIntoView: true, userEvent: 'input' }))
      return true
    }),
  ]

  return EditorState.create({ doc, extensions })
}

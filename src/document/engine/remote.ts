/**
 * remote.ts — the host pushes text INTO a live surface.
 *
 * Replacing the whole document would throw away every segment id and land a
 * giant step in the undo history. Instead the common prefix and suffix are
 * kept and only the middle is replaced, in one transaction annotated as
 * remote (the change listener and the stamp normalizer stand down for it) and
 * kept out of history — undo is for what the user did.
 *
 * With `ids` the host names the blocks of the new text in the same dispatch
 * (segments.ts `setSegmentIds`), so the surface's ids are its records' ids.
 */

import { Transaction, type ChangeSpec, type Extension } from '@codemirror/state'
import { EditorView as EditorViewCtor, type EditorView } from '@codemirror/view'
import { setSegmentIds, type SegmentIdAt } from './segments'

/** The smallest single replacement turning `current` into `next`. */
export function minimalChange(current: string, next: string): ChangeSpec | null {
  if (current === next) return null
  let prefix = 0
  const max = Math.min(current.length, next.length)
  while (prefix < max && current.charCodeAt(prefix) === next.charCodeAt(prefix)) prefix++
  let suffix = 0
  while (
    suffix < max - prefix
    && current.charCodeAt(current.length - 1 - suffix) === next.charCodeAt(next.length - 1 - suffix)
  ) suffix++
  return { from: prefix, to: current.length - suffix, insert: next.slice(prefix, next.length - suffix) }
}

export interface PushOptions {
  /** Block ids for the NEW text, by position in it. */
  ids?: SegmentIdAt[]
}

/** Push `next` into the view. Returns false when nothing changed. */
export function pushRemoteDoc(view: EditorView, next: string, opts: PushOptions = {}): boolean {
  const current = view.state.doc.toString()
  const change = minimalChange(current, next)
  if (!change && !opts.ids) return false
  // Keep the caret where it is, clamped: a remote change under it must not
  // fling the selection to the end of the document.
  const head = Math.min(view.state.selection.main.head, next.length)
  view.dispatch({
    ...(change ? { changes: change } : {}),
    ...(opts.ids ? { effects: setSegmentIds.of(opts.ids) } : {}),
    selection: change ? { anchor: Math.min(head, next.length) } : undefined,
    annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)],
  })
  return true
}

/**
 * DOM event handlers as an extension, so a host can react to paste/drop on a
 * surface without depending on @codemirror/view itself.
 */
export function domEventHandlers(handlers: Parameters<typeof EditorViewCtor.domEventHandlers>[0]): Extension {
  return EditorViewCtor.domEventHandlers(handlers)
}

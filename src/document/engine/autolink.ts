/**
 * autolink.ts — a bare url becomes a markdown link the moment it is finished.
 *
 * Type `www.google.com` and a space (or Enter, or a comma) and the text turns
 * into `[google.com](www.google.com)` — a real link, written as markdown so
 * every other renderer agrees, read by its short form (linkLabel). Paste one
 * and it is linked right away.
 *
 * "Finished" is the whole rule: while the caret still sits on the url (or on
 * the punctuation after it — `www.x.com.` may become `www.x.com.au`), nothing
 * happens. Only urls next to what was just typed are touched, so a url the user
 * un-linked on purpose stays plain until they edit it again.
 *
 * The wrap is its own undo step: Cmd+Z right after it gives the plain text
 * back and keeps what was typed.
 */

import { type ChangeSpec, type EditorState, type Extension } from '@codemirror/state'
import { ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { isolateHistory } from '@codemirror/commands'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { findBareUrls, formatLink, linkLabel } from './links'

/** Nodes whose text is not prose: a url in there stays exactly as written. */
const VERBATIM = new Set([
  'Link', 'Image', 'URL', 'Autolink', 'LinkReference', 'LinkLabel',
  'InlineCode', 'CodeText', 'FencedCode', 'CodeBlock',
  'HTMLBlock', 'HTMLTag', 'CommentBlock', 'Comment',
])

function inVerbatim(state: EditorState, pos: number): boolean {
  const tree = ensureSyntaxTree(state, pos, 50) ?? syntaxTree(state)
  for (let n: { name: string; parent: any } | null = tree.resolveInner(pos, 1); n; n = n.parent) {
    if (VERBATIM.has(n.name)) return true
  }
  return false
}

/**
 * The changes that link every finished bare url touching `touched`.
 * `pasted` lifts the caret rule: a pasted url is finished by definition.
 */
export function autolinkChanges(
  state: EditorState,
  touched: ReadonlyArray<{ from: number; to: number }>,
  pasted: boolean,
): ChangeSpec[] {
  const carets = state.selection.ranges.filter((r) => r.empty).map((r) => r.head)
  const seen = new Set<number>()
  const changes: ChangeSpec[] = []

  for (const t of touched) {
    const first = state.doc.lineAt(t.from).number
    const last = state.doc.lineAt(t.to).number
    for (let n = first; n <= last; n++) {
      const line = state.doc.line(n)
      for (const url of findBareUrls(line.text)) {
        const from = line.from + url.from
        const to = line.from + url.to
        const rawTo = line.from + url.rawTo
        if (seen.has(from)) continue
        // Next to the edit, not merely on the same line.
        if (t.from > rawTo || t.to < from) continue
        // Still being typed.
        if (!pasted && carets.some((c) => c >= from && c <= rawTo)) continue
        if (inVerbatim(state, from)) continue
        seen.add(from)
        changes.push({ from, to, insert: formatLink(linkLabel(url.url), url.url) })
      }
    }
  }
  return changes
}

export function autolink(): Extension {
  return ViewPlugin.fromClass(class {
    update(u: ViewUpdate) {
      if (!u.docChanged) return
      const typed = u.transactions.some((tr) => tr.isUserEvent('input') && !tr.isUserEvent('input.autolink'))
      if (!typed) return
      const pasted = u.transactions.some((tr) => tr.isUserEvent('input.paste') || tr.isUserEvent('input.drop'))
      const touched: Array<{ from: number; to: number }> = []
      u.changes.iterChangedRanges((_fa, _ta, from, to) => touched.push({ from, to }))

      // A view cannot dispatch from inside its own update: queue it, and drop
      // it if anything else reached the document first.
      const { view, state } = u
      queueMicrotask(() => {
        if (view.state !== state) return
        const specs = autolinkChanges(state, touched, pasted)
        if (!specs.length) return
        const changes = state.changes(specs)
        view.dispatch({
          changes,
          // assoc 1: a caret right at the url's end (a paste) lands after the link.
          selection: state.selection.map(changes, 1),
          userEvent: 'input.autolink',
          annotations: isolateHistory.of('before'),
        })
      })
    }
  })
}

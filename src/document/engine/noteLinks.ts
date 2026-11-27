/**
 * noteLinks.ts — notes that point at notes (Obsidian-style), in the editor.
 *
 *   • Cmd+click (Ctrl elsewhere) on a list item PROMOTES it: a new note is made
 *     from its words and nested items, and the words become
 *     `[title](mural:note/<id>)` (promote.ts has the rule). Cmd+click on an item
 *     that already is such a link opens it.
 *   • `[[` opens a picker of notes; choosing one writes the same link. A name no
 *     note has offers "Crear nota «name»". `[label](` + a word does the same,
 *     for people who type the markdown by hand. What is saved is always the
 *     plain `[]()` link — `[[` is only how you type it.
 *
 * The editor knows no notes store: the app installs a PROVIDER at boot
 * (setNoteLinks), exactly like setInstanceRenderer. No provider = none of
 * this happens, and Cmd+click is an ordinary click.
 */

import { EditorView } from '@codemirror/view'
import type { Extension } from '@codemirror/state'
import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete'
import { formatInstanceLink, type InstanceRef } from './instance'
import { planPromotion } from './promote'

export interface NoteLinkProvider {
  /** Notes whose title matches `query` (empty = recent ones), best first. */
  search(query: string): InstanceRef[]
  /**
   * Make a note NOW and return its link target. The id must be known at once
   * (the editor writes the link in the same keystroke); saving can finish later.
   */
  create(note: { title: string; body: string }): InstanceRef
  /** Take the user to that note. */
  open(ref: InstanceRef): void
}

let provider: NoteLinkProvider | null = null

/** Installs the app's provider. Returns the uninstall function. */
export function setNoteLinks(p: NoteLinkProvider | null): () => void {
  provider = p
  return () => { if (provider === p) provider = null }
}

export function getNoteLinks(): NoteLinkProvider | null {
  return provider
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

// ── Cmd+click: promote / open ───────────────────────────────────────────────

const promoteOnClick = EditorView.domEventHandlers({
  mousedown(e, view) {
    const p = provider
    if (!p || e.button !== 0 || e.altKey || e.shiftKey) return false
    if (!(IS_MAC ? e.metaKey : e.ctrlKey)) return false
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
    if (pos == null) return false

    const { doc } = view.state
    const line = doc.lineAt(pos)
    const lines: string[] = []
    for (let n = line.number; n <= doc.lines; n++) lines.push(doc.line(n).text)
    const plan = planPromotion(lines, 0)
    if (!plan) return false
    e.preventDefault()

    if (plan.kind === 'open') { p.open(plan.ref); return true }
    if (view.state.readOnly) return true

    const ref = p.create({ title: plan.title, body: plan.body })
    const link = formatInstanceLink({ kind: ref.kind, id: ref.id, label: plan.title })
    const lastChild = doc.line(line.number + plan.lastChildLine)
    view.dispatch({
      changes: [
        { from: line.from + plan.textFrom, to: line.from + plan.textTo, insert: link },
        // The nested items moved into the new note.
        ...(lastChild.number > line.number ? [{ from: line.to, to: lastChild.to }] : []),
      ],
      selection: { anchor: line.from + plan.textFrom + link.length },
      userEvent: 'input.promote',
    })
    return true
  },
})

// ── [[ … picker ─────────────────────────────────────────────────────────────

/** A query that is someone typing a web address, not a note name. */
const LOOKS_LIKE_URL = /[:/.]/

function noteLinkSource(ctx: CompletionContext): CompletionResult | null {
  const p = provider
  if (!p) return null
  const line = ctx.state.doc.lineAt(ctx.pos)
  const before = line.text.slice(0, ctx.pos - line.from)
  const after = line.text.slice(ctx.pos - line.from)

  let from: number
  let to = ctx.pos
  let query: string
  let label: string | undefined
  let wiki = false

  const w = /\[\[([^[\]\n]*)$/.exec(before)
  if (w) {
    wiki = true
    from = ctx.pos - w[0].length
    query = w[1]!
    if (after.startsWith(']]')) to += 2
  } else {
    const md = /\[([^[\]\n]*)\]\(([^()\s]*)$/.exec(before)
    if (!md || LOOKS_LIKE_URL.test(md[2]!)) return null
    // `[label](` alone, before any word: only when asked (Ctrl+Space).
    if (!md[2] && !ctx.explicit) return null
    from = ctx.pos - md[0].length
    query = md[2] || md[1]!
    label = md[1]!.trim() || undefined
    if (after.startsWith(')')) to += 1
  }

  const q = query.trim()
  const write = (ref: InstanceRef) => (view: EditorView) => {
    const link = formatInstanceLink({ kind: ref.kind, id: ref.id, label: label ?? ref.label })
    view.dispatch({
      changes: { from, to, insert: link },
      selection: { anchor: from + link.length },
      userEvent: 'input.complete',
    })
  }

  const found = p.search(q)
  const options: Completion[] = found.map((ref) => ({
    label: ref.label || 'Sin título',
    type: 'note',
    apply: write(ref),
  }))
  if (wiki && q && !found.some((r) => r.label.trim().toLowerCase() === q.toLowerCase())) {
    options.push({
      label: `Crear nota «${q}»`,
      type: 'note-new',
      boost: -99,
      apply: (view) => write({ ...p.create({ title: q, body: '' }), label: q })(view),
    })
  }
  if (options.length === 0) return null
  // Our own search ranks them; CodeMirror must not re-filter by the raw text.
  return { from, to, options, filter: false }
}

/** The whole feature. Installed by createEditorState for every editor. */
export function noteLinks(): Extension {
  return [
    promoteOnClick,
    autocompletion({ override: [noteLinkSource], icons: false }),
  ]
}

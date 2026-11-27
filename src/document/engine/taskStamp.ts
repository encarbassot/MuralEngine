/**
 * taskStamp.ts — the done stamp as a CodeMirror feature.
 *
 * The syntax itself lives in stamp.ts; this file is what makes it behave in the
 * editor. Checking `- [ ]` appends `<!-- done:<iso> -->` to the line; the editor
 * hides the comment and puts the age on the line's tooltip — hover a done item
 * and it says "hace 2 semanas".
 *
 * The three rules the stamp obeys, all enforced in ONE place (the transaction
 * filter below) so they hold no matter how the line changed — the checkbox
 * widget, a keymap, a paste, an undo, typing `[x]` by hand:
 *
 *   1. a checked task line has exactly one stamp, at the end of the line
 *   2. an unchecked task line has none
 *   3. a line that is no longer a task at all has none
 *
 * Rule 1 is also what keeps typing untouched: the stamp is pushed back to the
 * end of the line in the SAME transaction as the keystroke, so text typed at
 * what looks like the end of the line stays before the invisible comment. The
 * user never sees it, never steps into it (the range is atomic), and undo takes
 * the stamp with the tick because they are one transaction.
 */

import { EditorState, RangeSetBuilder, Transaction, type ChangeSpec, type Extension } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { matchTaskLine } from './tasks'
import { RE_STAMP, formatDoneStamp, formatRelative, readDoneStamp, stripDoneStamp } from './stamp'

/** The line as it SHOULD read: rules 1-3 applied. `now` is only used when a
 *  check has no stamp yet — an existing one is never refreshed. */
export function normalizeDoneStamp(lineText: string, now: () => Date = () => new Date()): string {
  const task = matchTaskLine(lineText)
  const bare = stripDoneStamp(lineText)
  if (!task?.checked) return bare
  return bare + formatDoneStamp(readDoneStamp(lineText) ?? now().toISOString())
}

/** Default tooltip: the age, then the exact moment for anyone who needs it. */
function defaultLabel(iso: string, now: Date): string {
  const rel = formatRelative(iso, now)
  const exact = Number.isNaN(Date.parse(iso)) ? iso : new Date(iso).toLocaleString()
  return rel ? `${rel} · ${exact}` : exact
}

// ── The extension ────────────────────────────────────────────────────────────

export interface TaskStampOptions {
  /** Clock, so a test can pin it. */
  now?: () => Date
  /** Tooltip text for a done line. Default: "hace 2 semanas · 12/9/2026, 11:03". */
  label?: (iso: string, now: Date) => string
}

/** Hidden: the comment occupies no width and the caret steps over it. */
const HIDDEN = /*@__PURE__*/ Decoration.replace({})

/**
 * Rules 1–3, applied to every line a transaction touched. Runs as a filter so
 * the correction lands in the same transaction as the edit that caused it:
 * one undo, one onChange, no flicker, and no chance of the document being
 * observed in the in-between state.
 */
function stampNormalizer(now: () => Date): Extension {
  return EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged) return tr
    // Text the host pushed in is its own: stamping it here would make the
    // buffer differ from what the host holds and bounce straight back to it.
    if (tr.annotation(Transaction.remote)) return tr

    const doc = tr.newDoc
    const changes: ChangeSpec[] = []
    let lastLine = -1

    tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      const first = doc.lineAt(fromB).number
      const last = doc.lineAt(Math.min(toB, doc.length)).number
      for (let n = Math.max(first, lastLine + 1); n <= last; n++) {
        lastLine = n
        const line = doc.line(n)
        const text = line.text
        const task = matchTaskLine(text)
        const stamp = readDoneStamp(text)
        // Nothing to do for the overwhelming majority of lines: not a task and
        // never stamped.
        if (!stamp && !task?.checked) continue

        const bare = stripDoneStamp(text)
        const wanted = normalizeDoneStamp(text, now)
        if (wanted === text) continue

        // Minimal edits, never a whole-line replace: the caret sits inside this
        // line and a replace would collapse it to the line start. Every existing
        // stamp is deleted where it stands (with the single space that joined
        // it to the text), and the new one is appended at the end — which is
        // also what pulls it back behind text typed "after" it.
        RE_STAMP.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = RE_STAMP.exec(text)) !== null) {
          changes.push({ from: line.from + m.index, to: line.from + m.index + m[0].length })
        }
        const tail = wanted.slice(bare.length)
        if (tail) changes.push({ from: line.to, insert: tail })
      }
    })

    if (changes.length === 0) return tr
    // sequential: positions above are in the document AFTER tr's own changes.
    return [tr, { changes, sequential: true }]
  })
}

/** Hides the comment and hangs the age on the line as a native tooltip. */
function stampDecorations(opts: Required<Pick<TaskStampOptions, 'now' | 'label'>>): Extension {
  function build(view: EditorView): { decorations: DecorationSet; atomics: DecorationSet } {
    const deco = new RangeSetBuilder<Decoration>()
    const atomic = new RangeSetBuilder<Decoration>()
    const now = opts.now()

    for (const { from, to } of view.visibleRanges) {
      let pos = from
      while (pos <= to) {
        const line = view.state.doc.lineAt(pos)
        const iso = readDoneStamp(line.text)
        if (iso) {
          deco.add(line.from, line.from, Decoration.line({
            class: 'mde-task-stamped',
            attributes: { title: opts.label(iso, now), 'data-done': iso },
          }))
          RE_STAMP.lastIndex = 0
          let m: RegExpExecArray | null
          while ((m = RE_STAMP.exec(line.text)) !== null) {
            const start = line.from + m.index
            const end = start + m[0].length
            deco.add(start, end, HIDDEN)
            atomic.add(start, end, HIDDEN)
          }
        }
        if (line.to >= view.state.doc.length) break
        pos = line.to + 1
      }
    }
    return { decorations: deco.finish(), atomics: atomic.finish() }
  }

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      atomics: DecorationSet

      constructor(view: EditorView) {
        const built = build(view)
        this.decorations = built.decorations
        this.atomics = built.atomics
      }

      update(update: ViewUpdate) {
        if (!update.docChanged && !update.viewportChanged) return
        const built = build(update.view)
        this.decorations = built.decorations
        this.atomics = built.atomics
      }
    },
    {
      decorations: (v) => v.decorations,
      // The comment is one invisible character as far as the caret is concerned:
      // arrows jump it, Backspace at the end of a done line eats the text, not
      // the metadata.
      provide: (plugin) => EditorView.atomicRanges.of(
        (view) => view.plugin(plugin)?.atomics ?? Decoration.none,
      ),
    },
  )
}

/** The whole feature: normalization + hiding + tooltip. */
export function taskStamps(options: TaskStampOptions = {}): Extension {
  const now = options.now ?? (() => new Date())
  const label = options.label ?? defaultLabel
  return [stampNormalizer(now), stampDecorations({ now, label })]
}

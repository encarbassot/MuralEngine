/**
 * promote.ts — "this list item becomes its own note", as plain strings.
 *
 * Obsidian's "extract to new note", started from a list:
 *
 *     - Trip to Rome                 - [Trip to Rome](mural:note/n-7)
 *       - book flight         →      - Groceries
 *       - hotel near Termini
 *     - Groceries                    (new note "Trip to Rome":
 *                                     - book flight
 *                                     - hotel near Termini)
 *
 * The item's text becomes the link label and the new note's title; the items
 * nested under it MOVE into the new note's body, dedented. The marker, a task
 * box and a done stamp stay on the line — only the words turn into the link.
 *
 * Depends on nothing (no CodeMirror) so a check can run it. noteLinks.ts is
 * the editor half that applies the plan.
 */

import { parseInstanceHref, type InstanceRef } from './instance'
import { RE_STAMP } from './stamp'

/** `  - [ ] ` / `1. ` — indent, marker, an optional task box, the space(s). */
const RE_ITEM = /^(\s*)(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]?\][ \t]+)?/
/** The whole text is already one link: `[label](href)`. */
const RE_ONE_LINK = /^\[((?:\\.|[^\]\\])*)\]\(\s*<?([^)\s>]*)>?\s*\)$/

export type Promotion =
  /** The item is already a link to a thing: open it instead. */
  | { kind: 'open'; ref: InstanceRef }
  | {
      kind: 'promote'
      title: string
      /** The nested items, dedented: the new note's body. '' when none. */
      body: string
      /** Offsets IN THE ITEM'S LINE of the words that become the link. */
      textFrom: number
      textTo: number
      /** 0-based index of the last line that moves out (= item line if none). */
      lastChildLine: number
    }

/** Visual width of leading whitespace (a tab counts as 4, like the editor). */
function indentWidth(line: string): number {
  let w = 0
  for (const ch of line) {
    if (ch === ' ') w++
    else if (ch === '\t') w += 4
    else break
  }
  return w
}

/**
 * What Cmd+click on line `index` (0-based) of `lines` would do, or null when
 * that line is not a list item with words in it.
 */
export function planPromotion(lines: readonly string[], index: number): Promotion | null {
  const line = lines[index]
  if (line === undefined) return null
  const m = RE_ITEM.exec(line)
  if (!m) return null

  // The words: after the prefix, before a done stamp, trimmed.
  RE_STAMP.lastIndex = 0
  const stamp = RE_STAMP.exec(line)
  const end = stamp && stamp.index >= m[0].length ? stamp.index : line.length
  const raw = line.slice(m[0].length, end)
  const textFrom = m[0].length + (raw.length - raw.trimStart().length)
  const textTo = m[0].length + raw.trimEnd().length
  const text = line.slice(textFrom, textTo)
  if (!text) return null

  const link = RE_ONE_LINK.exec(text)
  if (link) {
    const target = parseInstanceHref(link[2]!)
    if (target) return { kind: 'open', ref: { ...target, label: link[1]!.replace(/\\(.)/g, '$1') } }
  }

  // Children: every following line indented deeper than the item. A blank line
  // belongs to them only when a deeper line comes after it.
  const own = indentWidth(line)
  let last = index
  for (let i = index + 1; i < lines.length; i++) {
    const l = lines[i]!
    if (l.trim() === '') continue
    if (indentWidth(l) <= own) break
    last = i
  }
  const children = lines.slice(index + 1, last + 1)
  const cut = Math.min(...children.filter((l) => l.trim()).map(indentWidth))
  const body = children.map((l) => dedent(l, cut)).join('\n')

  return { kind: 'promote', title: text, body, textFrom, textTo, lastChildLine: last }
}

/** Remove `width` columns of leading whitespace. */
function dedent(line: string, width: number): string {
  let w = 0
  let i = 0
  while (i < line.length && w < width) {
    const ch = line[i]
    if (ch === ' ') w++
    else if (ch === '\t') w += 4
    else break
    i++
  }
  return line.slice(i)
}

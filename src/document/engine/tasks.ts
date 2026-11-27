/**
 * tasks.ts — task-list marker parsing shared by the decoration engine and the
 * keymaps.
 *
 * Why not GFM's `TaskMarker` node: the editor parses with the commonmark base
 * (no GFM), and even with GFM enabled the parser only accepts `[ ]` / `[x]`.
 * We also want the loose `[]` form (no inner space) to read as a todo, so the
 * whole thing is detected from the line text instead of the syntax tree.
 */

import { stripDoneStamp } from './stamp'

/**
 * `- []` · `- [ ]` · `- [x]` · `- [X]` (also `*` / `+` bullets, any indent),
 * and the same box with NO bullet at all: `[] pan` is a task too. The bullet
 * is what makes it a list for markdown; the box is what makes it a task for
 * us (MARKDOWN.md, extension 1).
 */
const RE_TASK_LINE = /^(\s*)(?:([-*+])([ \t]+))?(\[[ xX]?\])(?=[ \t]|$)/

export interface TaskLine {
  /** Leading whitespace of the line. */
  indent: string
  /** The bullet character: `-`, `*` or `+` — or `''` for a bare `[] …` line. */
  bullet: string
  /** The raw box as written: `[]`, `[ ]`, `[x]` or `[X]`. */
  box: string
  /** True for `[x]` / `[X]`. */
  checked: boolean
  /** Offsets of the `[…]` box, relative to the start of the line. */
  boxStart: number
  boxEnd: number
  /** Offset just past the box and its trailing whitespace. */
  contentStart: number
}

/** Parse a line as a task item, or null when it isn't one. */
export function matchTaskLine(text: string): TaskLine | null {
  const m = RE_TASK_LINE.exec(text)
  if (!m) return null
  const [, indent = '', bullet = '', gap = '', box = ''] = m
  const boxStart = indent.length + bullet.length + gap.length
  const boxEnd = boxStart + box.length
  const trailing = text.slice(boxEnd).length - text.slice(boxEnd).replace(/^[ \t]*/, '').length
  return {
    indent,
    bullet,
    box,
    checked: /[xX]/.test(box),
    boxStart,
    boxEnd,
    contentStart: boxEnd + trailing,
  }
}

/** True when the line is a task item with no text after the box. A done stamp
 *  is metadata, not text: `- [x] <!-- done:… -->` is still an empty item, and
 *  Enter on it has to close the list like any other. */
export function isEmptyTaskLine(text: string): boolean {
  const t = matchTaskLine(text)
  return t !== null && stripDoneStamp(text.slice(t.contentStart)).trim() === ''
}

/** The canonical unchecked box we write when continuing / creating a task. */
export const EMPTY_BOX = '[ ]'

/**
 * The unchecked box to write when continuing a list, mirroring how the current
 * item was written: a line using the terse `[]` keeps `[]`, everything else
 * gets the GFM-canonical `[ ]`.
 */
export function emptyBoxLike(box: string): string {
  return box === '[]' ? '[]' : EMPTY_BOX
}

/**
 * The prefix of a fresh, unchecked item that mirrors `task`: same indent, same
 * bullet (or none), same box style, plus the single space before the text.
 * `- [ ] pan` → `- [ ] ` · `[] pan` → `[] `.
 */
export function taskPrefixLike(task: TaskLine): string {
  const bullet = task.bullet ? `${task.bullet} ` : ''
  return `${task.indent}${bullet}${emptyBoxLike(task.box)} `
}

/**
 * What typing `]` should insert, given the line up to the caret and what
 * follows it. Closing the box at the head of a line (`[`, `[ `, `[x`, with or
 * without a bullet before it) makes a todo — and a todo needs the space after
 * its box: without it, the first letter typed (`[]pan`) is no longer a box and
 * the checkbox vanishes under the caret. So the space comes with the `]`.
 * Null = an ordinary `]`.
 */
export function taskBoxClose(before: string, after: string): string | null {
  if (!/^\s*(?:[-*+][ \t]+)?\[[ xX]?$/.test(before)) return null
  // Already followed by a space (or tab): the box is fine as it is.
  if (/^[ \t]/.test(after)) return null
  return '] '
}

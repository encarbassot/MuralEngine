/**
 * stamp.ts — the done-stamp SYNTAX, as plain strings.
 *
 * Split out from taskStamp.ts (which owns the CodeMirror extension) so it
 * depends on nothing at all: tasks.ts reads it, the editor reads it, and so can
 * a server, a preview or an exporter that never loads CodeMirror.
 *
 * The rule it encodes: a ticked task carries the instant it was ticked as an
 * HTML comment at the end of its line —
 *
 *     - [x] llamar al fontanero <!-- done:2026-09-12T09:15:04.120Z -->
 *
 * An HTML comment, so every other markdown renderer drops it silently and the
 * file stays a plain .md. See MARKDOWN.md.
 */

/** `<!-- done:… -->` plus the ONE space that separates it from the text.
 *  Exactly one, never a greedy run: whatever whitespace the user typed is
 *  theirs, and eating it would move the caret while they are still typing.
 *  Global, so a line that somehow collected two stamps (a paste, a merge) is
 *  cleaned up whole. */
export const RE_STAMP = /[ \t]?<!--[ \t]*done:[ \t]*([^>]*?)[ \t]*-->/g

/** The instant a task was ticked, as written on the line — or null. */
export function readDoneStamp(lineText: string): string | null {
  RE_STAMP.lastIndex = 0
  const m = RE_STAMP.exec(lineText)
  return m?.[1]?.trim() || null
}

/** The line as the user wrote it: every stamp removed, nothing else touched. */
export function stripDoneStamp(lineText: string): string {
  return lineText.replace(RE_STAMP, '')
}

/** How a stamp is written. Exported so other tools can produce the same bytes. */
export function formatDoneStamp(iso: string): string {
  return ` <!-- done:${iso} -->`
}

// ── "hace 2 semanas" ─────────────────────────────────────────────────────────

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const WEEK = 7 * DAY
const MONTH = 30 * DAY
const YEAR = 365 * DAY

/**
 * Relative age of an instant, in the viewer's language. Intl does the wording,
 * so this file carries no translations: the unit is picked by magnitude and
 * `Intl.RelativeTimeFormat` says it ("hace 2 semanas", "2 weeks ago").
 */
export function formatRelative(iso: string, now: Date = new Date(), locale?: string): string | null {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return null
  const diff = then - now.getTime()
  const abs = Math.abs(diff)

  const [unit, size]: [Intl.RelativeTimeFormatUnit, number] =
    abs < HOUR ? ['minute', MINUTE]
    : abs < DAY ? ['hour', HOUR]
    : abs < WEEK ? ['day', DAY]
    : abs < MONTH ? ['week', WEEK]
    : abs < YEAR ? ['month', MONTH]
    : ['year', YEAR]

  const lang = locale ?? (typeof navigator !== 'undefined' ? navigator.language : 'en')
  try {
    return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(Math.round(diff / size), unit)
  } catch {
    return null
  }
}


/**
 * links.ts — plain web links, as plain strings.
 *
 * Two jobs, both pure (no CodeMirror, no DOM) so a check, a server or an
 * exporter can reuse them:
 *
 *   • find a BARE url in prose — `www.google.com`, `https://x.dev/a` — so the
 *     editor can turn it into a real markdown link (autolink.ts);
 *   • read and write the `[label](href)` form the link bubble edits
 *     (linkBubble.ts).
 *
 * The href is written exactly as typed; the label is the short form a person
 * reads (linkLabel): `https://www.google.com/a` becomes
 * `[google.com/a](https://www.google.com/a)`. Only when it is OPENED does a
 * scheme-less href get `https://` in front (linkHref) — a browser would
 * otherwise read it as a path relative to the page.
 */

export interface BareUrl {
  /** Offset of the first character, in the scanned text. */
  from: number
  /** Offset just past the url, trailing punctuation excluded. */
  to: number
  /** Past the trailing punctuation too — `www.x.com.` still being typed. */
  rawTo: number
  url: string
}

// A url starts at `http(s)://` or `www.` and runs until whitespace or a
// character markdown gives meaning to. Parentheses end it too: `(www.x.com)` is
// prose far more often than a Wikipedia path.
const RE_URL = /(?:https?:\/\/|www\.)[^\s<>()[\]`"]+/gi
// Sentence punctuation after a url belongs to the sentence.
const RE_TRAILING = /[.,;:!?'*_~]+$/
// What may sit right before a url: start of text, whitespace, or an opening
// quote/bracket that is prose, not link syntax. `(` `[` `<` `/` are refused on
// purpose — they are someone writing a link by hand.
const OK_BEFORE = /[\s"'¡¿«“‘]/

function looksLikeUrl(url: string): boolean {
  const host = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0] ?? ''
  if (/^www\./i.test(url)) return /^www\.[^.]+\.[a-z]{2,}/i.test(host)
  return host.length > 0
}

/** Every bare url in `text`. */
export function findBareUrls(text: string): BareUrl[] {
  const out: BareUrl[] = []
  RE_URL.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = RE_URL.exec(text)) !== null) {
    const from = m.index
    const before = from > 0 ? text[from - 1]! : ''
    if (before && !OK_BEFORE.test(before)) continue
    const raw = m[0]
    const url = raw.replace(RE_TRAILING, '')
    if (!looksLikeUrl(url)) continue
    out.push({ from, to: from + url.length, rawTo: from + raw.length, url })
  }
  return out
}

/** What a link reads as: no scheme, no `www.`, no trailing slash. */
export function linkLabel(url: string): string {
  const short = url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')
  return short || url.trim()
}

/** What an anchor should point at: a scheme-less `www.` href gets `https://`. */
export function linkHref(href: string): string {
  const h = href.trim()
  return /^www\./i.test(h) ? `https://${h}` : h
}

/** `[label](href)`, escaped so any label and href round-trip. */
export function formatLink(label: string, href: string): string {
  const text = label.replace(/[\\[\]]/g, (c) => `\\${c}`)
  const target = href.trim().replace(/\s/g, '%20').replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'))
  return `[${text}](${target})`
}

/** The label and href of `[label](href)`, or null for anything else. */
export function parseLink(source: string): { label: string; href: string } | null {
  const m = /^\[((?:\\.|[^\]\\])*)\]\(\s*<?([^)\s>]*)>?(?:\s+"[^"]*")?\s*\)$/.exec(source.trim())
  if (!m) return null
  return { label: m[1]!.replace(/\\(.)/g, '$1'), href: m[2]! }
}

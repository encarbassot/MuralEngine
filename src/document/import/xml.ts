/**
 * xml.ts — the sliver of XML reading that office formats need.
 *
 * No DOMParser: this has to run in a worker, in Node and in a check script, and
 * the shapes we read from are rigid and machine-generated. What is here is a
 * tag walker (elements of one name, in order, with their raw inner text) plus
 * attribute and entity handling — enough for `<w:p>` / `<text:p>`, not enough to
 * pretend it is an XML parser. Anything subtler than that belongs to a real one.
 */

/** Inner XML of every `<tag …>…</tag>`, in document order. Self-closing tags
 *  yield an empty string, which is what `<w:br/>` and friends need. */
export function elements(xml: string, tag: string): string[] {
  const out: string[] = []
  const open = new RegExp(`<${escape(tag)}(\\s[^>]*?)?(/?)>`, 'g')
  let m: RegExpExecArray | null
  while ((m = open.exec(xml)) !== null) {
    if (m[2] === '/') { out.push(''); continue }
    const from = m.index + m[0].length
    const to = findClose(xml, tag, from)
    if (to < 0) break
    out.push(xml.slice(from, to))
    open.lastIndex = to
  }
  return out
}

/** The full `<tag …>` opening markup of the first match — for reading its
 *  attributes when the caller also wants the element's content. */
export function openTag(xml: string, tag: string): string | null {
  const m = new RegExp(`<${escape(tag)}(\\s[^>]*?)?/?>`).exec(xml)
  return m?.[0] ?? null
}

/** True when the fragment contains this element at all (`<w:b/>`, `<w:i>`…). */
export function has(xml: string, tag: string): boolean {
  return new RegExp(`<${escape(tag)}(\\s[^>]*?)?/?>`).test(xml)
}

/** An attribute of the first `<tag …>` in the fragment. */
export function attr(xml: string, tag: string, name: string): string | null {
  const open = openTag(xml, tag)
  if (!open) return null
  const m = new RegExp(`\\s${escape(name)}="([^"]*)"`).exec(open)
  return m?.[1] ?? null
}

/** Text content of every `<tag>` in order, entities resolved. */
export function texts(xml: string, tag: string): string[] {
  return elements(xml, tag).map(decodeEntities)
}

export function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
}

/** Matching close tag, counting nested opens of the same name. */
function findClose(xml: string, tag: string, from: number): number {
  const scan = new RegExp(`<(/?)${escape(tag)}(\\s[^>]*?)?(/?)>`, 'g')
  scan.lastIndex = from
  let depth = 0
  let m: RegExpExecArray | null
  while ((m = scan.exec(xml)) !== null) {
    if (m[1] === '/') {
      if (depth === 0) return m.index
      depth--
    } else if (m[3] !== '/') {
      depth++
    }
  }
  return -1
}

function escape(tag: string): string {
  return tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

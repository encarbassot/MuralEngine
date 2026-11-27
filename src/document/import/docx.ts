/**
 * docx.ts — Word (.docx) into our markdown.
 *
 * A .docx is a ZIP whose `word/document.xml` holds the text as paragraphs of
 * runs. What survives the trip is what markdown can say: headings, bold,
 * italic, strikethrough, inline code (Word's "Code"/monospace styles), lists,
 * quotes, links and tables. Everything else — fonts, colours, page setup,
 * comments, tracked changes — is layout, and layout is not text: it is dropped
 * on purpose, and the caller is told what went.
 *
 * Images are dropped too, with a warning: markdown can hold an image, but the
 * bytes would have to be stored somewhere, and where is the host's decision,
 * not the converter's.
 */

import { readZipDirectory, readZipEntry } from './zip.js'
import { attr, decodeEntities, elements, has, texts } from './xml.js'

export interface DocxResult {
  markdown: string
  /** What could not be carried across, in the reader's words. */
  warnings: string[]
}

const HEADING = /^Heading([1-6])$/i
const QUOTE = /^(Quote|IntenseQuote|BlockText)$/i
const CODE_STYLE = /^(Code|HTMLCode|SourceCode|PlainText|Preformatted|HTMLPreformatted)$/i

export async function docxToMarkdown(bytes: Uint8Array): Promise<DocxResult> {
  const dir = readZipDirectory(bytes)
  const main = dir.get('word/document.xml')
  if (!main) throw new Error('this .docx has no word/document.xml')

  const xml = new TextDecoder().decode(await readZipEntry(bytes, main))
  const links = await readRelationships(bytes)
  const warnings: string[] = []

  const images = (xml.match(/<w:(drawing|pict)[\s/>]/g) ?? []).length
  if (images > 0) warnings.push(`${images} ${images === 1 ? 'imagen omitida' : 'imágenes omitidas'}`)

  const blocks: string[] = []
  // Body order matters, and tables are peers of paragraphs — so walk the body
  // markup itself rather than the paragraph list, which would flatten a table
  // into stray lines wherever it happened to sit.
  for (const node of bodyNodes(xml)) {
    if (node.kind === 'p') {
      const line = paragraph(node.xml, links)
      if (line !== null) blocks.push(line)
    } else {
      blocks.push(table(node.xml, links))
    }
  }

  return { markdown: joinBlocks(blocks), warnings }
}

// ── Body ─────────────────────────────────────────────────────────────────────

type Node = { kind: 'p' | 'tbl'; xml: string }

/** Top-level `<w:p>` and `<w:tbl>` of the body, in order. A paragraph inside a
 *  table cell is handled by the table branch, so it must not appear twice. */
function bodyNodes(xml: string): Node[] {
  const body = elements(xml, 'w:body')[0] ?? xml
  const out: Node[] = []
  const scan = /<w:(p|tbl)(\s[^>]*?)?(\/?)>/g
  let m: RegExpExecArray | null
  while ((m = scan.exec(body)) !== null) {
    const tag = `w:${m[1]}`
    if (m[3] === '/') continue
    const from = m.index
    const close = body.indexOf(`</${tag}>`, scan.lastIndex)
    // Nested elements of the same name only occur for paragraphs inside tables,
    // and those are reached from the table branch — so a plain search is right
    // for `w:tbl` and, for `w:p`, the first close is the paragraph's own.
    const end = close < 0 ? body.length : close + tag.length + 3
    out.push({ kind: m[1] === 'p' ? 'p' : 'tbl', xml: body.slice(from, end) })
    scan.lastIndex = end
  }
  return out
}

/** One paragraph as a markdown line, or null when it carries nothing. */
function paragraph(xml: string, links: Map<string, string>): string | null {
  const props = elements(xml, 'w:pPr')[0] ?? ''
  const style = attr(props, 'w:pStyle', 'w:val') ?? ''
  const text = inline(xml, links).trimEnd()

  const heading = HEADING.exec(style)
  if (heading) return text ? `${'#'.repeat(Number(heading[1]))} ${text}` : null
  if (!text) return null
  if (QUOTE.test(style)) return `> ${text}`
  if (CODE_STYLE.test(style)) return '```\n' + text + '\n```'

  const numbering = elements(props, 'w:numPr')[0]
  if (numbering) {
    const level = Number(attr(numbering, 'w:ilvl', 'w:val') ?? '0')
    return `${'  '.repeat(Math.max(0, level))}- ${text}`
  }
  return text
}

/** A table as a GFM table. The first row is the header — Word does not always
 *  say which row that is, and a table with no header renders wrong everywhere
 *  else too. */
function table(xml: string, links: Map<string, string>): string {
  const rows = elements(xml, 'w:tr').map((tr) =>
    elements(tr, 'w:tc').map((tc) =>
      elements(tc, 'w:p')
        .map((p) => inline(p, links).trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\|/g, '\\|'),
    ),
  )
  if (rows.length === 0) return ''
  const width = Math.max(...rows.map((r) => r.length))
  const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`
  const [head, ...rest] = rows
  return [line(head ?? []), `|${' --- |'.repeat(width)}`, ...rest.map(line)].join('\n')
}

// ── Runs ─────────────────────────────────────────────────────────────────────

/** The text of a paragraph, with the emphasis markdown can carry. */
function inline(xml: string, links: Map<string, string>): string {
  let out = ''
  // Hyperlinks wrap runs, so they are consumed first and their inner runs are
  // rendered by the same function one level down.
  const scan = /<w:hyperlink(\s[^>]*?)?>([\s\S]*?)<\/w:hyperlink>|<w:r(\s[^>]*?)?>([\s\S]*?)<\/w:r>/g
  let m: RegExpExecArray | null
  while ((m = scan.exec(xml)) !== null) {
    if (m[2] !== undefined) {
      const id = /\sr:id="([^"]*)"/.exec(m[1] ?? '')?.[1]
      const label = inline(m[2], links)
      const href = id ? links.get(id) : undefined
      out += href ? `[${label}](${href})` : label
    } else {
      out += run(m[4] ?? '')
    }
  }
  return out
}

function run(xml: string): string {
  const props = elements(xml, 'w:rPr')[0] ?? ''
  let text = texts(xml, 'w:t').join('')
  // Tabs and breaks are content; the paragraph mark is not.
  text += '\t'.repeat((xml.match(/<w:tab\/>/g) ?? []).length)
  if (has(xml, 'w:br')) text += '\n'
  if (!text.trim()) return text

  const lead = text.match(/^\s*/)?.[0] ?? ''
  const tail = text.match(/\s*$/)?.[0] ?? ''
  let core = text.slice(lead.length, text.length - tail.length)

  // Order matters: code is literal, so it never gets emphasis markers inside.
  if (isCode(props)) return `${lead}\`${core}\`${tail}`
  if (has(props, 'w:strike') || has(props, 'w:dstrike')) core = `~~${core}~~`
  if (isOn(props, 'w:b')) core = `**${core}**`
  if (isOn(props, 'w:i')) core = `*${core}*`
  return lead + core + tail
}

/** `<w:b/>` means on; `<w:b w:val="0"/>` means off (a style being overridden). */
function isOn(props: string, tag: string): boolean {
  if (!has(props, tag)) return false
  const val = attr(props, tag, 'w:val')
  return val === null || !/^(0|false|off)$/i.test(val)
}

function isCode(props: string): boolean {
  const style = attr(props, 'w:rStyle', 'w:val') ?? ''
  if (CODE_STYLE.test(style)) return true
  const font = attr(props, 'w:rFonts', 'w:ascii') ?? ''
  return /courier|consolas|mono/i.test(font)
}

// ── Links ────────────────────────────────────────────────────────────────────

async function readRelationships(bytes: Uint8Array): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const entry = readZipDirectory(bytes).get('word/_rels/document.xml.rels')
  if (!entry) return out
  const xml = new TextDecoder().decode(await readZipEntry(bytes, entry))
  const scan = /<Relationship\s[^>]*>/g
  let m: RegExpExecArray | null
  while ((m = scan.exec(xml)) !== null) {
    const id = /\sId="([^"]*)"/.exec(m[0])?.[1]
    const target = /\sTarget="([^"]*)"/.exec(m[0])?.[1]
    if (id && target) out.set(id, decodeEntities(target))
  }
  return out
}

/** Blocks separated by a blank line, except consecutive list items and table
 *  rows, which are one block each in markdown's eyes. */
export function joinBlocks(blocks: string[]): string {
  const out: string[] = []
  let previous: string | undefined
  for (const block of blocks) {
    if (previous !== undefined && !(isListItem(previous) && isListItem(block))) out.push('')
    out.push(block)
    previous = block
  }
  return out.join('\n').trim() + '\n'
}

function isListItem(block: string): boolean {
  return /^\s*([-*+]|\d+\.)\s/.test(block)
}

/**
 * odt.ts — OpenDocument text (.odt) into our markdown.
 *
 * Same shape as docx.ts and much smaller: ODF says outline level on the heading
 * itself (`<text:h text:outline-level="2">`), so the mapping is direct. Runs
 * carry their emphasis through named automatic styles, which live in a separate
 * part — `styles:name` → bold/italic is read from `content.xml`'s own
 * `<office:automatic-styles>`, which is where a writer app puts them.
 */

import { readZipText } from './zip.js'
import { elements, texts } from './xml.js'
import { joinBlocks } from './docx.js'

export interface OdtResult {
  markdown: string
  warnings: string[]
}

export async function odtToMarkdown(bytes: Uint8Array): Promise<OdtResult> {
  const xml = await readZipText(bytes, 'content.xml')
  if (xml === null) throw new Error('this .odt has no content.xml')

  const emphasis = readAutomaticStyles(xml)
  const warnings: string[] = []
  const images = (xml.match(/<draw:image[\s>]/g) ?? []).length
  if (images > 0) warnings.push(`${images} ${images === 1 ? 'imagen omitida' : 'imágenes omitidas'}`)

  const body = elements(xml, 'office:text')[0] ?? xml
  const blocks: string[] = []
  const scan = /<text:(h|p|list)(\s[^>]*?)?(\/?)>/g
  let m: RegExpExecArray | null
  while ((m = scan.exec(body)) !== null) {
    if (m[3] === '/') continue
    const tag = `text:${m[1]}`
    const close = body.indexOf(`</${tag}>`, scan.lastIndex)
    const end = close < 0 ? body.length : close
    const inner = body.slice(scan.lastIndex, end)
    const open = m[0]

    if (m[1] === 'h') {
      const level = Number(/text:outline-level="(\d+)"/.exec(open)?.[1] ?? '1')
      const text = inline(inner, emphasis).trim()
      if (text) blocks.push(`${'#'.repeat(Math.min(6, Math.max(1, level)))} ${text}`)
    } else if (m[1] === 'p') {
      const text = inline(inner, emphasis).trim()
      if (text) blocks.push(text)
    } else {
      for (const item of elements(inner, 'text:list-item')) {
        const text = elements(item, 'text:p').map((p) => inline(p, emphasis).trim()).filter(Boolean).join(' ')
        if (text) blocks.push(`- ${text}`)
      }
    }
    scan.lastIndex = close < 0 ? body.length : end + tag.length + 3
  }

  return { markdown: joinBlocks(blocks), warnings }
}

type Emphasis = { bold: boolean; italic: boolean }

/** `<style:style style:name="T3">` → what T3 means, for the spans below. */
function readAutomaticStyles(xml: string): Map<string, Emphasis> {
  const out = new Map<string, Emphasis>()
  const scan = /<style:style\s[^>]*>[\s\S]*?<\/style:style>/g
  let m: RegExpExecArray | null
  while ((m = scan.exec(xml)) !== null) {
    const name = /\sstyle:name="([^"]*)"/.exec(m[0])?.[1]
    if (!name) continue
    out.set(name, {
      bold: /fo:font-weight="bold"/.test(m[0]),
      italic: /fo:font-style="italic"/.test(m[0]),
    })
  }
  return out
}

function inline(xml: string, styles: Map<string, Emphasis>): string {
  let out = ''
  // Group numbering is load-bearing here, so the alternatives that carry no
  // data are non-capturing: 1/2 = span attrs/inner, 3/4 = link attrs/inner,
  // 5 = a run of plain text.
  const scan = /<text:span(\s[^>]*?)?>([\s\S]*?)<\/text:span>|<text:a(\s[^>]*?)?>([\s\S]*?)<\/text:a>|<text:s(?:\s[^>]*?)?\/>|<text:tab\/>|<text:line-break\/>|([^<]+)/g
  let m: RegExpExecArray | null
  while ((m = scan.exec(xml)) !== null) {
    if (m[2] !== undefined) {
      const style = styles.get(/\stext:style-name="([^"]*)"/.exec(m[1] ?? '')?.[1] ?? '')
      let text = inline(m[2], styles)
      if (text.trim()) {
        if (style?.bold) text = `**${text}**`
        if (style?.italic) text = `*${text}*`
      }
      out += text
    } else if (m[4] !== undefined) {
      const href = /\sxlink:href="([^"]*)"/.exec(m[3] ?? '')?.[1]
      const label = inline(m[4], styles)
      out += href ? `[${label}](${href})` : label
    } else if (m[0] === '<text:tab/>') {
      out += '\t'
    } else if (m[0] === '<text:line-break/>') {
      out += '\n'
    } else if (m[0].startsWith('<text:s')) {
      out += ' '
    } else if (m[5] !== undefined) {
      out += texts(`<x>${m[5]}</x>`, 'x')[0] ?? ''
    }
  }
  return out
}

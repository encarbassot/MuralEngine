// Assertions for import/ — foreign documents into our markdown.
// Run: npx tsx checks/import.check.ts
//
// The fixtures are built here rather than committed as binaries: a .docx is a
// ZIP of XML, and a hand-built one (stored, uncompressed) exercises the same
// reader a real file does, while staying readable in the diff.

import { importDocument, decodeText, isProbablyText } from '../../src/document/import/index.ts'
import { docxToMarkdown } from '../../src/document/import/docx.ts'
import { odtToMarkdown } from '../../src/document/import/odt.ts'
import { rtfToMarkdown } from '../../src/document/import/rtf.ts'

let failures = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`) }
}
async function throws(name: string, fn: () => Promise<unknown>, contains: string) {
  try { await fn(); failures++; console.log(`FAIL ${name}\n  got  no error`) }
  catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes(contains)) console.log(`ok   ${name}`)
    else { failures++; console.log(`FAIL ${name}\n  got  ${msg}\n  want …${contains}…`) }
  }
}

// ── A stored (uncompressed) ZIP, which is all the reader needs ───────────────

function zip(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder()
  const local: number[] = []
  const central: number[] = []
  const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff]
  const u32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff]

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = [...enc.encode(name)]
    const body = [...enc.encode(content)]
    const offset = local.length
    local.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(body.length), ...u32(body.length), ...u16(nameBytes.length), ...u16(0),
      ...nameBytes, ...body)
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(body.length), ...u32(body.length), ...u16(nameBytes.length), ...u16(0), ...u16(0),
      ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...nameBytes)
  }
  const eocd = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(Object.keys(files).length),
    ...u16(Object.keys(files).length), ...u32(central.length), ...u32(local.length), ...u16(0)]
  return new Uint8Array([...local, ...central, ...eocd])
}

const file = (name: string, bytes: Uint8Array) => ({ name, arrayBuffer: async () => bytes.buffer as ArrayBuffer })
const text = (s: string) => new TextEncoder().encode(s)

// ── Word ─────────────────────────────────────────────────────────────────────

const P = (body: string, style?: string) =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${body}</w:p>`
const R = (t: string, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t>${t}</w:t></w:r>`

const DOCX = zip({
  'word/document.xml': `<?xml version="1.0"?><w:document><w:body>
    ${P(R('El informe'), 'Heading1')}
    ${P(`${R('Un párrafo con ')}${R('negrita', '<w:b/>')}${R(' y ')}${R('cursiva', '<w:i/>')}${R('.')}`)}
    ${P(R('primero'))}
    ${P(R('segundo'))}
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr>${R('uno')}</w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="1"/></w:numPr></w:pPr>${R('anidado')}</w:p>
    ${P(R('citado'), 'Quote')}
    <w:p><w:hyperlink r:id="rId7">${R('mural.ink')}</w:hyperlink></w:p>
    <w:tbl><w:tr><w:tc>${P(R('a'))}</w:tc><w:tc>${P(R('b'))}</w:tc></w:tr>
           <w:tr><w:tc>${P(R('1'))}</w:tc><w:tc>${P(R('2'))}</w:tc></w:tr></w:tbl>
    <w:p><w:r><w:drawing/></w:r></w:p>
  </w:body></w:document>`,
  'word/_rels/document.xml.rels':
    '<Relationships><Relationship Id="rId7" Target="https://mural.ink"/></Relationships>',
})

const docx = await docxToMarkdown(DOCX)
const lines = docx.markdown.split('\n')
eq('docx · heading', lines[0], '# El informe')
eq('docx · emphasis', lines[2], 'Un párrafo con **negrita** y *cursiva*.')
eq('docx · paragraphs stay apart', lines.slice(3, 7), ['', 'primero', '', 'segundo'])
eq('docx · list items stay together', lines.slice(7, 10), ['', '- uno', '  - anidado'])
eq('docx · quote', lines[11], '> citado')
eq('docx · hyperlink', lines[13], '[mural.ink](https://mural.ink)')
eq('docx · table', lines.slice(15, 18), ['| a | b |', '| --- | --- |', '| 1 | 2 |'])
eq('docx · images are reported, not invented', docx.warnings, ['1 imagen omitida'])

const imported = await importDocument(file('El informe.docx', DOCX))
eq('docx · title comes from the file name', imported.title, 'El informe')
eq('docx · kind', imported.kind, 'docx')

// Word says "off" by overriding a style — that must not read as bold.
const OFF = zip({ 'word/document.xml': `<w:document><w:body>${P(R('normal', '<w:b w:val="0"/>'))}</w:body></w:document>` })
eq('docx · b w:val="0" is not bold', (await docxToMarkdown(OFF)).markdown.trim(), 'normal')

// ── OpenDocument ─────────────────────────────────────────────────────────────

const ODT = zip({
  'content.xml': `<office:document-content>
    <office:automatic-styles>
      <style:style style:name="T1"><style:text-properties fo:font-weight="bold"/></style:style>
    </office:automatic-styles>
    <office:body><office:text>
      <text:h text:outline-level="2">Título</text:h>
      <text:p>Hola <text:span text:style-name="T1">mundo</text:span></text:p>
      <text:list><text:list-item><text:p>uno</text:p></text:list-item></text:list>
    </office:text></office:body></office:document-content>`,
})
const odt = await odtToMarkdown(ODT)
eq('odt · heading level', odt.markdown.split('\n')[0], '## Título')
eq('odt · span emphasis', odt.markdown.split('\n')[2], 'Hola **mundo**')
eq('odt · list item', odt.markdown.split('\n')[4], '- uno')

// ── RTF ──────────────────────────────────────────────────────────────────────

const RTF = String.raw`{\rtf1\ansi{\fonttbl{\f0 Helvetica;}}\f0\fs24 Hola \b mundo\b0 \par Segunda l\'ednea\par}`
eq('rtf · text and bold', rtfToMarkdown(RTF).split('\n')[0], 'Hola **mundo**')
eq('rtf · escapes and paragraphs', rtfToMarkdown(RTF).split('\n')[1], 'Segunda línea')
eq('rtf · font table is dropped', rtfToMarkdown(RTF).includes('Helvetica'), false)

// ── Plain text ───────────────────────────────────────────────────────────────

eq('text · CRLF is normalized', (await importDocument(file('notas.txt', text('a\r\nb')))).markdown, 'a\nb')
eq('text · markdown keeps its kind', (await importDocument(file('README.md', text('# hola')))).kind, 'markdown')
eq('text · BOM is not content', decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69])), 'hi')
eq('text · UTF-16 is decoded', decodeText(new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00])), 'hi')
eq('text · latin-1 falls back instead of mojibake', decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 'café')
eq('text · a binary blob is not text', isProbablyText(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01])), false)
eq('text · an extensionless text file is', isProbablyText(text('hola mundo')), true)

// ── What we refuse, and how ──────────────────────────────────────────────────

await throws('refuses legacy .doc with a way out', () => importDocument(file('viejo.doc', text('x'))), '.docx')
await throws('refuses PDF with a reason', () => importDocument(file('x.pdf', text('%PDF-1.4'))), 'maquetación')
await throws('refuses a binary blob', () => importDocument(file('logo.bin', new Uint8Array([0, 1, 2, 3]))), 'no parece un archivo de texto')

console.log(failures === 0 ? '\nall ok' : `\n${failures} failing`)
process.exit(failures === 0 ? 0 : 1)

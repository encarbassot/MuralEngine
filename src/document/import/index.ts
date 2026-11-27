/**
 * import/ — any text document the user has on their computer, as our markdown.
 *
 * The rule the editor already lives by, applied to the front door: markdown is
 * the format, so importing is CONVERTING, once, into a note the user then owns.
 * Nothing keeps a link back to the original file — a note that silently depends
 * on a path in someone's Downloads folder is not local-first, it is broken on
 * the next device.
 *
 * What comes in:
 *
 *   .md .markdown .txt .text .log .csv .tsv .json .yml .html …   as text
 *   any text/* file, and anything that sniffs as text                as text
 *   .docx  (Word)                                                converted
 *   .odt   (LibreOffice / OpenDocument)                           converted
 *   .rtf   (TextEdit, WordPad, old exports)                       converted
 *
 * What does not, and says so plainly: `.doc` (the pre-2007 binary format — a
 * different, undocumented beast), `.pages`, and PDF. The message names the
 * format and suggests the export that works, which is more useful than a
 * silent page of mojibake.
 */

import { looksLikeZip } from './zip.js'
import { docxToMarkdown } from './docx.js'
import { odtToMarkdown } from './odt.js'
import { rtfToMarkdown } from './rtf.js'

export type ImportKind = 'markdown' | 'text' | 'docx' | 'odt' | 'rtf'

export interface ImportedDocument {
  /** Suggested note title: the document's file name, without its extension. */
  title: string
  /** The content, as markdown. */
  markdown: string
  kind: ImportKind
  /** What the conversion could not carry across. Empty for plain text. */
  warnings: string[]
}

/** What we can be handed: a browser File, or anything with a name and bytes. */
export interface ImportSource {
  name: string
  arrayBuffer: () => Promise<ArrayBuffer>
}

/** File extensions this accepts, for an `<input accept="…">`. Not a gate — the
 *  content is sniffed too, so an extensionless file still works. */
export const IMPORT_ACCEPT =
  '.md,.markdown,.txt,.text,.log,.csv,.tsv,.json,.yml,.yaml,.html,.htm,.xml,.rtf,.docx,.odt,text/*'

const TEXT_EXT = /\.(md|markdown|txt|text|log|csv|tsv|json|ya?ml|html?|xml|ini|conf|cfg|env|sql|ts|tsx|js|jsx|py|rb|go|rs|java|c|h|cpp|sh)$/i
const REFUSED: Array<[RegExp, string]> = [
  [/\.doc$/i, 'El .doc antiguo (Word 97-2003) es un formato binario distinto. Guárdalo como .docx o .rtf y vuelve a intentarlo.'],
  [/\.pages$/i, 'Pages no es un formato de texto abierto. Exporta a .docx o .txt desde Pages.'],
  [/\.pdf$/i, 'Un PDF es una maquetación, no un texto: lo que se extrae de él rara vez es la nota que quieres. Exporta el original a .docx o .txt.'],
  [/\.(xlsx|xls|numbers)$/i, 'Eso es una hoja de cálculo. Expórtala a .csv y ábrela como texto.'],
]

/** Read a document and hand back the note to create. Throws with a message
 *  meant for the user — the caller can show it as it comes. */
export async function importDocument(file: ImportSource): Promise<ImportedDocument> {
  const title = baseName(file.name)
  for (const [pattern, message] of REFUSED) {
    if (pattern.test(file.name)) throw new Error(message)
  }

  const bytes = new Uint8Array(await file.arrayBuffer())

  if (/\.docx$/i.test(file.name) || (looksLikeZip(bytes) && /\.(docx|dotx)$/i.test(file.name))) {
    const { markdown, warnings } = await docxToMarkdown(bytes)
    return { title, markdown, kind: 'docx', warnings }
  }
  if (/\.odt$/i.test(file.name)) {
    const { markdown, warnings } = await odtToMarkdown(bytes)
    return { title, markdown, kind: 'odt', warnings }
  }
  if (/\.rtf$/i.test(file.name) || startsWith(bytes, '{\\rtf')) {
    return { title, markdown: rtfToMarkdown(decodeText(bytes)), kind: 'rtf', warnings: [] }
  }
  // An office file with the wrong name still announces itself.
  if (looksLikeZip(bytes)) {
    const { markdown, warnings } = await docxToMarkdown(bytes).catch(() => odtToMarkdown(bytes))
    return { title, markdown, kind: 'docx', warnings }
  }

  const text = decodeText(bytes)
  if (!TEXT_EXT.test(file.name) && !isProbablyText(bytes)) {
    throw new Error(`"${file.name}" no parece un archivo de texto.`)
  }
  return {
    title,
    markdown: normalizeNewlines(text),
    kind: /\.(md|markdown)$/i.test(file.name) ? 'markdown' : 'text',
    warnings: [],
  }
}

// ── Text decoding ────────────────────────────────────────────────────────────

/** UTF-8 unless a BOM says otherwise. Latin-1 as the last resort, because a
 *  legacy .txt full of replacement characters is worse than a wrong accent. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0
  const strict = new TextDecoder('utf-8', { fatal: true })
  try {
    return strict.decode(bytes.subarray(start))
  } catch {
    return new TextDecoder('windows-1252').decode(bytes.subarray(start))
  }
}

/** No NUL bytes and few controls: the classic "is this text" test, and enough
 *  to let an extensionless file through. */
export function isProbablyText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 4096)
  if (sample.length === 0) return true
  let odd = 0
  for (const byte of sample) {
    if (byte === 0) return false
    if (byte < 9 || (byte > 13 && byte < 32)) odd++
  }
  return odd / sample.length < 0.05
}

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n')
}

function startsWith(bytes: Uint8Array, prefix: string): boolean {
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix.charCodeAt(i)) return false
  return true
}

function baseName(name: string): string {
  return name.replace(/\.[^./\\]+$/, '').replace(/^.*[/\\]/, '').trim() || 'Sin título'
}

export { docxToMarkdown } from './docx.js'
export { odtToMarkdown } from './odt.js'
export { rtfToMarkdown } from './rtf.js'

/**
 * rtf.ts — RTF into plain text (with the little markdown it can justify).
 *
 * RTF is what a "text file" turns out to be surprisingly often: the format
 * TextEdit, WordPad and old exports still write. It is a control-word soup, and
 * a faithful reader is a project of its own — what this does is take the text
 * out and keep bold/italic, which is the part a note needs.
 */

export function rtfToMarkdown(input: string): string {
  let out = ''
  let i = 0
  let bold = false
  let italic = false
  // Groups starting with \* are metadata (font tables, colour tables, generator
  // stamps) and are skipped whole, along with the destinations that only carry
  // markup for a reader we are not.
  const SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|object|themedata|datastore|generator|latentstyles|listtable|xmlnstbl)$/

  const emit = (text: string) => {
    if (!text) return
    if (bold) text = `**${text}**`
    if (italic) text = `*${text}*`
    out += text
  }

  while (i < input.length) {
    const ch = input[i]!
    if (ch === '{') {
      const word = /^\{(?:\\\*)?\\([a-z]+)/.exec(input.slice(i))?.[1]
      if (word && SKIP.test(word)) { i = skipGroup(input, i); continue }
      i++
    } else if (ch === '}') {
      i++
    } else if (ch === '\\') {
      const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(input.slice(i))
      if (m) {
        const [raw, word, arg] = m as unknown as [string, string, string | undefined]
        if (word === 'par' || word === 'line') out += '\n'
        else if (word === 'tab') out += '\t'
        else if (word === 'b') bold = arg !== '0'
        else if (word === 'i') italic = arg !== '0'
        else if (word === 'u' && arg) emit(String.fromCharCode(Number(arg) & 0xffff))
        i += raw.length
        continue
      }
      const hex = /^\\'([0-9a-fA-F]{2})/.exec(input.slice(i))
      if (hex) { emit(String.fromCharCode(parseInt(hex[1]!, 16))); i += 4; continue }
      // An escaped literal: \\ \{ \}
      emit(input[i + 1] ?? '')
      i += 2
    } else {
      const next = input.slice(i).search(/[\\{}]/)
      const chunk = next < 0 ? input.slice(i) : input.slice(i, i + next)
      emit(chunk.replace(/\r?\n/g, ''))
      i += chunk.length
    }
  }

  return out.replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

/** Past the matching `}` of the group starting at `from`. */
function skipGroup(input: string, from: number): number {
  let depth = 0
  for (let i = from; i < input.length; i++) {
    const ch = input[i]
    if (ch === '\\') { i++; continue }
    if (ch === '{') depth++
    else if (ch === '}') { depth--; if (depth === 0) return i + 1 }
  }
  return input.length
}

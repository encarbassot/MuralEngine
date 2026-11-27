// An article's body as plain values: from markdown, to markdown. For a host
// that keeps articles as text (a CMS collection, a file in content/) and for
// seeding the editor.

import { segmentText } from '../engine/segments.ts'
import { projectBuffer, type BufferElement } from '../buffer.ts'

/** Markdown → text elements, one per block (blank lines, fences, widget lines). */
export function elementsFromMarkdown(markdown: string, newId: () => string): BufferElement[] {
  return segmentText(markdown).map((seg) => ({
    id: newId(),
    kind: 'markdown',
    text: seg.text,
    doc: { placement: 'flow' },
  }))
}

/** The article's body as the one text the editor shows (widgets as their block lines). */
export function articleMarkdown(elements: BufferElement[]): string {
  return projectBuffer(elements).text
}

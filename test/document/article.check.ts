// The article editor and the block buffer it stands on.
// Run: npx tsx test/document/article.check.ts
//
// - the buffer: elements → one text with block ids → elements, ids kept, a
//   widget parked in the graveyard comes back when its line appears (this is
//   how the library inserts one), the host decides where a new one lands;
// - the library: only `fit: "flow"` widgets, search folds accents;
// - the editor renders (server-side: page, title, summary, library by module).

import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { segmentText } from '../../src/document/engine/segments.ts'
import { Graveyard, bufferLine, elementsFromSegments, projectBuffer, type BufferElement } from '../../src/document/buffer.ts'
import {
  ArticleEditor, ESSENTIALS, articleMarkdown, defineDocWidget, elementsFromMarkdown, flowLibrary, searchLibrary,
} from '../../src/document/article/index.ts'

let n = 0
const newId = () => `e${++n}`
const segs = (text: string, ids: Map<string, string>) =>
  segmentText(text).map((s) => ({ ...s, id: ids.get(s.text) ?? newId() }))

// ── Buffer round trip ─────────────────────────────────────────────────────────
const els = elementsFromMarkdown('# Hola\n\nPrimer párrafo.\n\nSegundo.', newId)
assert.equal(els.length, 3)
const proj = projectBuffer(els)
assert.equal(proj.text, '# Hola\n\nPrimer párrafo.\n\nSegundo.')
assert.deepEqual(proj.ids.map((i) => i.id), els.map((e) => e.id))
assert.equal(articleMarkdown(els), proj.text)

// Same text → the very same array (fast path).
const byText = new Map(els.map((e) => [e.text!, e.id]))
const graveyard = new Graveyard<BufferElement>()
const placed: string[] = []
const ctx = { graveyard, newId, place: (_s: BufferElement[], _p: string | undefined, kind: string) => { placed.push(kind); return { x: 0, y: 0 } } }
assert.equal(elementsFromSegments(segs(proj.text, byText), els, ctx), els)

// An edited paragraph keeps its id; a typed one is new and placed by the host.
const edited = elementsFromSegments(segs('# Hola\n\nPrimer párrafo, editado.\n\nSegundo.\n\nTercero.', byText), els, ctx)
assert.equal(edited.length, 4)
assert.equal(edited[0]!.id, els[0]!.id)
assert.equal(edited[3]!.text, 'Tercero.')
assert.ok(placed.includes('markdown'), 'the host placed the new block')

// A widget made first, parked, then named by its line: the element itself.
const widget: BufferElement = { id: 'w1', kind: 'widget', widget: { type: 'essentials/carousel', props: { images: [] } }, doc: { placement: 'flow' } }
const line = bufferLine(widget)!
assert.equal(line, '[essentials/carousel](mural:widget/w1)')
graveyard.bury(widget, line)
const withWidget = elementsFromSegments(
  segmentText(`# Hola\n\n${line}\n\nSegundo.`).map((s, i) => ({ ...s, id: [els[0]!.id, 'w1', els[2]!.id][i]! })),
  els, ctx,
)
assert.equal(withWidget[1]!.kind, 'widget')
assert.equal(withWidget[1]!.widget!.type, 'essentials/carousel')

// ── Library ───────────────────────────────────────────────────────────────────
const lib = flowLibrary([
  ESSENTIALS,
  { id: 'shop', label: 'Tienda', widgets: [
    defineDocWidget({ type: 'shop/banner', label: 'Banner', fit: 'fill' }),
    defineDocWidget({ type: 'shop/product', label: 'Producto', fit: 'flow' }),
  ] },
  { id: 'hero', label: 'Portadas', widgets: [defineDocWidget({ type: 'hero/full', label: 'Portada', fit: 'fill' })] },
])
assert.deepEqual(lib.map((m) => m.id), ['essentials', 'shop'], 'modules with no flow widget are not listed')
assert.deepEqual(lib[1]!.widgets.map((w) => w.type), ['shop/product'])
assert.deepEqual(searchLibrary(lib, 'CODIGO').flatMap((m) => m.widgets.map((w) => w.type)), ['essentials/code'])

// ── The editor renders ───────────────────────────────────────────────────────
const html = renderToString(createElement(ArticleEditor, {
  value: { title: 'Un artículo', summary: 'Resumen', elements: els },
  onChange: () => {},
  library: lib,
}))
for (const needle of ['mae-page', 'Un artículo', 'Resumen', 'Esenciales', 'Carrusel', 'Tienda', 'Producto', 'Biblioteca']) {
  assert.ok(html.includes(needle), `renders ${needle}`)
}
assert.ok(!html.includes('Portada'), 'fill-only widgets stay out')
console.log('✓ article: buffer round trip, library, render')

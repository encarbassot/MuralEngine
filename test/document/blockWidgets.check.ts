// Widget lines drawn as block widgets (engine/blockWidgets.ts) — MOUNTED.
// Run: npx tsx checks/blockWidgets.check.ts
//
// Same harness as mount.check.ts, for the same reason: a block decoration is
// only wrong at content-build time. Here the decoration is provided by a
// StateField, which CodeMirror allows — this check is what proves it keeps
// allowing it, that runs cover whole lines, that the plugin's inline card
// stands down, and that the edge keys delete one line at a time.

import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', { pretendToBeVisual: true })
const g = globalThis as unknown as Record<string, unknown>
g.window = dom.window
g.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
g.HTMLElement = dom.window.HTMLElement
g.Element = dom.window.Element
g.Node = dom.window.Node
g.DOMParser = dom.window.DOMParser
g.MutationObserver = dom.window.MutationObserver
g.ResizeObserver = dom.window.ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} }
g.getSelection = () => dom.window.getSelection()
g.getComputedStyle = dom.window.getComputedStyle
g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 0)
g.cancelAnimationFrame = (id: number) => clearTimeout(id)

const { EditorView } = await import('@codemirror/view')
const { EditorSelection } = await import('@codemirror/state')
const { cursorCharRight } = await import('@codemirror/commands')
const { createEditorState } = await import('../../src/document/engine/createEditorState.ts')
const { segments, getSegments } = await import('../../src/document/engine/segments.ts')
const { blockWidgets, widgetRuns } = await import('../../src/document/engine/blockWidgets.ts')
const { docKeymap } = await import('../../src/document/engine/docKeymap.ts')
const { pushRemoteDoc } = await import('../../src/document/engine/remote.ts')
const { moveBlock } = await import('../../src/document/engine/blockDrag.ts')

let failures = 0
function ok(name: string, pass: boolean, detail?: unknown) {
  if (pass) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}${detail === undefined ? '' : `\n  ${JSON.stringify(detail)}`}`) }
}

const doc = [
  '# Viaje',
  '',
  'Texto antes.',
  '',
  '[Ana](mural:contact/c-1)',
  '[Hotel](mural:contact/c-2)',
  '',
  '![foto](mural:file/e-9)',
  '',
  'Texto después con [chip](mural:contact/c-3) dentro.',
].join('\n')

const mounted: string[][] = []
let updates = 0
let destroyed = 0
let n = 0

try {
  const view = new EditorView({
    state: createEditorState({
      doc,
      onChange: () => {},
      decoConfig: { richFormatting: true },
      extensions: [
        segments({ newId: () => `w${++n}` }),
        docKeymap(),
        blockWidgets({
          mount(run, el) {
            mounted.push(run.lines.map((l) => l.text))
            el.textContent = `RUN:${run.lines.length}`
            return () => { destroyed++ }
          },
          update(run, el) {
            updates++
            el.textContent = `RUN:${run.lines.length}`
            return true
          },
          estimatedHeight: (run) => 96 * run.lines.length,
        }),
      ],
    }),
    parent: dom.window.document.getElementById('host')!,
  })
  ok('the editor mounts with block widgets on the dialect', true)

  const runs = widgetRuns(view.state)
  // Widget lines with only blank lines between them are ONE run (a row).
  ok('two contacts + an image with blank lines between = one run of three', runs.length === 1 && runs[0]!.lines.length === 3, runs.map((r) => r.lines.length))
  ok('a run covers whole lines', runs.every((r) => {
    const a = view.state.doc.lineAt(r.from)
    const b = view.state.doc.lineAt(r.to)
    return a.from === r.from && b.to === r.to
  }))
  ok('the host was asked to mount the run', mounted.length === 1, mounted)
  const html = view.dom.innerHTML
  ok('the block widget element is in the DOM', html.includes('mde-block-widget') && html.includes('RUN:3'))
  ok('the inline card stood down for the widget line', !html.includes('mde-instance-card'))
  ok('the chip inside a sentence is still a chip', html.includes('mde-instance-chip'))

  // Atomic: moving right from just before the run jumps over it.
  view.dispatch({ selection: EditorSelection.cursor(runs[0]!.from - 1) })
  cursorCharRight(view)
  cursorCharRight(view)
  const head = view.state.selection.main.head
  ok('the caret jumps over a run instead of entering it', head >= runs[0]!.to, { head, run: [runs[0]!.from, runs[0]!.to] })

  // Backspace at the start of the line after the run deletes ONE widget line.
  const after = view.state.doc.lineAt(runs[0]!.to + 1)
  view.dispatch({ selection: EditorSelection.cursor(after.from) })
  const backspace = new dom.window.KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })
  view.contentDOM.dispatchEvent(backspace)
  ok('Backspace after a run removes its last widget line only',
    !view.state.doc.toString().includes('mural:file/e-9') && view.state.doc.toString().includes('mural:contact/c-2'),
    view.state.doc.toString())
  ok('the run element was updated in place', updates >= 1 && destroyed === 0, { updates, destroyed })

  // Enter at the end of a paragraph opens a new block.
  const para = view.state.doc.line(3)
  view.dispatch({ selection: EditorSelection.cursor(para.to) })
  const before = getSegments(view.state).length
  view.contentDOM.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  view.dispatch({ changes: { from: view.state.selection.main.head, insert: 'Nuevo' } })
  ok('Enter opens a new block', getSegments(view.state).length === before + 1, getSegments(view.state).map((s) => s.text))
  ok('the paragraph kept its id', getSegments(view.state)[1]!.id === 'w2')

  // A remote push keeps ids, replaces only the middle and stays out of history.
  const idsBefore = getSegments(view.state).map((s) => s.id)
  const text = view.state.doc.toString().replace('Texto antes.', 'Texto antes, cambiado.')
  pushRemoteDoc(view, text)
  ok('remote push keeps every id', JSON.stringify(getSegments(view.state).map((s) => s.id)) === JSON.stringify(idsBefore))
  ok('remote push landed', view.state.doc.toString().includes('cambiado'))

  // Moving a block by its handle: text moves, id travels with it.
  const segsBefore = getSegments(view.state)
  const first = segsBefore[0]!
  const last = segsBefore[segsBefore.length - 1]!
  moveBlock(view, first, null)
  const segsAfter = getSegments(view.state)
  ok('the moved block is last now, same id, same text', segsAfter[segsAfter.length - 1]!.id === first.id && segsAfter[segsAfter.length - 1]!.text === first.text, segsAfter.map((s) => [s.id, s.text.slice(0, 12)]))
  ok('the others kept their ids and order', JSON.stringify(segsAfter.slice(0, -1).map((s) => s.id)) === JSON.stringify(segsBefore.slice(1).map((s) => s.id)))
  moveBlock(view, segsAfter[segsAfter.length - 1]!, getSegments(view.state)[0]!)
  ok('and back to the front', getSegments(view.state)[0]!.id === first.id)
  ok('moving needs no duplicate blank lines', !view.state.doc.toString().includes('\n\n\n'))
  void last

  view.destroy()
  ok('destroy tears the runs down', destroyed >= 1, destroyed)
} catch (e) {
  failures++
  console.log(`FAIL the editor threw: ${(e as Error).stack}`)
}

console.log(failures === 0 ? '\nall ok' : `\n${failures} failing`)
process.exit(failures === 0 ? 0 : 1)

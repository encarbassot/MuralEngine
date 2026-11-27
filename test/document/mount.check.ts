// The editor MOUNTS on a document that uses the dialect.
// Run: npx tsx checks/mount.check.ts
//
// Why this exists: the other checks cover the syntax as strings, which is where
// the rules live — but a decoration can be perfectly typed, bundle cleanly, and
// still make CodeMirror throw while it builds the content. That is exactly what
// happened with the instance card: `Decoration.replace({ block: true })` from a
// view plugin is a hard RangeError, invisible to tsc and to vite, and it takes
// the whole editor down for any document containing one.
//
// So: mount the real editor state on a document holding one of everything and
// assert it comes up. jsdom is enough — the failure is thrown while building
// the content, long before anything needs real layout.

import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', { pretendToBeVisual: true })
const g = globalThis as unknown as Record<string, unknown>
g.window = dom.window
g.document = dom.window.document
// `navigator` is a getter on modern node globals — defined, not assigned.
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
const { createEditorState } = await import('../../src/document/engine/createEditorState.ts')

let failures = 0
function ok(name: string, pass: boolean) {
  if (pass) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}`) }
}

// One of everything the dialect defines, plus the plain constructs around it.
const doc = [
  '# Nota',
  '',
  '- [x] hecho <!-- done:2026-09-12T09:15:04.120Z -->',
  '- [] suelto',
  '',
  '[Noa](mural:contact/c-8f2a19)',
  '',
  'Un [cronómetro](mural:timer/t1) dentro de una frase, y un [enlace](https://mural.ink).',
  '',
  '> cita',
  '',
  '```js',
  'const a = 1',
  '```',
].join('\n')

try {
  const view = new EditorView({
    state: createEditorState({ doc, onChange: () => {}, decoConfig: { richFormatting: true } }),
    parent: dom.window.document.getElementById('host')!,
  })
  ok('the editor mounts on a document using the whole dialect', true)
  const html = view.dom.innerHTML
  ok('an instance link alone on its line draws the card', html.includes('mde-instance-card'))
  ok('one inside a sentence draws the chip', html.includes('mde-instance-chip'))
  ok('the task checkbox is still there', html.includes('mde-checkbox') || html.includes('type="checkbox"'))
  view.destroy()
} catch (e) {
  failures++
  console.log(`FAIL the editor threw while building the content: ${(e as Error).message}`)
}

console.log(failures === 0 ? '\nall ok' : `\n${failures} failing`)
process.exit(failures === 0 ? 0 : 1)

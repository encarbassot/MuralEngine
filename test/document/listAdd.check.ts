// Assertions for the list "+ new" button's placement (engine/decorations.ts).
// Run: npx tsx checks/listAdd.check.ts
//
// This one needs a DOM, because the bug it guards against is a RENDERING one:
// `.mde-list-add` is a block element, so an inline widget at the end of the
// caret's line makes that line two rows tall and the caret is measured onto the
// button's row — you type on one line and your cursor sits on the next. jsdom
// has no layout, but it has the DOM: asserting WHICH line holds the button is
// enough to keep the rule ("never on a line with a caret in it") honest.

import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Range', 'DOMRect',
  'getComputedStyle', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'DocumentFragment',
  'Text', 'Event', 'KeyboardEvent', 'InputEvent', 'CompositionEvent', 'DataTransfer', 'ClipboardEvent']) {
  const value = (dom.window as unknown as Record<string, unknown>)[key]
  if (value === undefined) continue
  try { (globalThis as Record<string, unknown>)[key] = value }
  catch { Object.defineProperty(globalThis, key, { value, configurable: true }) }
}

const { EditorView } = await import('@codemirror/view')
const { EditorSelection } = await import('@codemirror/state')
const { createEditorState } = await import('../../src/document/engine/createEditorState.ts')
const { markdownKeymap } = await import('../../src/document/engine/keymaps.ts')

let failures = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got); const w = JSON.stringify(want)
  if (g === w) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`) }
}

function open(doc: string, caretLine: number) {
  const state = createEditorState({ doc, onChange: () => {} })
  const view = new EditorView({ state, parent: dom.window.document.body })
  view.dispatch({ selection: EditorSelection.single(view.state.doc.line(caretLine).to) })
  return view
}

/** 1-based line holding the "+ new" button, or null. */
function buttonLine(view: InstanceType<typeof EditorView>): number | null {
  const lines = [...view.dom.querySelectorAll('.cm-line')]
  const i = lines.findIndex((el) => el.querySelector('.mde-list-add'))
  return i < 0 ? null : i + 1
}
const caretLineOf = (view: InstanceType<typeof EditorView>) =>
  view.state.doc.lineAt(view.state.selection.main.head).number

const pressEnter = (view: InstanceType<typeof EditorView>) => {
  for (const b of markdownKeymap.filter((k: { key?: string }) => k.key === 'Enter')) if (b.run?.(view)) return
}

// ── The rule: never on a line the caret is in ────────────────────────────────
{
  const view = open('- [ ] una\n- [ ] dos', 1)
  eq('caret on an earlier item → button under the last one', buttonLine(view), 2)
  view.dispatch({ selection: EditorSelection.single(view.state.doc.line(2).to) })
  eq('caret on the last item → no button', buttonLine(view), null)
  view.destroy()
}

// ── The regression: typing the first character of a fresh item ───────────────
// The old guard only skipped an EMPTY last item, so the button reappeared —
// inside the caret's own line — as soon as you typed.
{
  const view = open('- [x] hecha', 1)
  pressEnter(view)
  eq('right after Enter → no button', buttonLine(view), null)
  view.dispatch(view.state.replaceSelection('s'))
  eq('after typing on the new item → still no button', buttonLine(view), null)
  eq('and the caret is on that item', caretLineOf(view), 2)
  view.destroy()
}

// ── Stamped lines behave like any other ──────────────────────────────────────
{
  const view = open('- [x] hecha <!-- done:2026-09-01T10:00:00.000Z -->\n- [ ] otra', 2)
  eq('caret on the last item, stamped list → no button', buttonLine(view), null)
  view.dispatch({ selection: EditorSelection.single(view.state.doc.line(1).to) })
  eq('caret moved up → button comes back', buttonLine(view), 2)
  view.destroy()
}

// ── A list that is not where the caret is keeps its button ───────────────────
{
  const view = open('- una\n- dos\n\ntexto suelto', 2)
  eq('plain bullets, caret on the last item → no button', buttonLine(view), null)
  view.dispatch({ selection: EditorSelection.single(view.state.doc.line(1).to) })
  eq('plain bullets, caret above → button on the last item', buttonLine(view), 2)
  view.destroy()
}

console.log(failures === 0 ? '\nall ok' : `\n${failures} failing`)
process.exit(failures === 0 ? 0 : 1)

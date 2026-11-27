// Block identity over one buffer (engine/segments.ts).
// Run: npx tsx checks/segments.check.ts
//
// No DOM: EditorState alone runs fields, effects and history. What is asserted
// is the contract the host builds on — an id follows its block through typing,
// splitting, merging, deleting, undoing and being named by the host.

import { EditorState } from '@codemirror/state'
import { history, undo, redo } from '@codemirror/commands'
import { segments, segmentText, getSegments, setSegmentIds } from '../../src/document/engine/segments.ts'

let failures = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`) }
}

// ── segmentText ──────────────────────────────────────────────────────────────
{
  const texts = (s: string) => segmentText(s).map((b) => [b.text, b.widget])
  eq('blank lines separate blocks', texts('Uno\n\nDos\nsigue\n\n\nTres'), [['Uno', false], ['Dos\nsigue', false], ['Tres', false]])
  eq('a fence with blank lines is one block', texts('```\na\n\nb\n```\n\nx'), [['```\na\n\nb\n```', false], ['x', false]])
  eq('~~~ fences too', texts('~~~\na\n\nb\n~~~'), [['~~~\na\n\nb\n~~~', false]])
  eq('a heading ends the block before it and is its own', texts('intro\n# T\ntexto'), [['intro', false], ['# T', false], ['texto', false]])
  eq('a widget line is its own block even without blank lines', texts('texto\n[Ana](mural:contact/c-1)\nmás'), [['texto', false], ['[Ana](mural:contact/c-1)', true], ['más', false]])
  eq('an image alone on its line is a widget', texts('![foto](mural:file/e-1)'), [['![foto](mural:file/e-1)', true]])
  eq('a link in a sentence is text', texts('ver [Ana](mural:contact/c-1) hoy'), [['ver [Ana](mural:contact/c-1) hoy', false]])
  eq('a widget-looking line inside a fence is code', texts('```\n[Ana](mural:contact/c-1)\n```'), [['```\n[Ana](mural:contact/c-1)\n```', false]])
  eq('a list is one block', texts('- a\n- b\n- [ ] c'), [['- a\n- b\n- [ ] c', false]])
  eq('empty text has no blocks', texts(''), [])
  eq('offsets are right', segmentText('ab\n\ncd').map((b) => [b.from, b.to]), [[0, 2], [4, 6]])
}

// ── The field ────────────────────────────────────────────────────────────────
let n = 0
const newId = () => `id${++n}`
function make(doc: string) {
  return EditorState.create({ doc, extensions: [history(), segments({ newId })] })
}
const ids = (s: EditorState) => getSegments(s).map((x) => x.id)
const texts = (s: EditorState) => getSegments(s).map((x) => x.text)

{
  n = 0
  let s = make('Uno\n\nDos\n\nTres')
  eq('fresh ids at create', ids(s), ['id1', 'id2', 'id3'])

  // Typing inside the middle block.
  s = s.update({ changes: { from: 5, insert: 'x' } }).state
  eq('typing keeps ids', ids(s), ['id1', 'id2', 'id3'])
  eq('and the text follows', texts(s), ['Uno', 'xDos', 'Tres'])

  // Typing at the very start of a block.
  s = s.update({ changes: { from: 0, insert: '# ' } }).state
  eq('typing before the first char keeps the id', ids(s), ['id1', 'id2', 'id3'])

  // Split the middle block with a blank line.
  const mid = s.doc.toString().indexOf('xDos') + 2
  s = s.update({ changes: { from: mid, insert: '\n\n' } }).state
  eq('split: first half keeps the id, second is new', ids(s), ['id1', 'id2', 'id4', 'id3'])
  eq('split texts', texts(s), ['# Uno', 'xD', 'os', 'Tres'])

  // Merge them back by deleting the blank line.
  s = s.update({ changes: { from: mid, to: mid + 2 } }).state
  eq('merge: the first id survives', ids(s), ['id1', 'id2', 'id3'])

  // Delete the last block entirely.
  const start = s.doc.toString().lastIndexOf('Tres')
  s = s.update({ changes: { from: start - 2, to: s.doc.length } }).state
  eq('deleting a block drops its id', ids(s), ['id1', 'id2'])

  // Delete the middle block by selecting from its start through the next
  // block's start: the later block must keep ITS id.
  s = make('A\n\nB\n\nC')
  const b = s.doc.toString().indexOf('B')
  const c = s.doc.toString().indexOf('C')
  const before = ids(s)
  s = s.update({ changes: { from: b, to: c } }).state
  eq('deleting through to the next block keeps the later id', ids(s), [before[0], before[2]])
}

// ── Undo / redo restore ids ──────────────────────────────────────────────────
{
  n = 0
  const s0 = make('Uno\n\nDos')
  const [a, b] = ids(s0)
  // Apply through a fake view: undo/redo are commands over {state, dispatch}.
  let s = s0
  const view = { get state() { return s }, dispatch(tr: { state: EditorState }) { s = tr.state } }
  s = s.update({ changes: { from: 5, to: 8 }, userEvent: 'delete' }).state
  eq('block gone', ids(s), [a])
  undo(view as never)
  eq('undo brings the same id back', ids(s), [a, b])
  redo(view as never)
  eq('redo removes it again', ids(s), [a])
  undo(view as never)
  eq('and undo again restores it', ids(s), [a, b])
}

// ── The host names blocks ────────────────────────────────────────────────────
{
  n = 0
  let s = make('Uno\n\nDos\n\nTres')
  s = s.update({ effects: setSegmentIds.of([{ pos: 0, id: 'el-a' }, { pos: 5, id: 'el-b' }]) }).state
  eq('explicit ids win, uncovered blocks get fresh ones', ids(s), ['el-a', 'el-b', 'id4'])
  s = s.update({ changes: { from: 5, insert: 'y' } }).state
  eq('explicit ids then follow edits', ids(s), ['el-a', 'el-b', 'id4'])
  // Naming in the same transaction as a full replacement.
  s = s.update({
    changes: { from: 0, to: s.doc.length, insert: 'A\n\nB' },
    effects: setSegmentIds.of([{ pos: 0, id: 'x' }, { pos: 3, id: 'y' }]),
  }).state
  eq('replace + name in one dispatch', ids(s), ['x', 'y'])
}

// ── Paste ────────────────────────────────────────────────────────────────────
{
  n = 0
  let s = make('Hola')
  s = s.update({ changes: { from: 4, insert: '\n\nUno\n\n- a\n- b\n\nAdiós' }, userEvent: 'input.paste' }).state
  eq('a multi-paragraph paste is many blocks', texts(s), ['Hola', 'Uno', '- a\n- b', 'Adiós'])
  eq('the block pasted into keeps its id', ids(s)[0], 'id1')
}

// ── Widget lines ─────────────────────────────────────────────────────────────
{
  n = 0
  let s = make('Texto\n\n[Ana](mural:contact/c-1)\n\nMás')
  eq('widget flag', getSegments(s).map((x) => x.widget), [false, true, false])
  const w = getSegments(s)[1]!
  s = s.update({ changes: { from: w.from, to: w.to + 2 } }).state
  eq('deleting the widget line drops its id only', ids(s), ['id1', 'id3'])
}

if (failures > 0) { console.error(`\n${failures} failure(s)`); process.exit(1) }
console.log('\nall ok')

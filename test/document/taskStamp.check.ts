// Assertions for the done-stamp dialect rule (engine/stamp.ts + taskStamp.ts).
// Run: npx tsx checks/taskStamp.check.ts
//
// Only the string layer is covered here — it is where the rules live. The
// CodeMirror half (hiding, atomic ranges, the transaction filter) applies these
// same functions to changed lines.

import { readDoneStamp, stripDoneStamp, formatDoneStamp } from '../../src/document/engine/stamp.ts'
import { normalizeDoneStamp } from '../../src/document/engine/taskStamp.ts'
import { isEmptyTaskLine, matchTaskLine, taskPrefixLike } from '../../src/document/engine/tasks.ts'

let failures = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`) }
}

const ISO = '2026-09-01T10:00:00.000Z'
const now = () => new Date('2026-09-12T10:00:00.000Z')
const stamped = (text: string, iso = ISO) => `${text}${formatDoneStamp(iso)}`

// ── Reading ──────────────────────────────────────────────────────────────────
eq('reads the instant', readDoneStamp(stamped('- [x] pan')), ISO)
eq('no stamp → null', readDoneStamp('- [x] pan'), null)
eq('tolerates loose spacing', readDoneStamp('- [x] pan <!--done:' + ISO + '-->'), ISO)
eq('strip leaves the line as written', stripDoneStamp(stamped('- [x] pan')), '- [x] pan')
eq('strip keeps the user’s own trailing spaces', stripDoneStamp(stamped('- [x] pan  ')), '- [x] pan  ')

// ── Rule 1: a checked line carries exactly one stamp, at the end ─────────────
eq('checking stamps the line', normalizeDoneStamp('- [x] pan', now), stamped('- [x] pan', now().toISOString()))
eq('an existing stamp is never refreshed', normalizeDoneStamp(stamped('- [x] pan'), now), stamped('- [x] pan'))
eq('already normal → byte-identical (no edit)', normalizeDoneStamp(stamped('- [x] pan'), now) === stamped('- [x] pan'), true)
eq('text typed after the stamp joins the line', normalizeDoneStamp(stamped('- [x] pan') + 'x', now), stamped('- [x] panx'))
eq('two stamps collapse into one', normalizeDoneStamp(stamped(stamped('- [x] pan'), '2026-01-01T00:00:00.000Z'), now), stamped('- [x] pan'))
eq('idempotent', normalizeDoneStamp(normalizeDoneStamp('- [x] pan', now), now), stamped('- [x] pan', now().toISOString()))

// ── Rule 2: unchecking clears it ─────────────────────────────────────────────
eq('unchecking clears the stamp', normalizeDoneStamp('- [ ] pan <!-- done:' + ISO + ' -->', now), '- [ ] pan')
eq('the terse box too', normalizeDoneStamp('- [] pan <!-- done:' + ISO + ' -->', now), '- [] pan')

// ── Rule 3: no checkbox, no stamp ────────────────────────────────────────────
eq('deleting the box clears the stamp', normalizeDoneStamp('pan <!-- done:' + ISO + ' -->', now), 'pan')
eq('a plain bullet too', normalizeDoneStamp('- pan <!-- done:' + ISO + ' -->', now), '- pan')
eq('a line that never had one is untouched', normalizeDoneStamp('- [ ] pan', now), '- [ ] pan')
eq('prose is untouched', normalizeDoneStamp('hola mundo', now), 'hola mundo')

// ── The bare box: `[] pan` is a task without a bullet ────────────────────────
eq('bare box parses', matchTaskLine('[] pan')?.bullet, '')
eq('bare box, GFM style', matchTaskLine('[ ] pan')?.box, '[ ]')
eq('bare checked box', matchTaskLine('[x] pan')?.checked, true)
eq('bare box may be indented', matchTaskLine('  [] pan')?.indent, '  ')
eq('bare box needs a gap or EOL', matchTaskLine('[x]: url'), null)
eq('a link is not a box', matchTaskLine('[ ](http://x)'), null)
eq('bare box offsets', (({ boxStart, boxEnd, contentStart }) => [boxStart, boxEnd, contentStart])(matchTaskLine('[ ] pan')!), [0, 3, 4])
eq('bare box continues bare', taskPrefixLike(matchTaskLine('[] pan')!), '[] ')
eq('bulleted box continues bulleted', taskPrefixLike(matchTaskLine('  - [x] pan')!), '  - [ ] ')
eq('bare check stamps the line', normalizeDoneStamp('[x] pan', now), stamped('[x] pan', now().toISOString()))
eq('bare uncheck clears it', normalizeDoneStamp('[] pan <!-- done:' + ISO + ' -->', now), '[] pan')

// ── It stays a task line for everything else ─────────────────────────────────
eq('the box still parses', matchTaskLine(stamped('- [x] pan'))?.checked, true)
eq('a stamped empty item is still empty', isEmptyTaskLine(stamped('- [x] ')), true)
eq('a stamped item with text is not', isEmptyTaskLine(stamped('- [x] pan')), false)


// ── The live rules: the transaction filter, run on a real EditorState ────────
// No DOM needed — the normalizer is state-level, so every case below is exactly
// what happens in the editor when the checkbox, a keymap or a keystroke fires.

import { EditorState, EditorSelection } from '@codemirror/state'
import { taskStamps } from '../../src/document/engine/taskStamp.ts'

const FIXED = new Date('2026-09-12T10:00:00.000Z')
const state = (doc: string, selection?: number) =>
  EditorState.create({
    doc,
    ...(selection === undefined ? {} : { selection: EditorSelection.single(selection) }),
    extensions: [taskStamps({ now: () => FIXED })],
  })

// Ticking the box (what CheckboxWidget dispatches) stamps the line.
{
  const s0 = state('- [ ] pan')
  const s1 = s0.update({ changes: { from: 2, to: 5, insert: '[x]' } }).state
  eq('live · tick stamps the line', s1.doc.toString(), stamped('- [x] pan', FIXED.toISOString()))

  // …and unticking clears it, in one transaction.
  const s2 = s1.update({ changes: { from: 2, to: 5, insert: '[ ]' } }).state
  eq('live · untick clears it', s2.doc.toString(), '- [ ] pan')
}

// Deleting the checkbox takes the stamp with it.
{
  const doc = stamped('- [x] pan', FIXED.toISOString())
  const s1 = state(doc).update({ changes: { from: 2, to: 6, insert: '' } }).state
  eq('live · no box, no stamp', s1.doc.toString(), '- pan')
}

// Typing at the end of the line: the character lands BEFORE the invisible
// comment and the caret follows it — the stamp is pushed back to the end.
{
  const doc = stamped('- [x] pan', FIXED.toISOString())
  const s0 = state(doc, doc.length)
  // Real typing moves the caret with the insertion — that is what the editor
  // dispatches, and what the correction then has to map correctly.
  const tr = s0.update({ changes: { from: doc.length, insert: 'a' }, selection: { anchor: doc.length + 1 } })
  eq('live · typing keeps the stamp last', tr.state.doc.toString(), stamped('- [x] pana', FIXED.toISOString()))
  eq('live · caret stays on the text', tr.state.selection.main.head, '- [x] pana'.length)
}

// A line nobody stamped is never touched, not even a checked one being edited.
{
  const s1 = state('hola').update({ changes: { from: 4, insert: ' mundo' } }).state
  eq('live · prose untouched', s1.doc.toString(), 'hola mundo')
}

console.log(failures === 0 ? '\nall ok' : `\n${failures} failing`)
process.exit(failures === 0 ? 0 : 1)

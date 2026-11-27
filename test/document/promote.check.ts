// Assertions for "a list item becomes its own note" (engine/promote.ts).
// Run: npx tsx checks/promote.check.ts
//
// The string layer only. noteLinks.ts applies the plan on Cmd+click.

import { planPromotion } from '../../src/document/engine/promote.ts'

let failures = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`) }
}

const doc = [
  '- Trip to Rome',
  '  - book flight',
  '',
  '  - hotel near Termini',
  '    - ask for a quiet room',
  '- Groceries',
]

// ── The words become the title, the nested items move into the body ─────────
const p = planPromotion(doc, 0)
eq('title = the words', p && p.kind === 'promote' && p.title, 'Trip to Rome')
eq('children move, dedented', p && p.kind === 'promote' && p.body,
  '- book flight\n\n- hotel near Termini\n  - ask for a quiet room')
eq('…up to the last deeper line', p && p.kind === 'promote' && p.lastChildLine, 4)
eq('the words, by offset', p && p.kind === 'promote' && [p.textFrom, p.textTo], [2, 14])

// ── No children: only the line ──────────────────────────────────────────────
const g = planPromotion(doc, 5)
eq('a leaf has an empty body', g && g.kind === 'promote' && [g.body, g.lastChildLine], ['', 5])

// ── A trailing blank line is not a child ────────────────────────────────────
const t = planPromotion(['- a', '  - b', '', 'after'], 0)
eq('trailing blank stays', t && t.kind === 'promote' && t.lastChildLine, 1)

// ── Marker, task box and done stamp stay on the line ────────────────────────
const task = planPromotion(['- [x] call the plumber <!-- done:2026-10-12T09:00:00Z -->'], 0)
eq('task: only the words', task && task.kind === 'promote' && [task.title, task.textFrom, task.textTo], ['call the plumber', 6, 22])
const ord = planPromotion(['1. first'], 0)
eq('ordered item', ord && ord.kind === 'promote' && ord.title, 'first')

// ── Already a link to a thing: open it ──────────────────────────────────────
eq('a note link opens', planPromotion(['- [Rome](mural:note/n-7)'], 0),
  { kind: 'open', ref: { kind: 'note', id: 'n-7', label: 'Rome' } })
// A web link is just words: it can be promoted like any text.
eq('a web link is words', planPromotion(['- [x](https://a.b)'], 0)?.kind, 'promote')

// ── Not an item, or nothing to promote ──────────────────────────────────────
eq('prose', planPromotion(['just a line'], 0), null)
eq('empty item', planPromotion(['- '], 0), null)
eq('empty task', planPromotion(['- [ ] '], 0), null)

console.log(failures === 0 ? '\nall ok' : `\n${failures} failing`)
process.exit(failures === 0 ? 0 : 1)

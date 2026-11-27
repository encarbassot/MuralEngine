// Assertions for the instance-link dialect rule (engine/instance.ts).
// Run: npx tsx checks/instance.check.ts
//
// The string layer only — it is where the rule lives. The CodeMirror half (the
// card widget, the chip, the drop) reads these same functions.

import {
  INSTANCE_SCHEME,
  formatInstanceLink,
  matchInstanceLine,
  parseInstanceHref,
} from '../../src/document/engine/instance.ts'

let failures = 0
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got)
  const w = JSON.stringify(want)
  if (g === w) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`) }
}

const ref = { kind: 'contact', id: 'c-8f2a19', label: 'Noa' }

// ── It is a markdown link, and nothing else ─────────────────────────────────
eq('written as a link', formatInstanceLink(ref), '[Noa](mural:contact/c-8f2a19)')
eq('the scheme is the marker', formatInstanceLink(ref).includes(INSTANCE_SCHEME), true)

// ── Round trip ──────────────────────────────────────────────────────────────
eq('round trip', matchInstanceLine(formatInstanceLink(ref)), ref)
eq('href → kind + id', parseInstanceHref('mural:contact/c-8f2a19'), { kind: 'contact', id: 'c-8f2a19' })
eq('another kind', matchInstanceLine(formatInstanceLink({ kind: 'timer', id: 't1', label: 'Foco' })), { kind: 'timer', id: 't1', label: 'Foco' })

// ── Other links are not ours ────────────────────────────────────────────────
eq('http is not an instance', parseInstanceHref('https://mural.ink/x'), null)
eq('a plain link line is not a card', matchInstanceLine('[Mural](https://mural.ink)'), null)
eq('no id → not an instance', parseInstanceHref('mural:contact/'), null)
eq('no kind → not an instance', parseInstanceHref('mural:/c-1'), null)

// ── The card case is a line that is NOTHING but the link ────────────────────
eq('leading text → not a card', matchInstanceLine('hola [Noa](mural:contact/c-8f2a19)'), null)
eq('trailing text → not a card', matchInstanceLine('[Noa](mural:contact/c-8f2a19) hola'), null)
eq('surrounding blanks are fine', matchInstanceLine('   [Noa](mural:contact/c-8f2a19)  '), ref)

// ── Labels are free text; ids and kinds are encoded ─────────────────────────
eq(
  'brackets in a name are escaped and read back',
  matchInstanceLine(formatInstanceLink({ kind: 'contact', id: 'c1', label: 'Ana [la vecina]' })),
  { kind: 'contact', id: 'c1', label: 'Ana [la vecina]' },
)
eq(
  'a newline in a name cannot break the link',
  formatInstanceLink({ kind: 'contact', id: 'c1', label: 'Ana\nPérez' }),
  '[Ana Pérez](mural:contact/c1)',
)
eq(
  'an id with a slash survives',
  matchInstanceLine(formatInstanceLink({ kind: 'file', id: 'a/b c', label: 'doc' })),
  { kind: 'file', id: 'a/b c', label: 'doc' },
)
eq('an empty label falls back to the kind', formatInstanceLink({ kind: 'contact', id: 'c1', label: '' }), '[contact](mural:contact/c1)')

// ── A place inside the thing ────────────────────────────────────────────────
eq(
  'an anchor points at a block inside a document',
  formatInstanceLink({ kind: 'mural', id: 'm-12', label: 'Bloque', anchor: 'e-7' }),
  '[Bloque](mural:mural/m-12#e-7)',
)
eq('and reads back', parseInstanceHref('mural:mural/m-12#e-7'), { kind: 'mural', id: 'm-12', anchor: 'e-7' })
eq('no anchor, no field', parseInstanceHref('mural:mural/m-12'), { kind: 'mural', id: 'm-12' })
eq('an empty fragment is no anchor', parseInstanceHref('mural:mural/m-12#'), { kind: 'mural', id: 'm-12' })
eq(
  'anchored links round trip',
  matchInstanceLine(formatInstanceLink({ kind: 'mural', id: 'm-12', label: 'Bloque', anchor: 'e-7' })),
  { kind: 'mural', id: 'm-12', anchor: 'e-7', label: 'Bloque' },
)

// ── The older spelling murales documented, read but never written ───────────
eq('mural://<id> is a mural', parseInstanceHref('mural://m-12'), { kind: 'mural', id: 'm-12' })
eq('…with a block', parseInstanceHref('mural://m-12#e-7'), { kind: 'mural', id: 'm-12', anchor: 'e-7' })
eq('…and it is rewritten to the canonical form', formatInstanceLink({ kind: 'mural', id: 'm-12', label: 'M' }), '[M](mural:mural/m-12)')
eq('an empty legacy id is not a link', parseInstanceHref('mural://'), null)

console.log(failures === 0 ? '\nall ok' : `\n${failures} failing`)
process.exit(failures === 0 ? 0 : 1)

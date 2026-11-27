// A todo box comes with its space (engine/tasks.ts taskBoxClose).
// Run: npx tsx checks/taskBoxSpace.check.ts
//
// `[` + `]` at the head of a line draws a checkbox. Without the space after
// it, the first letter typed (`[]pan`) is no longer a box and the checkbox
// disappears under the caret — so closing the box types the space too.

import assert from 'node:assert/strict'
import { taskBoxClose, matchTaskLine } from '../../src/document/engine/tasks'

const type = (before: string, after = '') => {
  const insert = taskBoxClose(before, after) ?? ']'
  return before + insert + after
}

assert.equal(type('['), '[] ', 'a bare box gets its space')
assert.equal(type('[ '), '[ ] ', 'the spaced box too')
assert.equal(type('[x'), '[x] ', 'and a done one')
assert.equal(type('- ['), '- [] ', 'after a bullet')
assert.equal(type('  * ['), '  * [] ', 'indented, any bullet')
assert.equal(type('[', ' pan'), '[] pan', 'a space already there is not doubled')
assert.equal(type('[', 'pan'), '[] pan', 'text right after the caret gets its space too')
assert.equal(type('ver [enlace'), 'ver [enlace]', 'a bracket mid-line is just a bracket')
assert.equal(type('[abc'), '[abc]', 'a link label is not a box')
assert.ok(matchTaskLine(type('[') + 'pan'), 'typing after it keeps the checkbox')

console.log('✓ taskBoxSpace.check')

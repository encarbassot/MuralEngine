#!/usr/bin/env node
// The document editor's checks (test/document/*.check.ts): each one a script
// that mounts the real editor state in jsdom or asserts the dialect as strings,
// and exits non-zero when something broke. The core's own tests are vitest
// (`npm test`); this runs both, then the build.
//
//   npm run check
//
// Drawn with the console kit (@muralink/console; CONSOLE_KIT names its folder,
// by default ML/_other/repos/console-kit next to this checkout): at a terminal,
// the steps view; without one, or without the kit, plain «▸ ✗ ✓» lines.
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const here = resolve(import.meta.dirname, '..')
const kitDir = resolve(here, process.env.CONSOLE_KIT ?? '../../_other/repos/console-kit')
const kit = await import(pathToFileURL(resolve(kitDir, 'dist/node.js')).href).catch(() => null)
const steps = kit?.steps ?? (async (_title, fn) => fn({
  step: (t) => console.log(`▸ ${t}`), detail: (t) => console.log(`  ${t}`), fail: (t) => console.log(`✗ ${t}`), done: (t) => console.log(`✓ ${t}`),
}))

/** Runs a command; resolves to its exit code and the tail of what it printed. */
function run(cmd, args) {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd: here, env: process.env })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { out += d })
    child.on('close', (code) => done({ code: code ?? 1, tail: out.trim().split('\n').slice(-6).join('\n') }))
  })
}

let failed = 0
await steps('MuralEngine · checks', async (r) => {
  const gate = async (name, cmd, args) => {
    r.step(name)
    const { code, tail } = await run(cmd, args)
    if (code !== 0) { failed++; r.fail(`${name}\n${tail}`) }
  }
  await gate('Tipos (tsc)', 'npx', ['tsc', '--noEmit'])
  await gate('Núcleo (vitest)', 'npx', ['vitest', 'run'])
  const checks = readdirSync(resolve(here, 'test/document')).filter((f) => f.endsWith('.check.ts')).sort()
  for (const f of checks) await gate(`Editor · ${f.replace('.check.ts', '')}`, 'node', ['--import', 'tsx', '--import', './test/cssHook.mjs', `test/document/${f}`])
  await gate('Build (tsup)', 'npx', ['tsup'])
  if (failed) r.fail(`${failed} fallo(s)`)
  else r.done(`todo en verde · ${checks.length} checks del editor`)
}, { name: 'mural-engine-check' })
process.exit(failed ? 1 : 0)

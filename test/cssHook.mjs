// A module loader hook that turns any `.css` (or `.css?inline`) import into an empty module, so a
// check can load the editor's React surfaces (they import their stylesheets) under plain node.
// Used as `node --import tsx --import ./test/cssHook.mjs` (scripts/check.mjs). From muralink-cms sdk/checks.
import { register } from 'node:module'
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier.endsWith('.css') || specifier.endsWith('.css?inline')) return { url: 'css:' + specifier, shortCircuit: true }
  return next(specifier, context)
}
export async function load(url, context, next) {
  if (url.startsWith('css:')) return { format: 'module', source: 'export default {}', shortCircuit: true }
  return next(url, context)
}
`), import.meta.url)

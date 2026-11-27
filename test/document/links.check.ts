// Bare urls become links; the link bubble reads and writes `[label](href)`.
// Run: npx tsx checks/links.check.ts
//
// The string layer (engine/links.ts) carries the rules. The CodeMirror half is
// driven for real in jsdom: type a url, a space, and read the document back.

import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', { pretendToBeVisual: true })
const g = globalThis as unknown as Record<string, unknown>
g.window = dom.window
g.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
g.HTMLElement = dom.window.HTMLElement
g.Element = dom.window.Element
g.Node = dom.window.Node
g.MutationObserver = dom.window.MutationObserver
g.ResizeObserver = dom.window.ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} }
g.getSelection = () => dom.window.getSelection()
g.getComputedStyle = dom.window.getComputedStyle
g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(Date.now()), 0)
g.cancelAnimationFrame = (id: number) => clearTimeout(id)
// jsdom has no layout; CodeMirror measures on the next frame. Empty rects.
const R = dom.window.Range.prototype as unknown as Record<string, unknown>
R.getClientRects = () => []
R.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 })

const { EditorView } = await import('@codemirror/view')
const { undo } = await import('@codemirror/commands')
const { createEditorState } = await import('../../src/document/engine/createEditorState.ts')
const { findBareUrls, formatLink, parseLink, linkHref, linkLabel } = await import('../../src/document/engine/links.ts')

let failures = 0
function eq(name: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got)
  const b = JSON.stringify(want)
  if (a === b) console.log(`ok   ${name}`)
  else { failures++; console.log(`FAIL ${name}\n  got  ${a}\n  want ${b}`) }
}
const urls = (t: string) => findBareUrls(t).map((u) => u.url)

// ── Finding ──────────────────────────────────────────────────────────────────
eq('www', urls('mira www.google.com hoy'), ['www.google.com'])
eq('https with path', urls('https://x.dev/a?b=1#c'), ['https://x.dev/a?b=1#c'])
eq('trailing period is the sentence’s', urls('ve a www.google.com.'), ['www.google.com'])
eq('rawTo keeps the punctuation', findBareUrls('www.google.com.')[0]?.rawTo, 15)
eq('www alone is not a url', urls('www. y www.google'), [])
eq('file names are not urls', urls('abre notas.txt'), [])
eq('inside a hand-written link: skipped', urls('[a](www.google.com)'), [])
eq('inside brackets: skipped', urls('[www.google.com]'), [])
eq('after a quote: found', urls('"www.google.com"'), ['www.google.com'])

// ── Reading and writing ──────────────────────────────────────────────────────
eq('format as typed', formatLink('www.google.com', 'www.google.com'), '[www.google.com](www.google.com)')
eq('label brackets escaped', formatLink('a [b]', 'x.com'), '[a \\[b\\]](x.com)')
eq('href spaces and parens encoded', formatLink('a', 'x.com/a b(c)'), '[a](x.com/a%20b%28c%29)')
eq('parse', parseLink('[Google](www.google.com)'), { label: 'Google', href: 'www.google.com' })
eq('parse round-trips escapes', parseLink(formatLink('a [b]', 'x.com')), { label: 'a [b]', href: 'x.com' })
eq('parse with title', parseLink('[a](https://x.com "t")'), { label: 'a', href: 'https://x.com' })
eq('not a link', parseLink('hola'), null)
eq('www opens over https', linkHref('www.google.com'), 'https://www.google.com')
eq('schemes left alone', linkHref('mailto:a@b.c'), 'mailto:a@b.c')
eq('label drops scheme and www', linkLabel('https://www.google.com/asjdaihbf'), 'google.com/asjdaihbf')
eq('label drops a trailing slash', linkLabel('http://x.dev/'), 'x.dev')
eq('label of www alone', linkLabel('www.google.com'), 'google.com')

// ── In the editor ────────────────────────────────────────────────────────────
const tick = () => new Promise((r) => setTimeout(r, 0))

function mount(doc = '') {
  const view = new EditorView({
    state: createEditorState({ doc, onChange: () => {} }),
    parent: document.getElementById('host')!,
  })
  view.dispatch({ selection: { anchor: doc.length } })
  return view
}
function type(view: InstanceType<typeof EditorView>, text: string) {
  for (const ch of text) {
    const at = view.state.selection.main.head
    view.dispatch({ changes: { from: at, insert: ch }, selection: { anchor: at + 1 }, userEvent: 'input.type' })
  }
}

{
  const v = mount('mira ')
  type(v, 'www.google.com')
  await tick()
  eq('still typing: untouched', v.state.doc.toString(), 'mira www.google.com')
  type(v, ' ')
  await tick()
  eq('space links it, read short', v.state.doc.toString(), 'mira [google.com](www.google.com) ')
  eq('caret stays after the space', v.state.selection.main.head, v.state.doc.length)
  undo(v)
  eq('undo gives the plain text back', v.state.doc.toString(), 'mira www.google.com ')
  type(v, 'y')
  await tick()
  eq('an un-linked url is not re-linked by typing elsewhere', v.state.doc.toString(), 'mira www.google.com y')
  v.destroy()
}
{
  const v = mount('')
  type(v, 'www.google.com.')
  await tick()
  eq('a trailing dot waits', v.state.doc.toString(), 'www.google.com.')
  type(v, ' ')
  await tick()
  eq('then links without the dot', v.state.doc.toString(), '[google.com](www.google.com). ')
  v.destroy()
}
{
  const v = mount('')
  v.dispatch({ changes: { from: 0, insert: 'https://x.dev' }, selection: { anchor: 13 }, userEvent: 'input.paste' })
  await tick()
  eq('a paste links at once', v.state.doc.toString(), '[x.dev](https://x.dev)')
  eq('caret after the pasted link', v.state.selection.main.head, v.state.doc.length)
  v.destroy()
}
{
  const v = mount('mira ')
  v.dispatch({ changes: { from: 5, insert: 'https://www.google.com/asjdaihbf' }, selection: { anchor: 37 }, userEvent: 'input.paste' })
  await tick()
  eq('a pasted address reads short, opens in full', v.state.doc.toString(), 'mira [google.com/asjdaihbf](https://www.google.com/asjdaihbf)')
  v.destroy()
}
{
  const v = mount('`')
  type(v, 'www.google.com` ')
  await tick()
  eq('inline code is left alone', v.state.doc.toString(), '`www.google.com` ')
  v.destroy()
}
{
  const v = mount('```\n')
  type(v, 'www.google.com\n')
  await tick()
  eq('fenced code is left alone', v.state.doc.toString(), '```\nwww.google.com\n')
  v.destroy()
}

// ── The bubble ───────────────────────────────────────────────────────────────
{
  const v = mount('ver [Google](www.google.com) ya')
  const bubble = () => v.dom.querySelector('.mde-link-bubble')
  v.dispatch({ selection: { anchor: 1 } })
  await tick()
  eq('no bubble outside a link', bubble() === null, true)
  v.dispatch({ selection: { anchor: 8 } })
  await tick()
  eq('caret inside a link: bubble', bubble() !== null, true)
  eq('it shows the href', bubble()?.querySelector('.mde-link-bubble-url')?.textContent, 'www.google.com')
  ;(bubble()?.querySelector('.mde-bt-bubble[aria-label="Editar enlace"]') as HTMLButtonElement | null)?.click()
  await tick()
  const inputs = Array.from(bubble()?.querySelectorAll('input') ?? []) as HTMLInputElement[]
  eq('the pen opens a two-field form', inputs.map((i) => i.value), ['Google', 'www.google.com'])
  inputs[0]!.value = 'Buscador'
  inputs[1]!.value = 'https://duckduckgo.com'
  bubble()?.querySelector('form')?.dispatchEvent(new dom.window.Event('submit', { cancelable: true }))
  await tick()
  eq('saving rewrites the link', v.state.doc.toString(), 'ver [Buscador](https://duckduckgo.com) ya')
  eq('and closes the bubble', bubble() === null, true)
  v.destroy()
}
{
  const v = mount('ver [Google](www.google.com) ya')
  const bubble = () => v.dom.querySelector('.mde-link-bubble')
  v.dispatch({ selection: { anchor: 8 } })
  await tick()
  eq('no browser tooltips: no title attribute', bubble()?.querySelectorAll('.mde-bt [title]').length, 0)
  eq('no tooltip before a rest', bubble()?.querySelector('.mde-bt-tip.is-shown'), null)
  eq('only copy has a ⋯ badge', bubble()?.querySelectorAll('.mde-bt-badge').length, 1)
  ;(bubble()?.querySelector('.mde-bt-badge') as HTMLButtonElement).click()
  eq('the badge opens a branch', Array.from(bubble()?.querySelectorAll('.mde-bt-branch .mde-bt-bubble') ?? []).map((b) => b.getAttribute('aria-label')), ['Copiar texto del enlace', 'Copiar como markdown'])
  const first = bubble()?.querySelector('.mde-bt-branch .mde-bt-bubble') as HTMLElement
  first.dispatchEvent(new dom.window.MouseEvent('mouseenter'))
  await new Promise((r) => setTimeout(r, 300))
  eq('still nothing at 0.3 s', bubble()?.querySelector('.mde-bt-tip.is-shown'), null)
  await new Promise((r) => setTimeout(r, 400))
  eq('its title after 0.6 s', bubble()?.querySelector('.mde-bt-tip.is-shown')?.textContent, 'Copiar texto del enlace')
  first.dispatchEvent(new dom.window.MouseEvent('mouseleave'))
  eq('gone when the pointer leaves', bubble()?.querySelector('.mde-bt-tip.is-shown'), null)
  ;(bubble()?.querySelector('.mde-bt-badge') as HTMLButtonElement).click()
  eq('the badge again closes it', bubble()?.querySelector('.mde-bt-branch'), null)
  v.destroy()
}

{
  const v = mount('ver [Google](www.google.com) ya')
  v.dispatch({ selection: { anchor: 0 } })
  await tick()
  const bubble = () => v.dom.querySelector('.mde-link-bubble')
  const a = v.contentDOM.querySelector('.mde-link') as HTMLElement
  eq('the link is drawn', a !== null, true)
  const click = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
  a.dispatchEvent(click)
  await tick()
  eq('a click never follows the link', click.defaultPrevented, true)
  eq('a click opens the bubble', bubble() !== null, true)
  eq('open, copy, share, edit', Array.from(bubble()?.querySelectorAll(':scope > .mde-bt > .mde-bt-row > .mde-bt-item > .mde-bt-bubble, .mde-bt-bubble') ?? []).map((b) => b.getAttribute('aria-label')).filter((l, i, all) => all.indexOf(l) === i), ['Abrir enlace', 'Copiar dirección del enlace', 'Compartir enlace', 'Editar enlace'])
  const opened: string[] = []
  const realOpen = window.open
  ;(window as unknown as { open: (u: string) => null }).open = (u: string) => { opened.push(u); return null }
  ;(bubble()?.querySelector('.mde-bt-bubble[aria-label="Abrir enlace"]') as HTMLButtonElement).click()
  eq('only ↗ opens it, over https', opened, ['https://www.google.com'])
  window.open = realOpen
  v.destroy()
}

if (failures) { console.log(`\n${failures} failing`); process.exit(1) }
console.log('\nall links checks pass')

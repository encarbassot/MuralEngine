/**
 * linkBubble.ts — the bubble over a link: open it, copy it, share it, edit it.
 *
 * A click on a link never follows it: it opens this bubble (so does a hover,
 * or the caret inside one). A small panel hangs under the link, built like the
 * app's context menu (packages/ui ContextMenu): a row of round icon-only
 * bubbles floating on nothing — ↗ open, ⧉ copy (its ⋯ badge branches into copy
 * text / copy as markdown; bubbleTree.ts), share, ✎ edit — above a card that
 * shows where the link goes. The pen turns that same card into a two-field
 * form, Texto + Enlace; Enter saves, Escape backs out. Only ↗ opens the link.
 *
 * The panel is a CodeMirror tooltip, so the editor positions it, flips it when
 * there is no room below and keeps it on the link while scrolling. Its DOM is
 * plain elements: this package stays free of any Muralink import, and the look
 * is copied through the theme's tokens (--bg-elevated, --border, --accent).
 *
 * Instance links (`mural:`) have their own card and never get this bubble.
 */

import { StateEffect, StateField, Prec, type EditorState, type Extension } from '@codemirror/state'
import { EditorView, ViewPlugin, keymap, showTooltip, type TooltipView, type ViewUpdate } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { parseInstanceHref } from './instance'
import { formatLink, linkHref, parseLink } from './links'
import { createBubbleTree } from './bubbleTree'
import { et } from '../strings'

interface Bubble {
  from: number
  to: number
  /**
   * Opened by the mouse resting (closes when it leaves), by a click (until a
   * press elsewhere) or by the caret (while inside).
   */
  via: 'hover' | 'click' | 'caret'
  editing: boolean
}

const setBubble = StateEffect.define<Bubble | null>()

/** The plain web link around `pos`, or null. */
function linkAt(state: EditorState, pos: number, side: -1 | 1): { from: number; to: number } | null {
  for (let n: any = syntaxTree(state).resolveInner(pos, side); n; n = n.parent) {
    if (n.name === 'Image') return null
    if (n.name !== 'Link') continue
    const link = parseLink(state.sliceDoc(n.from, n.to))
    if (!link || parseInstanceHref(link.href)) return null
    return { from: n.from, to: n.to }
  }
  return null
}

/** The link the caret is strictly inside, on an editable surface. */
function caretLink(state: EditorState): { from: number; to: number } | null {
  if (!state.facet(EditorView.editable)) return null
  const sel = state.selection.main
  if (!sel.empty) return null
  const link = linkAt(state, sel.head, -1) ?? linkAt(state, sel.head, 1)
  return link && link.from < sel.head && sel.head < link.to ? link : null
}

const bubbleField = StateField.define<Bubble | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setBubble)) return e.value
    if (value && tr.docChanged) {
      const from = tr.changes.mapPos(value.from, 1)
      const to = tr.changes.mapPos(value.to, -1)
      value = to > from ? { ...value, from, to } : null
    }
    // The caret decides only while nobody is typing into the form.
    if (tr.selection && !value?.editing) {
      const at = caretLink(tr.state)
      if (at) return { ...at, via: 'caret', editing: false }
      if (value?.via === 'caret') return null
      // The keys walked the caret off it (a press elsewhere is onOutside's).
      if (value?.via === 'click' && !tr.isUserEvent('select.pointer')) {
        const head = tr.state.selection.main.head
        if (head < value.from || head > value.to) return null
      }
    }
    return value
  },
  provide: (f) => showTooltip.from(f, (b) => (b ? { pos: b.from, end: b.to, above: false, create: createBubble } : null)),
})

// ── The panel ────────────────────────────────────────────────────────────────

const PEN = ['M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z', 'm13.5 6.5 4 4']
const EXTERNAL = ['M14 4h6v6', 'M20 4 10 14', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5']
const COPY = ['M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1Z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1']
const TEXT = ['M5 6V5h14v1', 'M12 5v14', 'M9 19h6']
const HASH = ['M9 4 7 20M17 4l-2 16M4 9h16M3 15h16']
const SHARE = ['M12 3v12', 'm7 8 5-5 5 5', 'M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6']

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = cls
  if (text != null) node.textContent = text
  return node
}

/** Clipboard write that also works where the async API is refused. */
function copyText(text: string): void {
  const fallback = () => {
    const t = document.createElement('textarea')
    t.value = text
    t.style.position = 'fixed'
    t.style.opacity = '0'
    document.body.appendChild(t)
    t.select()
    try { document.execCommand('copy') } catch { /* nothing more to try */ }
    t.remove()
  }
  try {
    const p = navigator.clipboard?.writeText(text)
    if (p) p.catch(fallback)
    else fallback()
  } catch { fallback() }
}

function createBubble(view: EditorView): TooltipView {
  const dom = el('div', 'mde-link-bubble')
  let shown: string | null = null
  let focusField: HTMLInputElement | null = null

  /** The link as it is NOW — the tree is built once, its verbs read this. */
  const current = () => {
    const b = view.state.field(bubbleField, false)
    const source = b ? view.state.sliceDoc(b.from, b.to) : ''
    return { b, source, link: parseLink(source) }
  }

  const editable = view.state.facet(EditorView.editable)
  const tree = createBubbleTree([
    {
      id: 'open',
      title: et('openLink'),
      icon: EXTERNAL,
      onSelect: () => {
        const { link } = current()
        if (link) window.open(linkHref(link.href), '_blank', 'noopener,noreferrer')
      },
    },
    {
      id: 'copy',
      title: et('copyLinkAddress'),
      icon: COPY,
      onSelect: () => {
        const { link } = current()
        if (!link) return
        copyText(linkHref(link.href))
        return et('addressCopied')
      },
      children: [
        {
          id: 'copy-text',
          title: et('copyLinkText'),
          icon: TEXT,
          onSelect: () => {
            const { link } = current()
            if (!link) return
            copyText(link.label)
            return et('textCopied')
          },
        },
        {
          id: 'copy-markdown',
          title: et('copyMarkdown'),
          icon: HASH,
          onSelect: () => {
            const { source } = current()
            if (!source) return
            copyText(source)
            return et('markdownCopied')
          },
        },
      ],
    },
    {
      id: 'share',
      title: et('shareLink'),
      icon: SHARE,
      onSelect: () => {
        const { link } = current()
        if (!link) return
        const url = linkHref(link.href)
        // The phone's share sheet; where there is none, the address is copied.
        if (typeof navigator.share === 'function') {
          navigator.share({ title: link.label, url }).catch(() => { /* dismissed */ })
          return
        }
        copyText(url)
        return et('addressCopied')
      },
    },
    ...(editable ? [{
      id: 'edit',
      title: et('editLink'),
      icon: PEN,
      onSelect: () => {
        const { b } = current()
        if (b) view.dispatch({ effects: setBubble.of({ ...b, editing: !b.editing }) })
      },
    }] : []),
  ])

  // Editing, or opened by a click: a press anywhere else is "never mind".
  const onOutside = (e: PointerEvent) => {
    if (dom.contains(e.target as Node)) return
    const b = view.state.field(bubbleField, false)
    if (!b?.editing && b?.via !== 'click') return
    if (!b.editing && (e.target as Element | null)?.closest?.('.mde-link') && view.contentDOM.contains(e.target as Node)) return
    view.dispatch({ effects: setBubble.of(null) })
  }

  function render() {
    const { b, source, link } = current()
    if (!b || !link) return
    const key = `${b.editing}|${source}`
    if (key === shown) return
    shown = key

    tree.setPressed('edit', b.editing)
    const card = el('div', 'mde-link-bubble-card')
    focusField = null
    if (!b.editing) {
      const a = el('a', 'mde-link-bubble-url', link.href || '(sin enlace)')
      a.href = linkHref(link.href)
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.title = link.href
      card.appendChild(a)
    } else {
      card.appendChild(editForm(view, b, link))
      focusField = card.querySelector('input')
    }
    dom.replaceChildren(tree.el, card)
    if (focusField) requestAnimationFrame(() => { focusField?.focus(); focusField?.select() })
  }

  render()
  return {
    dom,
    mount() {
      document.addEventListener('pointerdown', onOutside, true)
      dom.addEventListener('mouseleave', () => hoverOf(view)?.leave())
      dom.addEventListener('mouseenter', () => hoverOf(view)?.stay())
    },
    update(u: ViewUpdate) {
      if (u.docChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(setBubble)))) render()
    },
    destroy() {
      tree.destroy()
      document.removeEventListener('pointerdown', onOutside, true)
    },
  }
}

function editForm(view: EditorView, b: Bubble, link: { label: string; href: string }): HTMLFormElement {
  const form = el('form', 'mde-link-bubble-form')
  const field = (label: string, value: string, placeholder: string) => {
    const wrap = el('label', 'mde-link-bubble-field')
    wrap.appendChild(el('span', 'mde-link-bubble-label', label))
    const input = el('input', 'mde-link-bubble-input')
    input.value = value
    input.placeholder = placeholder
    input.spellcheck = false
    wrap.appendChild(input)
    form.appendChild(wrap)
    return input
  }
  const text = field('Texto', link.label, 'Lo que se lee')
  const href = field('Enlace', link.href, 'www.ejemplo.com')

  const back = () => {
    const now = view.state.field(bubbleField, false)
    if (now) view.dispatch({ effects: setBubble.of({ ...now, editing: false }) })
    view.focus()
  }

  const actions = el('div', 'mde-link-bubble-actions')
  const cancel = el('button', 'mde-link-bubble-action', 'Cancelar')
  cancel.type = 'button'
  cancel.addEventListener('click', back)
  const save = el('button', 'mde-link-bubble-action mde-link-bubble-action-primary', 'Guardar')
  save.type = 'submit'
  actions.append(cancel, save)
  form.appendChild(actions)

  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back() }
  })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const now = view.state.field(bubbleField, false) ?? b
    const target = href.value.trim()
    const label = text.value.trim() || target
    // No address left: the words stay, the link goes.
    const insert = target ? formatLink(label, target) : label
    view.dispatch({
      changes: { from: now.from, to: now.to, insert },
      selection: { anchor: now.from + insert.length },
      effects: setBubble.of(null),
      userEvent: 'input.link',
    })
    view.focus()
  })
  return form
}

// ── Hover ────────────────────────────────────────────────────────────────────
// Show after a short rest on a link; hide a little after the pointer leaves
// both the link and the panel, so the gap between them can be crossed.

const SHOW_DELAY = 250
const HIDE_DELAY = 300

class LinkHover {
  private showTimer = 0
  private hideTimer = 0

  constructor(private readonly view: EditorView) {
    view.contentDOM.addEventListener('mousemove', this.onMove)
    view.contentDOM.addEventListener('mouseleave', this.onLeave)
  }

  private get current(): Bubble | null {
    return this.view.state.field(bubbleField, false) ?? null
  }

  private onMove = (e: MouseEvent) => {
    const target = (e.target as Element | null)?.closest?.('.mde-link') as HTMLElement | null
    if (!target) { this.leave(); return }
    let pos: number
    try { pos = this.view.posAtDOM(target) } catch { return }
    const at = linkAt(this.view.state, pos, 1) ?? linkAt(this.view.state, pos + 1, -1)
    if (!at) { this.leave(); return }
    const cur = this.current
    if (cur && cur.from === at.from && cur.to === at.to) { this.stay(); return }
    if (cur?.editing) return
    clearTimeout(this.hideTimer)
    clearTimeout(this.showTimer)
    this.showTimer = window.setTimeout(() => {
      if (this.current?.editing) return
      this.view.dispatch({ effects: setBubble.of({ ...at, via: 'hover', editing: false }) })
    }, SHOW_DELAY)
  }

  private onLeave = () => this.leave()

  /** The pointer is on the link or the panel: keep it. */
  stay() {
    clearTimeout(this.hideTimer)
    clearTimeout(this.showTimer)
    this.hideTimer = 0
  }

  /** The pointer left: close a hover bubble soon, unless it comes back. */
  leave() {
    clearTimeout(this.showTimer)
    const cur = this.current
    if (!cur || cur.via !== 'hover' || cur.editing || this.hideTimer) return
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = 0
      const now = this.current
      if (now && now.via === 'hover' && !now.editing) this.view.dispatch({ effects: setBubble.of(null) })
    }, HIDE_DELAY)
  }

  destroy() {
    clearTimeout(this.showTimer)
    clearTimeout(this.hideTimer)
    this.view.contentDOM.removeEventListener('mousemove', this.onMove)
    this.view.contentDOM.removeEventListener('mouseleave', this.onLeave)
  }
}

const hoverPlugin = ViewPlugin.fromClass(LinkHover)

// ── Click ────────────────────────────────────────────────────────────────────
// The link is drawn as a real <a> (so it reads and copies as one), but a click
// on it must not leave the page: it opens the bubble instead.

// A DOM listener, not domEventHandlers: CodeMirror hands those nothing from
// inside a widget, and the pretty-mode link is one.

class LinkClick {
  constructor(private readonly view: EditorView) {
    view.contentDOM.addEventListener('click', this.onClick)
  }

  private onClick = (e: MouseEvent) => {
    const target = (e.target as Element | null)?.closest?.('.mde-link') as HTMLElement | null
    if (!target || e.button !== 0) return
    // An instance link (`mural:`) or a link we cannot place: still never navigate.
    e.preventDefault()
    let pos: number
    try { pos = this.view.posAtDOM(target) } catch { return }
    const at = linkAt(this.view.state, pos, 1) ?? linkAt(this.view.state, pos + 1, -1)
    if (!at) return
    const cur = this.view.state.field(bubbleField, false)
    if (cur?.editing && cur.from === at.from) return
    this.view.dispatch({ effects: setBubble.of({ ...at, via: 'click', editing: false }) })
  }

  destroy() {
    this.view.contentDOM.removeEventListener('click', this.onClick)
  }
}

const linkClick = ViewPlugin.fromClass(LinkClick)

function hoverOf(view: EditorView): LinkHover | null {
  return view.plugin(hoverPlugin)
}

/** The whole feature: state, panel, hover, and Escape to dismiss. */
export function linkBubble(): Extension {
  return [
    bubbleField,
    hoverPlugin,
    linkClick,
    Prec.high(keymap.of([{
      key: 'Escape',
      run: (view) => {
        if (!view.state.field(bubbleField, false)) return false
        view.dispatch({ effects: setBubble.of(null) })
        return true
      },
    }])),
  ]
}

/**
 * bubbleTree.ts — the RECURSIVE BUBBLE MENU, framework-free.
 *
 * A row of round, icon-only bubbles floating on nothing (the look of the app's
 * context menu, packages/ui ContextMenu). Any bubble may carry CHILDREN: it
 * then wears a small "⋯" badge on its top-right corner, and the badge opens its
 * branch — a new row of bubbles growing ABOVE it, tied to it by a line. A
 * child can have children of its own: the menu is a tree, of whatever depth
 * each branch needs, and only one branch per level is open at a time.
 *
 *   • The bubble itself runs its default verb (copy → copy the address); the
 *     badge is the way into the variants (copy the text, copy as markdown).
 *   • A bubble with children and no verb of its own opens its branch.
 *
 * NAMES ON A REST. A bubble has no visible label: resting the pointer on one
 * for 0.6 s shows its title in a small chip — above it, or below, or beside,
 * whichever covers no other bubble. It is our tooltip, so the browser's own
 * (`title`) is never set; the name lives in aria-label.
 *
 * Plain DOM on purpose: @muralink/editor imports nothing of Muralink, and the
 * link bubble (linkBubble.ts) is its first user. The model (BubbleNode) is kept
 * the shape of @muralink/ui's MenuBubble plus `children`, so the app's menus
 * can grow the same tree.
 */

import { et } from '../strings'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** How long the pointer rests on a bubble before its title shows. */
export const BUBBLE_TOOLTIP_DELAY_MS = 600
/** Air between a bubble and its tooltip. */
const GAP = 6

export interface BubbleNode {
  id: string
  /** Accessible name and the tooltip shown on a 0.6 s rest. */
  title: string
  /** Line-icon paths on the 24-unit grid (same as @muralink/ui icons.tsx). */
  icon: string[]
  /**
   * The bubble's own verb. Return a short text to flash it as feedback
   * ("Copiado"). Absent with children: a click opens the branch.
   */
  onSelect?: () => string | void
  children?: BubbleNode[]
  pressed?: boolean
}

export interface BubbleTreeHandle {
  el: HTMLElement
  setPressed: (id: string, pressed: boolean) => void
  /** Close every open branch. */
  collapse: () => void
  destroy: () => void
}

/** A 24-unit line icon, same grid and stroke as @muralink/ui icons.tsx. */
export function lineIcon(paths: string[], size = 15): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  for (const [k, v] of Object.entries({
    width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  })) svg.setAttribute(k, v)
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path')
    p.setAttribute('d', d)
    svg.appendChild(p)
  }
  return svg
}

const MORE = ['M6 12h.01M12 12h.01M18 12h.01']

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = cls
  if (text != null) node.textContent = text
  return node
}

interface Entry {
  node: BubbleNode
  wrap: HTMLElement
  bubble: HTMLButtonElement
  badge?: HTMLButtonElement
}

interface Level {
  row: HTMLElement
  nodes: Entry[]
  /** The node whose branch is open on this level, with that branch. */
  open: { id: string; level: Level; branch: HTMLElement } | null
}

type Rect = { left: number; top: number; right: number; bottom: number }
const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

export function createBubbleTree(nodes: BubbleNode[]): BubbleTreeHandle {
  const buttons = new Map<string, HTMLButtonElement>()
  const host = el('div', 'mde-bt')
  const tip = el('div', 'mde-bt-tip')
  tip.setAttribute('aria-hidden', 'true')
  let tipTimer = 0
  let flashTimer = 0

  function hideTip() {
    clearTimeout(tipTimer)
    tip.classList.remove('is-shown', 'is-feedback')
  }

  /** Show `text` next to `target`: above, below, right, left — the first spot that covers no bubble. */
  function showTip(target: HTMLElement, text: string, feedback = false) {
    tip.textContent = text
    tip.classList.toggle('is-feedback', feedback)
    tip.classList.add('is-shown')
    if (!tip.isConnected) host.appendChild(tip)
    const origin = host.getBoundingClientRect()
    const t = target.getBoundingClientRect()
    const w = tip.offsetWidth
    const h = tip.offsetHeight
    const cx = t.left + t.width / 2
    const cy = t.top + t.height / 2
    const spots: Rect[] = [
      { left: cx - w / 2, top: t.top - GAP - h, right: cx + w / 2, bottom: t.top - GAP },
      { left: cx - w / 2, top: t.bottom + GAP, right: cx + w / 2, bottom: t.bottom + GAP + h },
      { left: t.right + GAP, top: cy - h / 2, right: t.right + GAP + w, bottom: cy + h / 2 },
      { left: t.left - GAP - w, top: cy - h / 2, right: t.left - GAP, bottom: cy + h / 2 },
    ]
    const others = Array.from(host.querySelectorAll('.mde-bt-bubble, .mde-bt-badge'))
      .filter((b) => b !== target && !target.contains(b))
      .map((b) => b.getBoundingClientRect())
    const spot = spots.find((r) => !others.some((o) => overlaps(r, o))) ?? spots[0]!
    tip.style.left = `${spot.left - origin.left}px`
    tip.style.top = `${spot.top - origin.top}px`
  }

  /** Our tooltip, after a rest. Never the browser's: no `title` anywhere. */
  function hover(target: HTMLElement, text: () => string) {
    target.addEventListener('mouseenter', () => {
      clearTimeout(tipTimer)
      if (tip.classList.contains('is-feedback')) return
      tipTimer = window.setTimeout(() => showTip(target, text()), BUBBLE_TOOLTIP_DELAY_MS)
    })
    target.addEventListener('mouseleave', () => {
      if (!tip.classList.contains('is-feedback')) hideTip()
    })
  }

  function flash(target: HTMLElement, text: string) {
    clearTimeout(tipTimer)
    clearTimeout(flashTimer)
    showTip(target, text, true)
    flashTimer = window.setTimeout(hideTip, 1200)
  }

  function close(level: Level) {
    if (!level.open) return
    close(level.open.level)
    const { id, branch } = level.open
    branch.remove()
    const entry = level.nodes.find((e) => e.node.id === id)
    entry?.badge?.setAttribute('aria-expanded', 'false')
    entry?.wrap.classList.remove('is-open')
    level.open = null
  }

  let first: Level

  /** `root` is the bubble on the first row this level hangs from — feedback lands there. */
  function build(list: BubbleNode[], root: HTMLElement | null): Level {
    const level: Level = { row: el('div', 'mde-bt-row'), nodes: [], open: null }

    for (const node of list) {
      const wrap = el('span', 'mde-bt-node')
      const bubble = el('button', 'mde-bt-bubble')
      bubble.type = 'button'
      bubble.setAttribute('aria-label', node.title)
      if (node.pressed) bubble.setAttribute('aria-pressed', 'true')
      bubble.appendChild(lineIcon(node.icon))
      buttons.set(node.id, bubble)
      wrap.appendChild(bubble)
      const entry: Entry = { node, wrap, bubble }
      const anchor = root ?? bubble

      const toggle = () => {
        hideTip()
        if (level.open?.id === node.id) { close(level); return }
        close(level)
        const child = build(node.children!, anchor)
        const branch = el('div', 'mde-bt-branch')
        branch.appendChild(child.row)
        wrap.appendChild(branch)
        wrap.classList.add('is-open')
        entry.badge?.setAttribute('aria-expanded', 'true')
        level.open = { id: node.id, level: child, branch }
      }

      if (node.children?.length) {
        const badge = el('button', 'mde-bt-badge')
        badge.type = 'button'
        badge.setAttribute('aria-label', et('moreOptionsOf', { name: node.title }))
        badge.setAttribute('aria-expanded', 'false')
        badge.appendChild(lineIcon(MORE, 10))
        badge.addEventListener('mousedown', (e) => e.preventDefault())
        badge.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggle() })
        hover(badge, () => et('moreOptions'))
        wrap.appendChild(badge)
        entry.badge = badge
      }

      // Keep the host's focus and caret where they are.
      bubble.addEventListener('mousedown', (e) => e.preventDefault())
      bubble.addEventListener('click', (e) => {
        e.preventDefault()
        hideTip()
        if (!node.onSelect) { if (node.children?.length) toggle(); return }
        const feedback = node.onSelect()
        // A leaf deep in a branch: the branch has done its job.
        if (root) close(first)
        if (feedback) flash(anchor, feedback)
      })
      hover(bubble, () => node.title)

      level.nodes.push(entry)
      level.row.appendChild(wrap)
    }
    return level
  }

  first = build(nodes, null)
  host.appendChild(first.row)

  return {
    el: host,
    setPressed(id, pressed) {
      const b = buttons.get(id)
      if (!b) return
      if (pressed) b.setAttribute('aria-pressed', 'true')
      else b.removeAttribute('aria-pressed')
    },
    collapse: () => close(first),
    destroy() { clearTimeout(tipTimer); clearTimeout(flashTimer) },
  }
}

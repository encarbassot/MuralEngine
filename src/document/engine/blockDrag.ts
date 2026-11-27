/**
 * blockDrag.ts — a handle in the gutter moves a block.
 *
 * Every block (segments.ts) gets a `⠿` on its first line. Dragging it and
 * releasing over another block moves the block's text there — one
 * transaction, one undo — and the block keeps its id (the host's record
 * follows it). Text, cards, anything: a block is a block.
 *
 * Pointer events, not HTML5 drag: the browser's drag image and drop rules
 * are for moving data between apps; here it is one document rearranging.
 */

import { EditorView, GutterMarker, ViewPlugin, gutter, type ViewUpdate } from '@codemirror/view'
import { RangeSet, type Extension } from '@codemirror/state'
import { getSegments, segmentText, segmentsConfig, segmentsField, setSegmentIds, type Segment } from './segments'

class HandleMarker extends GutterMarker {
  constructor(readonly id: string) {
    super()
  }

  override eq(other: HandleMarker): boolean {
    return other.id === this.id
  }

  override toDOM(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'mde-block-handle'
    el.title = 'Arrastrar para mover el bloque'
    el.textContent = '⠿'
    el.setAttribute('data-block', this.id)
    return el
  }
}

/** Where a drop lands: before this block, or at the very end. */
function dropTarget(view: EditorView, clientY: number, moving: Segment): { before: Segment | null } {
  const segs = getSegments(view.state).filter((s) => s.id !== moving.id)
  for (const s of segs) {
    const rect = view.coordsAtPos(s.from)
    const end = view.coordsAtPos(s.to)
    if (!rect || !end) continue
    const mid = (rect.top + end.bottom) / 2
    if (clientY < mid) return { before: s }
  }
  return { before: null }
}

/** Move `moving` so it sits before `before` (or last). */
export function moveBlock(view: EditorView, moving: Segment, before: Segment | null): boolean {
  const doc = view.state.doc.toString()
  const segs = getSegments(view.state)
  const others = segs.filter((s) => s.id !== moving.id)
  const at = before ? others.findIndex((s) => s.id === before.id) : others.length
  if (before && at < 0) return false
  // Already there.
  const current = segs.findIndex((s) => s.id === moving.id)
  if ((before && current + 1 === segs.findIndex((s) => s.id === before.id)) || (!before && current === segs.length - 1)) return false

  // Rebuild the buffer from its blocks, in the new order, one blank line
  // between blocks. Anything outside the blocks (extra blank lines) is
  // normalised away — it carried no content.
  const order = [...others.slice(0, at), moving, ...others.slice(at)]
  const texts = order.map((s) => doc.slice(s.from, s.to))
  const next = texts.join('\n\n')
  const isWidgetLine = view.state.facet(segmentsConfig).isWidgetLine
  const blocks = segmentText(next, isWidgetLine)
  if (blocks.length !== order.length) return false
  const ids = blocks.map((b, i) => ({ pos: b.from, id: order[i]!.id }))
  const movedPos = blocks[at]!.from
  view.dispatch({
    changes: { from: 0, to: doc.length, insert: next },
    effects: setSegmentIds.of(ids),
    selection: { anchor: movedPos },
    scrollIntoView: true,
    userEvent: 'move.block',
  })
  return true
}

const dragPlugin = ViewPlugin.fromClass(
  class {
    private moving: Segment | null = null
    private indicator: HTMLElement | null = null
    private view: EditorView

    constructor(view: EditorView) {
      this.view = view
      view.dom.addEventListener('pointerdown', this.onDown)
    }

    private onDown = (e: PointerEvent) => {
      const handle = (e.target as Element | null)?.closest?.('.mde-block-handle') as HTMLElement | null
      if (!handle || e.button !== 0) return
      const id = handle.getAttribute('data-block')
      const seg = getSegments(this.view.state).find((s) => s.id === id)
      if (!seg) return
      e.preventDefault()
      this.moving = seg
      this.view.dom.classList.add('mde-block-dragging')
      const onMove = (ev: PointerEvent) => this.showIndicator(ev.clientY)
      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        this.view.dom.classList.remove('mde-block-dragging')
        this.hideIndicator()
        const moving = this.moving
        this.moving = null
        if (!moving) return
        const target = dropTarget(this.view, ev.clientY, moving)
        moveBlock(this.view, moving, target.before)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    }

    private showIndicator(clientY: number) {
      if (!this.moving) return
      const target = dropTarget(this.view, clientY, this.moving)
      const pos = target.before ? target.before.from : this.view.state.doc.length
      const coords = this.view.coordsAtPos(pos)
      if (!coords) return
      if (!this.indicator) {
        this.indicator = document.createElement('div')
        this.indicator.className = 'mde-block-drop'
        this.view.scrollDOM.appendChild(this.indicator)
      }
      const host = this.view.scrollDOM.getBoundingClientRect()
      const y = (target.before ? coords.top : coords.bottom) - host.top + this.view.scrollDOM.scrollTop
      this.indicator.style.top = `${y - 1}px`
    }

    private hideIndicator() {
      this.indicator?.remove()
      this.indicator = null
    }

    update(_update: ViewUpdate) {}

    destroy() {
      this.view.dom.removeEventListener('pointerdown', this.onDown)
      this.hideIndicator()
    }
  },
)

/** The gutter with one handle per block, plus the drag behaviour. */
export function blockDrag(): Extension {
  return [
    segmentsField,
    gutter({
      class: 'mde-block-gutter',
      markers(view) {
        if (!view.state.facet(EditorView.editable)) return RangeSet.empty
        const marks = getSegments(view.state).map((s) => new HandleMarker(s.id).range(s.from))
        return RangeSet.of(marks, true)
      },
      initialSpacer: () => new HandleMarker(''),
    }),
    dragPlugin,
  ]
}

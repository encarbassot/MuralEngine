// THE BUFFER: a document as the one string a single editor edits.
//
// A document is a tree of elements; the document editor is ONE CodeMirror
// surface (DocumentSurface). This file is the bridge:
//
//   elements → text + ids   projectBuffer      (load, and after a change made
//                                               behind the editor's back)
//   segments → elements     elementsFromSegments (after every edit)
//
// Not `muralBody`. That is the PORTABLE projection — a file is `[name](path)`,
// a thing is `[label](mural:kind/id)` — and it must stay what a postit, an
// export or another module reads. The buffer needs every line to say which
// element it is, so the elements that do not carry their own identity get a
// block reference (MARKDOWN.md § Block references):
//
//   markdown    the text itself
//   instance    [label](mural:kind/id)         (portable, same as the dialect)
//   mural-ref   [title](mural:mural/id)
//   file        ![name](mural:file/<elementId>)   image
//               [name](mural:file/<elementId>)    anything else
//   widget      [label](mural:widget/<elementId>)
//
// Order is depth-first array order, exactly as muralBody walks it; groups are
// invisible in the buffer (a new block inherits the group of the block before
// it). Elements that are not in the flow — a root pinned on the grid and its
// subtree — never enter the buffer and pass through every sync untouched.
//
// Identity: a segment's id IS the element's id. New segments are minted by the
// same factory the store uses (`newElementId`), so a block typed in the editor
// and an element created anywhere else are the same kind of thing.
//
// The GRAVEYARD keeps what an edit removed, for the session: cut a card and
// paste it further down and the very same element — geometry, view, all of
// it — comes back, because its line names it. Same for a plain block: the
// exact text brings back the exact element.

// Generic over the element: any record with the shape of `BufferElement` (a
// mural's MuralElement in muralink-platform, the CMS kernel's document element).
// Where a NEW element lands on a canvas is the host's rule (`SyncContext.place`):
// the buffer only says which siblings and which parent it gets.
//
// Moved here from muralink-platform modules/murales/implementations/web/engine/
// docBuffer.ts (the CMS had a verbatim copy in server/src/documents/buffer/).

import { matchInstanceLine, formatInstanceLink } from './engine/instance'
import type { Segment, SegmentIdAt } from './engine/segments'

/** The element shape the buffer reads and writes. */
export interface BufferElement {
  id: string
  kind: string
  parentId?: string
  text?: string
  instance?: { kind: string; id: string; label: string }
  refId?: string
  file?: { name: string; mime?: string }
  widget?: { type?: string; props?: Record<string, unknown> }
  doc: { placement: string }
  canvas?: unknown
}

interface TreeNode { id: string; parentId?: string }

export function childrenOf<T extends TreeNode>(els: T[], parentId?: string): T[] {
  return els.filter((e) => e.parentId === parentId)
}

export function rootsOf<T extends TreeNode>(els: T[]): T[] {
  return els.filter((e) => e.parentId === undefined)
}

/** The element plus every descendant, as a set of ids. */
export function subtreeIds<T extends TreeNode>(els: T[], id: string): Set<string> {
  const ids = new Set<string>([id])
  let grew = true
  while (grew) {
    grew = false
    for (const e of els) {
      if (e.parentId !== undefined && ids.has(e.parentId) && !ids.has(e.id)) {
        ids.add(e.id)
        grew = true
      }
    }
  }
  return ids
}

const IMAGE_MIME = /^image\//
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|svg)$/i

export function isImageFile(file: { mime?: string; name: string }): boolean {
  return (file.mime ? IMAGE_MIME.test(file.mime) : false) || IMAGE_EXT.test(file.name)
}

/** The buffer line of one element, or null for a group / an unknown kind. */
export function bufferLine(el: BufferElement, titleOf?: (muralId: string) => string | undefined): string | null {
  switch (el.kind) {
    case 'markdown':
      return el.text ?? ''
    case 'instance':
      return el.instance ? formatInstanceLink(el.instance) : null
    case 'mural-ref':
      return el.refId ? formatInstanceLink({ kind: 'mural', id: el.refId, label: titleOf?.(el.refId) ?? 'Mural' }) : null
    case 'file': {
      if (!el.file) return null
      const link = formatInstanceLink({ kind: 'file', id: el.id, label: el.file.name })
      return isImageFile(el.file) ? `!${link}` : link
    }
    case 'widget':
      return formatInstanceLink({ kind: 'widget', id: el.id, label: widgetLabel(el) })
    default:
      return null
  }
}

function widgetLabel(el: BufferElement): string {
  const props = el.widget?.props ?? {}
  const label = props['label'] ?? props['title'] ?? props['url']
  return typeof label === 'string' && label.trim() ? label : (el.widget?.type ?? 'widget')
}

/** Ids of every element that lives in the buffer: leaves under flow roots. */
export function bufferLeaves<E extends BufferElement>(elements: E[]): E[] {
  const out: E[] = []
  const walk = (parentId?: string) => {
    for (const el of childrenOf(elements, parentId)) {
      if (parentId === undefined && el.doc.placement !== 'flow') continue
      if (el.kind === 'group') walk(el.id)
      else out.push(el)
    }
  }
  walk(undefined)
  return out
}

/** Elements that never enter the buffer: pinned roots and their subtrees. */
function pinnedIds(elements: BufferElement[]): Set<string> {
  const ids = new Set<string>()
  for (const root of rootsOf(elements)) {
    if (root.doc.placement === 'flow') continue
    for (const id of subtreeIds(elements, root.id)) ids.add(id)
  }
  return ids
}

export interface BufferProjection {
  text: string
  ids: SegmentIdAt[]
}

/** The buffer for a document: text plus the id of the block at each position. */
export function projectBuffer(
  elements: BufferElement[],
  titleOf?: (muralId: string) => string | undefined,
): BufferProjection {
  const ids: SegmentIdAt[] = []
  const parts: string[] = []
  let pos = 0
  for (const el of bufferLeaves(elements)) {
    const line = bufferLine(el, titleOf)
    if (line === null) continue
    const text = el.kind === 'markdown' ? line.replace(/^\n+|\n+$/g, '') : line
    if (parts.length > 0) pos += 2
    ids.push({ pos, id: el.id })
    parts.push(text)
    pos += text.length
  }
  return { text: parts.join('\n\n'), ids }
}

// ── Back: segments → elements ────────────────────────────────────────────────

export class Graveyard<E extends BufferElement = BufferElement> {
  private byLine = new Map<string, E>()
  private byId = new Map<string, E>()

  bury(el: E, line: string | null) {
    this.byId.set(el.id, el)
    if (line !== null && line.trim()) this.byLine.set(line.trim(), el)
  }

  /** The element a line names, if an edit removed it earlier. */
  takeByLine(line: string): E | undefined {
    const el = this.byLine.get(line.trim())
    if (el) { this.byLine.delete(line.trim()); this.byId.delete(el.id) }
    return el
  }

  takeById(id: string): E | undefined {
    const el = this.byId.get(id)
    if (el) {
      this.byId.delete(id)
      for (const [k, v] of this.byLine) if (v.id === id) this.byLine.delete(k)
    }
    return el
  }
}

export interface SyncContext<E extends BufferElement = BufferElement> {
  graveyard: Graveyard<E>
  newId: () => string
  titleOf?: (muralId: string) => string | undefined
  /** Where a new element lands (its `canvas`), among `siblings` under `parentId`. */
  place: (siblings: E[], parentId: string | undefined, kind: string) => E['canvas']
}

/** A fresh flow element of the kind a line asks for. */
function elementForLine<E extends BufferElement>(
  seg: Segment,
  siblings: E[],
  parentId: string | undefined,
  prevById: Map<string, E>,
  used: Set<string>,
  ctx: SyncContext<E>,
): E {
  const make = (el: Omit<BufferElement, 'doc'> & { doc?: BufferElement['doc'] }): E => ({ ...el, ...base } as unknown as E)
  const base = { parentId, doc: { placement: 'flow' as const } }
  const found = seg.widget ? matchInstanceLine(seg.text.replace(/^!/, '')) : null
  // An image from the site's media library (`![…](mural:media/<id>)`) is
  // part of the text, not a thing of its own: it stays a markdown block.
  const ref = found?.kind === 'media' ? null : found
  if (ref) {
    // A block reference: the element itself, from the document or the graveyard.
    if (ref.kind === 'file' || ref.kind === 'widget') {
      const own = prevById.get(ref.id) ?? ctx.graveyard.takeById(ref.id)
      if (own && own.kind === ref.kind) {
        // Named twice (a copy-paste): the second is a clone, not the same thing.
        return used.has(own.id)
          ? { ...own, id: ctx.newId(), ...base, canvas: ctx.place(siblings, parentId, own.kind) }
          : { ...own, ...base }
      }
      // Nothing here answers to that id (pasted from another document): text.
      return make({ id: seg.id, kind: 'markdown', text: seg.text, canvas: ctx.place(siblings, parentId, 'markdown') })
    }
    const buried = ctx.graveyard.takeByLine(seg.text)
    if (buried && !used.has(buried.id)) return { ...buried, ...base }
    if (ref.kind === 'mural') {
      return make({ id: seg.id, kind: 'mural-ref', refId: ref.id, canvas: ctx.place(siblings, parentId, 'mural-ref') })
    }
    return make({
      id: seg.id,
      kind: 'instance',
      instance: { kind: ref.kind, id: ref.id, label: ref.label },
      canvas: ctx.place(siblings, parentId, 'instance'),
    })
  }
  const buried = ctx.graveyard.takeByLine(seg.text)
  if (buried && buried.kind === 'markdown' && !used.has(buried.id)) return { ...buried, text: seg.text, ...base }
  return make({ id: seg.id, kind: 'markdown', text: seg.text, canvas: ctx.place(siblings, parentId, 'markdown') })
}

/**
 * The element tree after the buffer changed. Returns `prev` itself when the
 * segments describe exactly the elements already there.
 */
export function elementsFromSegments<E extends BufferElement>(
  segments: Segment[],
  prev: E[],
  ctx: SyncContext<E>,
): E[] {
  const prevById = new Map(prev.map((e) => [e.id, e]))
  const leaves = bufferLeaves(prev)
  const leafIds = new Set(leaves.map((l) => l.id))
  const pinned = pinnedIds(prev)

  // Fast path: same ids, same texts, same order.
  if (
    segments.length === leaves.length
    && segments.every((s, i) => {
      const el = leaves[i]!
      if (s.id !== el.id) return false
      return el.kind === 'markdown' ? (el.text ?? '') === s.text : bufferLine(el, ctx.titleOf) === s.text
    })
  ) return prev

  const out: E[] = []
  const emitted = new Set<string>()
  const used = new Set<string>()
  const emitAncestors = (parentId: string | undefined) => {
    const chain: E[] = []
    let cur = parentId ? prevById.get(parentId) : undefined
    while (cur && !emitted.has(cur.id)) { chain.unshift(cur); cur = cur.parentId ? prevById.get(cur.parentId) : undefined }
    for (const g of chain) { out.push(g); emitted.add(g.id) }
  }
  const nextKnownParent = (from: number): string | undefined => {
    for (let k = from; k < segments.length; k++) {
      const el = prevById.get(segments[k]!.id)
      if (el && leafIds.has(el.id)) return el.parentId
    }
    return undefined
  }

  let lastLeaf: E | undefined
  segments.forEach((seg, i) => {
    const existing = prevById.get(seg.id)
    let next: E
    if (existing && leafIds.has(existing.id) && !used.has(existing.id)) {
      if (existing.kind === 'markdown') {
        next = seg.widget && matchInstanceLine(seg.text.replace(/^!/, ''))?.kind !== 'media' && matchInstanceLine(seg.text.replace(/^!/, ''))
          // A text block whose text became a reference line (typed or pasted
          // over): it is that thing now.
          ? elementForLine(seg, out.filter((e) => e.parentId === existing.parentId), existing.parentId, prevById, used, ctx)
          : (existing.text ?? '') === seg.text ? existing : { ...existing, text: seg.text }
      } else {
        // A thing whose line is still its line — or was overwritten by text.
        next = bufferLine(existing, ctx.titleOf) === seg.text || seg.widget
          ? existing
          : { id: existing.id, kind: 'markdown', text: seg.text, parentId: existing.parentId, doc: { placement: 'flow' }, canvas: existing.canvas } as unknown as E
      }
    } else {
      const parentId = lastLeaf ? lastLeaf.parentId : nextKnownParent(i)
      const siblings = out.filter((e) => e.parentId === parentId)
      next = elementForLine(seg, siblings, parentId, prevById, used, ctx)
      if (used.has(next.id) || emitted.has(next.id)) next = { ...next, id: ctx.newId() }
    }
    emitAncestors(next.parentId)
    out.push(next)
    emitted.add(next.id)
    used.add(next.id)
    lastLeaf = next
  })

  // What the edit removed goes to the graveyard; what never was in the buffer
  // passes through in its original order.
  for (const leaf of leaves) {
    if (!emitted.has(leaf.id)) ctx.graveyard.bury(leaf, bufferLine(leaf, ctx.titleOf))
  }
  for (const el of prev) {
    if (pinned.has(el.id) && !emitted.has(el.id)) { out.push(el); emitted.add(el.id) }
  }
  return out
}

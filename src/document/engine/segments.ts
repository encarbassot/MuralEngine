/**
 * segments.ts — STABLE BLOCK IDENTITY over one continuous buffer.
 *
 * The document is one string and the editor edits it as one string: cursor,
 * selection, undo and paste cross blocks for free. What the host needs on top
 * is to know WHICH block is which across edits, so that whatever it hangs on a
 * block (a placement, a size, a public component) survives typing in it,
 * splitting it, merging it, moving it and undoing all of that.
 *
 * A segment is a block of the buffer (see `segmentText`) carrying an id. The
 * ids live in this field, never in the text — the text stays plain markdown.
 *
 * Rules (all pure, all asserted in checks/segments.check.ts):
 *   - typing inside a block keeps its id;
 *   - splitting a block: the first half keeps the id, the second is new;
 *   - merging two blocks: the first one's id survives;
 *   - deleting a block deletes its id; undo brings the SAME id back
 *     (history is told, through `invertedEffects`, how to put ids back);
 *   - the host can assign ids explicitly (`setSegmentIds`) — that is how it
 *     names blocks after its own records when it fills the buffer.
 *
 * Knows nothing about what a block means. The host decides what a widget line
 * is (`isWidgetLine`); by default a line that is nothing but one instance link
 * or one image counts, which is the dialect's "alone on its line = a card".
 */

import {
  EditorState,
  Facet,
  MapMode,
  StateEffect,
  StateField,
  type ChangeDesc,
  type Extension,
  type Text,
  type Transaction,
} from '@codemirror/state'
import { invertedEffects } from '@codemirror/commands'
import { matchInstanceLine } from './instance'

// ── Segmentation ─────────────────────────────────────────────────────────────

export interface TextSegment {
  from: number
  to: number
  text: string
  /** A line the host draws as a thing, not as text. Always its own segment. */
  widget: boolean
}

const RE_FENCE = /^\s*(```|~~~)/
const RE_HEADING = /^#{1,6}\s/
const RE_IMAGE_LINE = /^!\[[^\]]*\]\([^)\s]+\)$/

/** The default: an instance link or an image, alone on its line. */
export function defaultIsWidgetLine(line: string): boolean {
  const t = line.trim()
  if (!t) return false
  return matchInstanceLine(t) !== null || RE_IMAGE_LINE.test(t)
}

/**
 * Blocks of a markdown buffer: runs of non-blank lines, fence-aware (a fenced
 * region is one block whatever it contains), where a widget line is always a
 * block of its own and an ATX heading line both ends the block before it and
 * is a block of its own. Blank lines belong to no block.
 */
export function segmentText(
  doc: Text | string,
  isWidgetLine: (line: string) => boolean = defaultIsWidgetLine,
): TextSegment[] {
  const text = typeof doc === 'string' ? doc : doc.toString()
  const lines = text.split('\n')
  const out: TextSegment[] = []
  let offset = 0
  let start: number | null = null
  let end = 0
  let inFence = false

  const flush = () => {
    if (start === null) return
    out.push({ from: start, to: end, text: text.slice(start, end), widget: false })
    start = null
  }

  for (const line of lines) {
    const lineEnd = offset + line.length
    if (inFence) {
      end = lineEnd
      if (RE_FENCE.test(line)) { inFence = false; flush() }
    } else if (RE_FENCE.test(line)) {
      flush()
      start = offset
      end = lineEnd
      inFence = true
    } else if (line.trim() === '') {
      flush()
    } else if (isWidgetLine(line)) {
      flush()
      out.push({ from: offset, to: lineEnd, text: line, widget: true })
    } else if (RE_HEADING.test(line)) {
      flush()
      start = offset
      end = lineEnd
      flush()
    } else {
      if (start === null) start = offset
      end = lineEnd
    }
    offset = lineEnd + 1
  }
  flush()
  return out
}

// ── The field ────────────────────────────────────────────────────────────────

export interface Segment extends TextSegment {
  id: string
}

export interface SegmentsConfig {
  isWidgetLine?: (line: string) => boolean
  /** Id factory for blocks nothing names. */
  newId?: () => string
}

let counter = 0
function defaultNewId(): string {
  counter += 1
  return `seg-${Date.now().toString(36)}-${counter.toString(36)}`
}

export const segmentsConfig = Facet.define<SegmentsConfig, Required<SegmentsConfig>>({
  combine(values) {
    const merged: Required<SegmentsConfig> = { isWidgetLine: defaultIsWidgetLine, newId: defaultNewId }
    for (const v of values) {
      if (v.isWidgetLine) merged.isWidgetLine = v.isWidgetLine
      if (v.newId) merged.newId = v.newId
    }
    return merged
  },
})

export interface SegmentIdAt {
  /** A position inside the block (its start, when the host writes it). */
  pos: number
  id: string
}

/**
 * Name blocks explicitly. Positions are in the document AFTER the
 * transaction's changes — the host fills the buffer and names its blocks in
 * the same dispatch. Blocks the list does not cover get fresh ids.
 */
export const setSegmentIds = StateEffect.define<SegmentIdAt[]>({
  map: (ids, mapping) => ids
    .map((m) => ({ id: m.id, pos: mapping.mapPos(m.pos, 1, MapMode.TrackDel) }))
    .filter((m): m is SegmentIdAt => m.pos !== null),
})

interface Marker {
  pos: number
  id: string
  /** Where the marker sat before this transaction (tie-breaking, see align). */
  origin: number
}

interface SegmentsState {
  segments: Segment[]
}

function markersOf(segments: Segment[]): Marker[] {
  return segments.map((s) => ({ pos: s.from, id: s.id, origin: s.from }))
}

function mapMarkers(markers: Marker[], changes: ChangeDesc): Marker[] {
  const out: Marker[] = []
  for (const m of markers) {
    // assoc 1: an insertion at the block start is part of the block (typing
    // before its first character), so the marker slides after it and is
    // still found inside the block. TrackDel: a marker strictly inside a
    // deleted range is gone with its block.
    const pos = changes.mapPos(m.pos, 1, MapMode.TrackDel)
    if (pos !== null) out.push({ pos, id: m.id, origin: m.pos })
  }
  return out
}

/**
 * Give every block an id: the marker found inside it, else a fresh one. When
 * several markers land in one block (a merge, or a deletion that dragged a
 * later block's start onto an earlier one), the earliest position wins; at
 * the same position, the marker whose block text is unchanged wins, then the
 * one that actually started there (largest origin — the others were pushed).
 */
function align(
  blocks: TextSegment[],
  markers: Marker[],
  previousText: Map<string, string>,
  newId: () => string,
): Segment[] {
  const sorted = [...markers].sort((a, b) => a.pos - b.pos || b.origin - a.origin)
  const used = new Set<string>()
  const out: Segment[] = []
  let mi = 0
  for (const block of blocks) {
    // Markers before this block that no block claimed (they sat in a blank
    // line or at the end of a deleted block): skipped.
    while (mi < sorted.length && sorted[mi]!.pos < block.from) mi++
    const candidates: Marker[] = []
    while (mi < sorted.length && sorted[mi]!.pos <= block.to) candidates.push(sorted[mi++]!)
    let chosen: Marker | undefined
    if (candidates.length > 0) {
      const firstPos = candidates[0]!.pos
      const atFirst = candidates.filter((c) => c.pos === firstPos)
      chosen = atFirst.find((c) => previousText.get(c.id) === block.text && !used.has(c.id))
        ?? atFirst.find((c) => !used.has(c.id))
        ?? candidates.find((c) => !used.has(c.id))
    }
    const id = chosen ? chosen.id : newId()
    used.add(id)
    out.push({ ...block, id })
  }
  return out
}

export const segmentsField = StateField.define<SegmentsState>({
  create(state) {
    const cfg = state.facet(segmentsConfig)
    const blocks = segmentText(state.doc, cfg.isWidgetLine)
    return { segments: blocks.map((b) => ({ ...b, id: cfg.newId() })) }
  },
  update(value, tr) {
    const explicit = tr.effects.find((e) => e.is(setSegmentIds))
    if (!tr.docChanged && !explicit) return value
    const cfg = tr.state.facet(segmentsConfig)
    const blocks = segmentText(tr.newDoc, cfg.isWidgetLine)
    const previousText = new Map(value.segments.map((s) => [s.id, s.text]))
    const markers: Marker[] = explicit
      ? (explicit.value as SegmentIdAt[]).map((m) => ({ pos: m.pos, id: m.id, origin: m.pos }))
      : mapMarkers(markersOf(value.segments), tr.changes)
    return { segments: align(blocks, markers, previousText, cfg.newId) }
  },
})

/** Undo puts the ids back exactly as they were, not merely "some id". */
const restoreIdsOnUndo = invertedEffects.of((tr: Transaction) => {
  if (!tr.docChanged && !tr.effects.some((e) => e.is(setSegmentIds))) return []
  const before = tr.startState.field(segmentsField, false)
  if (!before) return []
  return [setSegmentIds.of(before.segments.map((s) => ({ pos: s.from, id: s.id })))]
})

/** The extension: install once per document surface. */
export function segments(config: SegmentsConfig = {}): Extension {
  return [segmentsConfig.of(config), segmentsField, restoreIdsOnUndo]
}

/** The blocks of a state, with their ids. Empty when the field is absent. */
export function getSegments(state: EditorState): Segment[] {
  return state.field(segmentsField, false)?.segments ?? []
}

/** The segment holding a position, if any (blank lines belong to none). */
export function segmentAt(state: EditorState, pos: number): Segment | undefined {
  return getSegments(state).find((s) => pos >= s.from && pos <= s.to)
}

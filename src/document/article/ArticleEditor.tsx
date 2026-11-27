// THE ARTICLE EDITOR — a page like a word processor's, on the one document engine.
//
// sites.mural.ink plan §5.3 (D7): articles are written on the SAME surface Notes
// and Murales use (DocumentSurface: one CodeMirror over the whole text, blocks
// with ids, widget lines drawn as blocks), shaped for a desk: a centred sheet as
// wide as an A4 page with document-size text and margins, zoom, and the
// LIBRARY on the side — every module with the widgets it declares (`fit: "flow"`).
//
// The value is a tree of elements (the shape of document.ts / murales), read
// and written through mural-engine/document/buffer, so an article and a mural's
// flow are the same kind of thing: text blocks, embedded things, widgets.
//
// Inserting:
//   - click a widget in the library → at the caret, as its own block;
//   - drag it onto the page → between the blocks where it is dropped;
//   - `/` on an empty line → the library's search, focused; Enter inserts.
// A widget that is markdown (`insertText`, a code block) goes in as text; any
// other is made as an element first and parked in the buffer's graveyard, so
// the line that names it resolves to it the moment the text changes (the same
// trick murales uses for a pasted link).
//
// Mount API for the CMS (phase F5): <ArticleEditor value onChange library />,
// or mountArticleEditor(dom, props) for a host that is not React.

import { useEffect, useLayoutEffect as useDomLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { EditorView } from '@codemirror/view'
import { DocumentSurface } from '../DocumentSurface.tsx'
import { pushRemoteDoc, domEventHandlers } from '../engine/remote.ts'
import { matchInstanceLine } from '../engine/instance.ts'
import type { BlockWidgetsConfig, WidgetRun } from '../engine/blockWidgets.ts'
import type { Segment } from '../engine/segments.ts'
import { Graveyard, bufferLine, elementsFromSegments, projectBuffer, type BufferElement, type SyncContext } from '../buffer.ts'
import { setEditorLang, et, type Lang } from '../strings.ts'
import { LibraryPanel, DOC_WIDGET_DRAG_MIME } from './LibraryPanel.tsx'
import { flowLibrary, widgetIndex, type DocWidget, type WidgetLibrary } from './registry.ts'
import { ESSENTIALS } from './essentials.tsx'
import './article.css'

/** What an article is, for this editor: its heading fields and its body. */
export interface ArticleValue<E extends BufferElement = BufferElement> {
  title: string
  summary?: string
  elements: E[]
}

export interface ArticleEditorProps<E extends BufferElement = BufferElement> {
  value: ArticleValue<E>
  onChange: (next: ArticleValue<E>) => void
  /** Modules and their widgets. Default: the essentials stub (carousel, code, file). */
  library?: WidgetLibrary
  /** Ids for new elements. Default: a random `el-…`. */
  newId?: () => string
  /** Where a new element lands on a canvas (documents that also have one). Default: none. */
  place?: SyncContext<E>['place']
  readOnly?: boolean
  /** The editor's own words: ca / es / en. Default es. */
  lang?: Lang
  /** Page zoom (1 = 100 %). Uncontrolled when absent. */
  zoom?: number
  onZoom?: (zoom: number) => void
  /** Hide the library (reading, or a narrow screen). */
  hideLibrary?: boolean
  /** Host fields under the summary (cover, category, date, author, SEO…). */
  meta?: ReactNode
  /** Draws a widget the library does not know (an instance card, a file). */
  renderUnknown?: (line: Segment, element: E | undefined) => ReactNode
  autoFocus?: boolean
  className?: string
}

// Layout effects only where there is a layout (the server renders the page too).
const useLayoutEffect = typeof document === 'undefined' ? useEffect : useDomLayoutEffect

const ZOOMS = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5]

const randomId = () => `el-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`

interface Mount { key: number; run: WidgetRun; dom: HTMLElement }

export function ArticleEditor<E extends BufferElement = BufferElement>({
  value, onChange, library, newId = randomId, place, readOnly = false, lang = 'es',
  zoom: zoomProp, onZoom, hideLibrary = false, meta, renderUnknown, autoFocus = false, className,
}: ArticleEditorProps<E>) {
  setEditorLang(lang)
  const lib = useMemo(() => flowLibrary(library ?? [ESSENTIALS]), [library])
  const byType = useMemo(() => widgetIndex(lib), [lib])

  const viewRef = useRef<EditorView | null>(null)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const summaryRef = useRef<HTMLTextAreaElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const graveyard = useMemo(() => new Graveyard<E>(), [])
  const valueRef = useRef(value)
  valueRef.current = value
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const ctxRef = useRef<SyncContext<E>>({ graveyard, newId, place: place ?? (() => undefined) })
  ctxRef.current = { graveyard, newId, place: place ?? (() => undefined) }

  // ── Buffer ⇄ elements (same loop guard as murales' DocumentEditor) ─────────
  const initial = useMemo(() => projectBuffer(value.elements), [])
  const lastRef = useRef<E[]>(value.elements)
  const emittedRef = useRef<string[]>([initial.text])
  const remember = (text: string) => {
    emittedRef.current.push(text)
    if (emittedRef.current.length > 50) emittedRef.current.splice(0, emittedRef.current.length - 50)
  }
  function onSegments(segments: Segment[]) {
    const prev = valueRef.current.elements
    const next = elementsFromSegments(segments, prev, ctxRef.current)
    if (next === prev) return
    lastRef.current = next
    remember(projectBuffer(next).text)
    onChangeRef.current({ ...valueRef.current, elements: next })
  }
  useEffect(() => {
    const view = viewRef.current
    if (!view || value.elements === lastRef.current) return
    const theirs = projectBuffer(value.elements)
    lastRef.current = value.elements
    if (emittedRef.current.includes(theirs.text)) return
    remember(theirs.text)
    pushRemoteDoc(view, theirs.text, { ids: theirs.ids })
  }, [value.elements])

  // ── Inserting a widget ──────────────────────────────────────────────────────
  function lineFor(w: DocWidget): { text: string; caret: number } {
    if (w.insertText !== undefined) {
      const firstBreak = w.insertText.indexOf('\n')
      return { text: w.insertText, caret: firstBreak >= 0 ? firstBreak + 1 : w.insertText.length }
    }
    const el = {
      id: newId(),
      kind: 'widget',
      widget: { type: w.type, props: structuredClone(w.defaults ?? {}) },
      doc: { placement: 'flow' },
    } as unknown as E
    const siblings = valueRef.current.elements.filter((e) => e.parentId === undefined)
    const canvas = ctxRef.current.place(siblings, undefined, 'widget')
    if (canvas !== undefined) (el as { canvas?: unknown }).canvas = canvas
    const text = bufferLine(el) ?? ''
    graveyard.bury(el, text)
    return { text, caret: text.length }
  }

  function insertWidget(w: DocWidget, at?: number) {
    const view = viewRef.current
    if (!view || readOnly) return
    const { text, caret } = lineFor(w)
    const doc = view.state.doc
    const line = doc.lineAt(at ?? view.state.selection.main.head)
    let from: number
    let insert: string
    if (line.text.trim() === '') {
      // An empty line becomes the block, with a blank line on each side.
      from = line.from
      const before = line.number > 1 && doc.line(line.number - 1).text.trim() !== '' ? '\n' : ''
      const after = line.number < doc.lines && doc.line(line.number + 1).text.trim() !== '' ? '\n' : ''
      insert = `${before}${text}${after}`
      view.dispatch({
        changes: { from, to: line.to, insert },
        selection: { anchor: from + before.length + caret },
        scrollIntoView: true,
        userEvent: 'input',
      })
    } else {
      // After the caret's block: a block of its own.
      from = line.to
      const next = line.number < doc.lines ? doc.line(line.number + 1) : null
      const after = next && next.text.trim() !== '' ? '\n\n' : ''
      insert = `\n\n${text}${after}`
      view.dispatch({
        changes: { from, insert },
        selection: { anchor: from + 2 + caret },
        scrollIntoView: true,
        userEvent: 'input',
      })
    }
    view.focus()
  }
  const insertRef = useRef(insertWidget)
  insertRef.current = insertWidget

  // ── Host extensions: drop from the library, `/` opens it ────────────────────
  const extensions = useMemo(() => [
    domEventHandlers({
      dragover(event) {
        if (!event.dataTransfer?.types.includes(DOC_WIDGET_DRAG_MIME)) return false
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        return true
      },
      drop(event, view) {
        const type = event.dataTransfer?.getData(DOC_WIDGET_DRAG_MIME)
        if (!type) return false
        const w = byTypeRef.current.get(type)
        if (!w) return false
        event.preventDefault()
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.doc.length
        insertRef.current(w, pos)
        return true
      },
    }),
    EditorView.inputHandler.of((view, from, to, text) => {
      if (text !== '/' || from !== to || hideLibraryRef.current) return false
      const line = view.state.doc.lineAt(from)
      if (line.text.trim() !== '') return false
      searchRef.current?.focus()
      return true
    }),
  ], [])
  const byTypeRef = useRef(byType)
  byTypeRef.current = byType
  const hideLibraryRef = useRef(hideLibrary)
  hideLibraryRef.current = hideLibrary

  // ── Widget runs: portals into the editor's block elements ──────────────────
  const [mounts, setMounts] = useState<Mount[]>([])
  const seq = useRef(0)
  const widgets = useMemo<BlockWidgetsConfig>(() => ({
    mount(run, dom) {
      const key = ++seq.current
      setMounts((m) => [...m, { key, run, dom }])
      return () => setMounts((m) => m.filter((x) => x.dom !== dom))
    },
    update(run, dom) {
      setMounts((m) => m.map((x) => (x.dom === dom ? { ...x, run } : x)))
      return true
    },
    estimatedHeight: (run) => 160 * run.lines.length,
  }), [])
  const byId = useMemo(() => new Map(value.elements.map((e) => [e.id, e])), [value.elements])

  function removeLine(seg: Segment) {
    const view = viewRef.current
    if (!view || readOnly) return
    const doc = view.state.doc
    const to = seg.to < doc.length ? Math.min(doc.length, seg.to + 2) : seg.to
    const from = seg.to < doc.length ? seg.from : Math.max(0, seg.from - 2)
    view.dispatch({ changes: { from, to }, userEvent: 'delete' })
  }

  // ── Zoom: a transform the editor knows how to measure ──────────────────────
  const [ownZoom, setOwnZoom] = useState(1)
  const zoom = zoomProp ?? ownZoom
  const setZoom = (z: number) => { if (zoomProp === undefined) setOwnZoom(z); onZoom?.(z) }
  const pageRef = useRef<HTMLElement>(null)
  const [pageH, setPageH] = useState<number | null>(null)
  useLayoutEffect(() => {
    const page = pageRef.current
    if (!page || typeof ResizeObserver === 'undefined') return
    // The heading fields grow with their text; re-measured whenever the page
    // changes size (a first layout at another width left them far too tall).
    const ro = new ResizeObserver(() => {
      grow(titleRef.current)
      grow(summaryRef.current)
      setPageH(page.offsetHeight)
    })
    ro.observe(page)
    return () => ro.disconnect()
  }, [])

  // ── Heading fields ──────────────────────────────────────────────────────────
  useEffect(() => { if (autoFocus && !value.title) titleRef.current?.focus() }, [])
  useLayoutEffect(() => { grow(titleRef.current) }, [value.title])
  useLayoutEffect(() => { grow(summaryRef.current) }, [value.summary])

  const cls = ['mae-root', hideLibrary && 'mae-no-library', className].filter(Boolean).join(' ')
  return (
    <div className={cls} data-zoom={zoom}>
      <div className="mae-desk">
        <div className="mae-zoombox" style={{ height: pageH ? pageH * zoom : undefined }}>
          <article
            ref={pageRef}
            className="mae-page"
            style={zoom === 1 ? undefined : { transform: `scale(${zoom})` }}
          >
            <textarea
              ref={titleRef}
              className="mae-title"
              rows={1}
              value={value.title}
              placeholder={et('articleTitle')}
              readOnly={readOnly}
              onChange={(e) => { grow(e.currentTarget); onChange({ ...valueRef.current, title: e.target.value.replace(/\n/g, ' ') }) }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || (e.key === 'ArrowDown' && !e.shiftKey)) { e.preventDefault(); viewRef.current?.focus() }
              }}
            />
            <textarea
              ref={summaryRef}
              className="mae-summary"
              rows={1}
              value={value.summary ?? ''}
              placeholder={et('articleSummary')}
              readOnly={readOnly}
              onChange={(e) => { grow(e.currentTarget); onChange({ ...valueRef.current, summary: e.target.value }) }}
            />
            {meta && <div className="mae-meta">{meta}</div>}
            <DocumentSurface
              initialDoc={initial.text}
              initialIds={initial.ids}
              onSegments={onSegments}
              widgets={widgets}
              segmentsConfig={{ newId }}
              onExitTop={() => titleRef.current?.focus()}
              placeholder="Escribe…"
              readOnly={readOnly}
              extensions={extensions}
              editorRef={viewRef}
              lang={lang}
              className="mae-body"
            />
          </article>
        </div>
        <div className="mae-zoom" role="group" aria-label={et('zoom')}>
          <button type="button" onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(nearest(zoom)) - 1)]!)} aria-label="−">−</button>
          <button type="button" className="mae-zoom-value" onClick={() => setZoom(1)}>{Math.round(zoom * 100)} %</button>
          <button type="button" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(nearest(zoom)) + 1)]!)} aria-label="+">+</button>
        </div>
      </div>
      {!hideLibrary && !readOnly && (
        <LibraryPanel
          library={lib}
          searchRef={searchRef}
          onInsert={(w) => insertWidget(w)}
          onDismiss={() => viewRef.current?.focus()}
        />
      )}
      {mounts.map((m) => createPortal(
        <div className="mae-run">
          {m.run.lines.map((line) => {
            const ref = matchInstanceLine(line.text.replace(/^!/, ''))
            const el = ref?.kind === 'widget' ? byId.get(ref.id) : undefined
            const def = el?.widget?.type ? byType.get(el.widget.type) : undefined
            return (
              <div key={line.id} className="mae-widget" data-widget={el?.widget?.type ?? ref?.kind ?? 'line'}>
                <div className="mae-widget-bar">
                  <span>{def?.label ?? el?.widget?.type ?? ref?.label ?? line.text}</span>
                  {!readOnly && (
                    <button type="button" aria-label={et('cancel')} onClick={() => removeLine(line)}>×</button>
                  )}
                </div>
                {def?.Component
                  ? <def.Component props={(el?.widget?.props ?? {}) as Record<string, unknown>} editing />
                  : renderUnknown?.(line, el) ?? <div className="mae-widget-unknown">{ref?.label ?? line.text}</div>}
              </div>
            )
          })}
        </div>,
        m.dom,
        String(m.key),
      ))}
    </div>
  )
}

function grow(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

function nearest(z: number): number {
  return ZOOMS.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a))
}

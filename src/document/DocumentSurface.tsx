/**
 * DocumentSurface — ONE editor for a whole document.
 *
 * Where `MarkdownEditor` is a controlled text box (`value` in, string out),
 * this surface owns its buffer: the host seeds it once, reads BLOCKS with
 * their ids out of it (segments.ts) and pushes text back in only when its own
 * records changed behind the editor's back (`pushRemoteDoc`, minimal change,
 * outside history). Widget lines are drawn by the host through block widgets.
 *
 * Nothing here knows what a block means. The host wires:
 *   - `onSegments`  — the blocks after every user edit
 *   - `widgets`     — how to fill a run of widget lines
 *   - `onExitTop`   — the caret leaving upwards (into a title, typically)
 */

import { useEffect, useRef, useState } from 'react'
import { EditorView } from '@codemirror/view'
import { Transaction, type Extension } from '@codemirror/state'
import { createEditorState, isRemoteTransaction, readOnlyCompartment, readOnlyExtension } from './engine/createEditorState'
import { decoConfigCompartment, makeDecoExtension } from './engine/decorations'
import { segments, getSegments, setSegmentIds, type Segment, type SegmentsConfig } from './engine/segments'
import { blockWidgets, type BlockWidgetsConfig } from './engine/blockWidgets'
import { docKeymap } from './engine/docKeymap'
import { blockDrag } from './engine/blockDrag'
import './editor.css'
import { useRawMarkdown } from './rawMarkdown'
import { setEditorLang, type Lang } from './strings'

export interface DocumentSurfaceProps {
  /** The buffer at mount. Later text comes through `pushRemoteDoc`. */
  initialDoc: string
  /** Block ids for `initialDoc`, by position — the host's own record ids. */
  initialIds?: { pos: number; id: string }[]
  /** Called after every USER edit with the blocks and their ids. */
  onSegments?: (segments: Segment[], view: EditorView) => void
  widgets?: BlockWidgetsConfig
  segmentsConfig?: SegmentsConfig
  onExitTop?: () => void
  placeholder?: string
  autoFocus?: boolean
  readOnly?: boolean
  richFormatting?: boolean
  className?: string
  /** Extra host extensions (an updateListener, a theme…). */
  extensions?: Extension[]
  editorRef?: React.MutableRefObject<EditorView | null>
  /** The language of the editor's own controls. Default 'es'. */
  lang?: Lang
}

export function DocumentSurface({
  initialDoc,
  initialIds,
  onSegments,
  widgets,
  segmentsConfig,
  onExitTop,
  placeholder,
  autoFocus = false,
  readOnly = false,
  richFormatting,
  className,
  extensions,
  editorRef,
  lang = 'es',
}: DocumentSurfaceProps) {
  setEditorLang(lang)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onSegmentsRef = useRef(onSegments)
  const onExitTopRef = useRef(onExitTop)
  const widgetsRef = useRef(widgets)
  useEffect(() => {
    onSegmentsRef.current = onSegments
    onExitTopRef.current = onExitTop
    widgetsRef.current = widgets
  })
  // No prop: the person's "see raw markdown" switch (refined unless asked).
  const [rawPref] = useRawMarkdown()
  const wanted = richFormatting ?? rawPref
  const [rich, setRich] = useState(wanted)
  useEffect(() => { setRich(wanted) }, [wanted])

  useEffect(() => {
    if (!containerRef.current) return
    const host: Extension[] = [
      segments(segmentsConfig ?? {}),
      docKeymap({ onExitTop: () => onExitTopRef.current?.() }),
      blockDrag(),
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return
        if (update.transactions.every(isRemoteTransaction)) return
        onSegmentsRef.current?.(getSegments(update.state), update.view)
      }),
      ...(extensions ?? []),
    ]
    if (widgets) {
      // Delegates through the ref so the latest callbacks are used without
      // rebuilding the state when the host re-renders.
      host.push(blockWidgets({
        mount: (run, dom, view) => widgetsRef.current?.mount(run, dom, view),
        update: (run, dom, view) => widgetsRef.current?.update?.(run, dom, view) ?? false,
        estimatedHeight: (run) => widgetsRef.current?.estimatedHeight?.(run) ?? -1,
      }))
    }
    const view = new EditorView({
      state: createEditorState({
        doc: initialDoc,
        onChange: () => {},
        placeholder,
        readOnly,
        decoConfig: { richFormatting: rich },
        extensions: host,
      }),
      parent: containerRef.current,
    })
    if (initialIds && initialIds.length) {
      // Name the blocks after the host's records before anything else runs.
      view.dispatch({ effects: setSegmentIds.of(initialIds), annotations: [Transaction.remote.of(true)] })
    }
    viewRef.current = view
    if (editorRef) editorRef.current = view
    containerRef.current.setAttribute('data-rich', rich ? 'true' : 'false')
    containerRef.current.setAttribute('data-surface', 'document')
    if (autoFocus) requestAnimationFrame(() => view.focus())
    return () => {
      view.destroy()
      viewRef.current = null
      if (editorRef) editorRef.current = null
    }
    // Mount once: the buffer is owned by the view from here on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({ effects: readOnlyCompartment.reconfigure(readOnlyExtension(readOnly)) })
  }, [readOnly])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({ effects: decoConfigCompartment.reconfigure(makeDecoExtension({ richFormatting: rich })) })
    containerRef.current?.setAttribute('data-rich', rich ? 'true' : 'false')
  }, [rich])

  const cls = ['mde-document', className].filter(Boolean).join(' ')
  return <div ref={containerRef} className={cls} />
}

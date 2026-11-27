// @ts-nocheck — vendored from the mural.ink playground. Kept verbatim; its types
// are looser than this repo's strict config. Behavior validated at runtime.
/**
 * MarkdownEditor
 *
 * A single-surface markdown editor built on CodeMirror 6.
 * Markdown syntax is visible but decorated in-place — there is no
 * separate preview panel.
 *
 * This is the shared editor primitive (@muralink/editor): the same engine
 * powers notes, murales blocks, embed dashboards and any future module.
 * All @codemirror/* imports are contained within this package.
 *
 * Public API:
 *   <MarkdownEditor
 *     value={string}
 *     onChange={(value: string) => void}
 *     placeholder?: string
 *     autoFocus?: boolean
 *     readOnly?: boolean                               // read vs edit surface
 *     richFormatting?: boolean                         // default: the raw-markdown switch
 *     actionBar?: 'none' | 'compact' | 'full'          // default: 'none'
 *     density?: 'fill' | 'compact'                     // default: 'fill'
 *     aspectRatio?: number                             // optional W/H box
 *     className?: string
 *   />
 *
 * richFormatting controls both formatting and syntax visibility:
 *   • true: rich mode with syntax markers (e.g. <h1><span># </span>Title</h1>)
 *   • false: pretty mode with formatting only (e.g. <h1>Title</h1>)
 *   It is the initial value; the built-in 'full' action bar can toggle it.
 *
 * actionBar mounts the shared format Toolbar above the surface:
 *   • 'none'    — surface only (no chrome)
 *   • 'compact' — format buttons only (Bold/Italic/Code/list/heading)
 *   • 'full'    — format buttons + rich/plain toggle
 *
 * density='compact' densifies the surface (canvas blocks) via the shared
 * `.mde-compact` styles. aspectRatio wraps the surface in an aspect-ratio box.
 */

import { useEffect, useRef, useState } from 'react'
import { EditorView } from '@codemirror/view'
import { Transaction } from '@codemirror/state'
import { minimalChange } from './engine/remote'
import { createEditorState, readOnlyCompartment, readOnlyExtension } from './engine/createEditorState'
import { decoConfigCompartment, makeDecoExtension } from './engine/decorations'
import { Toolbar } from './Toolbar'
import { useRawMarkdown } from './rawMarkdown'
import { setEditorLang, type Lang } from './strings'
import './MarkdownEditor.css'
import './editor.css'

export interface MarkdownEditorProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  autoFocus?: boolean
  readOnly?: boolean
  richFormatting?: boolean
  /** Built-in format toolbar. Default 'none' (surface only). */
  actionBar?: 'none' | 'compact' | 'full'
  /** Surface density. 'compact' = canvas-block styling (`.mde-compact`). */
  density?: 'fill' | 'compact'
  /** Optional aspect-ratio (width/height) box around the surface. */
  aspectRatio?: number
  className?: string
  // optional external ref to access the underlying EditorView
  editorRef?: React.MutableRefObject<import('@codemirror/view').EditorView | null>
  /**
   * Host extensions, installed at mount (a collaboration binding). Changing
   * them needs a remount — key the editor on whatever they belong to.
   */
  extensions?: import('@codemirror/state').Extension[]
  /**
   * Whether a new `value` is pushed into the editor (default true). False when
   * something else drives the document — a collaboration binding owns it, and
   * `value` is only the text it started from.
   */
  syncValue?: boolean
  /** The language of the editor's own controls (toolbar, link bubble, widgets). Default 'es'. */
  lang?: Lang
}

export function MarkdownEditor({
  value,
  onChange,
  placeholder,
  autoFocus = false,
  readOnly = false,
  richFormatting,
  actionBar = 'none',
  density = 'fill',
  aspectRatio,
  className,
  editorRef,
  extensions,
  syncValue = true,
  lang = 'es',
}: MarkdownEditorProps) {
  // Before the first widget is built (they read it when they render).
  setEditorLang(lang)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  // Keep onChange in a ref so that the editor listener never captures a stale closure
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  // Semi-controlled rich mode: seeded from the prop, kept in sync when the prop
  // changes, and toggleable in-place by the built-in 'full' action bar.
  // No prop: the person's "see raw markdown" switch (refined unless asked).
  const [rawPref] = useRawMarkdown()
  const wanted = richFormatting ?? rawPref
  const [rich, setRich] = useState(wanted)
  useEffect(() => {
    setRich(wanted)
  }, [wanted])

  // ── Mount / unmount ──────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return

    const view = new EditorView({
      state: createEditorState({
        doc: value,
        onChange: (val) => onChangeRef.current(val),
        placeholder,
        readOnly,
        decoConfig: { richFormatting: rich },
        ...(extensions ? { extensions } : {}),
      }),
      parent: containerRef.current,
    })

    viewRef.current = view
    if (editorRef) editorRef.current = view
    // Expose current mode to CSS-based widgets (bullet glyph toggle)
    if (containerRef.current) containerRef.current.setAttribute('data-rich', rich ? 'true' : 'false')

    if (autoFocus) {
      // Defer to allow the DOM to settle (e.g. inside portals/overlays)
      requestAnimationFrame(() => view.focus())
    }

    return () => {
      view.destroy()
      viewRef.current = null
      if (editorRef) editorRef.current = null
    }
    // Intentionally omit `value` — we handle external changes in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── External value changes (switching notes, another person's edit) ──
  // Only the part that differs is replaced, so the caret is mapped through
  // the change instead of being thrown to the end — somebody else typing in
  // the same note must not move yours. Marked remote: it is not this
  // person's edit, so onChange stays quiet (no echo save) and undo skips it.
  useEffect(() => {
    const view = viewRef.current
    if (!view || !syncValue) return

    const change = minimalChange(view.state.doc.toString(), value)
    if (change) {
      view.dispatch({
        changes: change,
        annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)],
      })
    }
  }, [value, syncValue])

  // ── readOnly changes ──────────────────────────────────────────────
  // Reconfigured in place: rebuilding the state would drop history and every
  // field, and the decorations plugin re-reads `editable` on its own.
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({ effects: readOnlyCompartment.reconfigure(readOnlyExtension(readOnly)) })
  }, [readOnly])

  // ── Hot-swap decoration config (no remount) ───────────────────────
  // When rich mode changes, reconfigure the Compartment in-place
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: decoConfigCompartment.reconfigure(
        makeDecoExtension({ richFormatting: rich }),
      ),
    })
    if (containerRef.current) containerRef.current.setAttribute('data-rich', rich ? 'true' : 'false')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rich])

  const wrapped = actionBar !== 'none' || aspectRatio != null
  const surfaceCls = ['mde-editor', density === 'compact' && 'mde-compact', className]
    .filter(Boolean)
    .join(' ')

  // A short note — an empty one above all — is one line of text over a box of
  // nothing. CodeMirror only listens on that line; a click anywhere below it
  // did nothing, and an empty note in a widget looked uneditable. Any press on
  // the box that is not on the text puts the caret at the end.
  function focusFromBox(e: React.MouseEvent<HTMLDivElement>) {
    const view = viewRef.current
    if (!view || !view.state.facet(EditorView.editable)) return
    if (e.button !== 0 || view.contentDOM.contains(e.target as Node)) return
    // A panel the editor hangs off the text (the link bubble) is not the box.
    if ((e.target as Element).closest?.('.cm-tooltip')) return
    e.preventDefault()
    const end = view.state.doc.length
    view.dispatch({ selection: { anchor: end }, scrollIntoView: true })
    view.focus()
  }

  const surface = (
    <div
      ref={containerRef}
      className={surfaceCls}
      style={wrapped ? { flex: 1, minHeight: 0 } : undefined}
      onMouseDown={focusFromBox}
    />
  )

  // Preserve the original bare-surface behavior when there is no chrome.
  if (!wrapped) return surface

  const column = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {actionBar !== 'none' ? (
        <Toolbar
          editorRef={viewRef}
          rich={rich}
          onToggleRich={() => setRich((v) => !v)}
          showRichToggle={actionBar === 'full'}
        />
      ) : null}
      {surface}
    </div>
  )

  if (aspectRatio != null) {
    return <div style={{ aspectRatio: String(aspectRatio), width: '100%' }}>{column}</div>
  }
  return column
}

// Public surface of mural-engine/document — the ONE document editor (was
// @muralink/editor in muralink-platform and a copy in muralink-cms kernel/editor).
// Consumers import only from here; all @codemirror/* internals stay in this package.
export { MarkdownEditor } from './MarkdownEditor.tsx'
// "See raw markdown": one per-person switch every editor follows when the host
// passes no `richFormatting`. Refined by default.
// The recursive bubble menu: round icon bubbles, a ⋯ badge opens a branch of
// children above, a title tooltip after a 0.6 s rest.
export { createBubbleTree, lineIcon, BUBBLE_TOOLTIP_DELAY_MS } from './engine/bubbleTree.ts'
export type { BubbleNode, BubbleTreeHandle } from './engine/bubbleTree.ts'
export { useRawMarkdown, getRawMarkdown, setRawMarkdown, subscribeRawMarkdown } from './rawMarkdown.ts'
export type { MarkdownEditorProps } from './MarkdownEditor.tsx'
// Command helpers for callers that drive the live EditorView themselves.
export { Toolbar, wrapSelection, prefixLines } from './Toolbar.tsx'
export type { ToolbarProps } from './Toolbar.tsx'
// The dialect's own rules, as plain string helpers — usable far from the editor
// (a preview that strips metadata, an exporter, a server-side digest). The
// syntax they implement is specified in MARKDOWN.md.
export { taskStamps, normalizeDoneStamp } from './engine/taskStamp.js'
export { readDoneStamp, stripDoneStamp, formatDoneStamp, formatRelative } from './engine/stamp.js'
export type { TaskStampOptions } from './engine/taskStamp.js'
export { matchTaskLine, isEmptyTaskLine, taskPrefixLike } from './engine/tasks.js'
export type { TaskLine } from './engine/tasks.js'
// Instance links: `[Noa](mural:contact/c-8f2a)`. The syntax is pure strings;
// what a card LOOKS like is the host's, installed once with setInstanceRenderer.
export {
  INSTANCE_SCHEME,
  INSTANCE_DRAG_MIME,
  formatInstanceLink,
  parseInstanceHref,
  matchInstanceLine,
  readInstanceDrag,
  isInstanceDrag,
  setInstanceRenderer,
  getInstanceRenderer,
} from './engine/instance.js'
export type { InstanceRef, InstanceRenderer } from './engine/instance.js'
// Getting other formats IN: any text file, Word, OpenDocument or RTF, converted
// once into our markdown. See MARKDOWN.md § "Importing".
export { importDocument, IMPORT_ACCEPT, decodeText, isProbablyText } from './import/index.js'
export type { ImportedDocument, ImportSource, ImportKind } from './import/index.js'

// ── Document surface ─────────────────────────────────────────────────────────
// One editor per document: blocks with stable ids, widget lines drawn as block
// widgets by the host, text pushed in without touching history.
export { DocumentSurface } from './DocumentSurface.tsx'
export type { DocumentSurfaceProps } from './DocumentSurface.tsx'
export {
  segments, segmentsField, segmentText, getSegments, segmentAt, setSegmentIds, defaultIsWidgetLine,
} from './engine/segments.js'
export type { Segment, TextSegment, SegmentsConfig, SegmentIdAt } from './engine/segments.js'
export { blockWidgets, blockWidgetsActive, widgetRuns } from './engine/blockWidgets.js'
export type { BlockWidgetsConfig, WidgetRun } from './engine/blockWidgets.js'
export { docKeymap, docKeyBindings } from './engine/docKeymap.js'
export { blockDrag, moveBlock } from './engine/blockDrag.js'
export type { DocKeymapOptions } from './engine/docKeymap.js'
export { pushRemoteDoc, minimalChange, domEventHandlers } from './engine/remote.js'
export type { PushOptions } from './engine/remote.js'
export { readOnlyCompartment, readOnlyExtension, isRemoteTransaction } from './engine/createEditorState.js'

// Notes pointing at notes: Cmd+click promotes a list item, `[[` picks a note.
// The app installs the provider (its notes store) once at boot.
export { setNoteLinks, getNoteLinks } from './engine/noteLinks.js'
export type { NoteLinkProvider } from './engine/noteLinks.js'
export { planPromotion } from './engine/promote.js'
export type { Promotion } from './engine/promote.js'

// The editor's own words: ca / es / en (the controls, never the document).
export { setEditorLang, getEditorLang, EDITOR_LANGS } from './strings.ts'
export type { Lang as EditorLang } from './strings.ts'

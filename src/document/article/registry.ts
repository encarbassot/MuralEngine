// THE LIBRARY: every module and the widgets it lets a document hold.
//
// A widget of a document is a COMPONENT of the site's registry that declares
// `fit: "flow"` (sites.mural.ink plan §6.1): it sits in the text, as wide as
// the page, as tall as it needs. The article editor lists them by module in its
// side panel; a module adds its own by adding an entry (ecommerce: a product,
// appointments: «book», drive: a file to download).
//
// Two ways a widget lands in a document, both markdown first:
//   - `insertText`: it IS markdown (a fenced code block). Inserted as text, read
//     by any renderer, nothing to store besides the text.
//   - otherwise it is an ELEMENT `{ kind: 'widget', widget: { type, props } }`
//     whose line in the text is `[label](mural:widget/<elementId>)` — the same
//     block reference murales uses (docs/document/MARKDOWN.md § Block references).
//
// The shape is deliberately small and structural, so the registry the site
// components session builds (`defineComponent` with `fit`, typed props, ONE
// React implementation) can be handed in as it is: anything with `type`,
// `label`, `fit` and a `Component` is a DocWidget.

import type { ComponentType } from 'react'

export type WidgetFit = 'flow' | 'fill' | 'contain'

export interface DocWidgetProps<P = Record<string, unknown>> {
  props: P
  /** True inside the editor (the visitor's page never sets it). */
  editing?: boolean
}

export interface DocWidget<P extends Record<string, unknown> = Record<string, unknown>> {
  /** Unique across the library: `<module>/<name>`, e.g. `essentials/carousel`. */
  type: string
  label: string
  description?: string
  /** SVG path data (24×24, stroke), drawn by the panel. Never an emoji. */
  icon?: string | string[]
  /** How it sits in a box (§6.1). Only `flow` widgets go into documents; absent = flow. */
  fit?: WidgetFit
  /** Props of a fresh one. */
  defaults?: P
  /** Markdown it inserts instead of an element (a fenced code block). */
  insertText?: string
  /** The ONE implementation: the same component the visitor's page renders. */
  Component?: ComponentType<DocWidgetProps<P>>
}

export interface WidgetLibraryModule {
  /** The module's id (`essentials`, `ecommerce`, `appointments`…). */
  id: string
  label: string
  icon?: string | string[]
  // A module mixes widgets of any props; each is typed where it is defined.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  widgets: DocWidget<any>[]
}

export type WidgetLibrary = WidgetLibraryModule[]

/** Typed helper for a module's widget (props inferred from `defaults`). */
export function defineDocWidget<P extends Record<string, unknown>>(w: DocWidget<P>): DocWidget<P> {
  return w
}

/** Only what a document can hold: `fit: "flow"` (or no fit declared), modules left empty dropped. */
export function flowLibrary(library: WidgetLibrary): WidgetLibrary {
  return library
    .map((m) => ({ ...m, widgets: m.widgets.filter((w) => (w.fit ?? 'flow') === 'flow') }))
    .filter((m) => m.widgets.length > 0)
}

/** Every widget by type. */
export function widgetIndex(library: WidgetLibrary): Map<string, DocWidget> {
  const out = new Map<string, DocWidget>()
  for (const m of library) for (const w of m.widgets) out.set(w.type, w as DocWidget)
  return out
}

/** Library search: label, description, type and module label, accent- and case-blind. */
export function searchLibrary(library: WidgetLibrary, query: string): WidgetLibrary {
  const q = fold(query.trim())
  if (!q) return library
  return library
    .map((m) => ({
      ...m,
      widgets: m.widgets.filter((w) => [w.label, w.description ?? '', w.type, m.label].some((s) => fold(s).includes(q))),
    }))
    .filter((m) => m.widgets.length > 0)
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

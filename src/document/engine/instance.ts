/**
 * instance.ts — the INSTANCE LINK syntax, as plain strings.
 *
 * A note can point at a thing that lives outside it: a contact, a chronometer,
 * an appointment, a file. The dialect's answer is an ordinary markdown link
 * with a scheme of our own —
 *
 *     [Noa](mural:contact/c-8f2a19)
 *
 * and nothing more. Alone on its line the editor draws it as a CARD with the
 * live component for that kind; inline it stays a link chip. Opened by anything
 * that has never heard of us — GitHub, `cat`, a static site — it is a link
 * labelled with the thing's name, which is exactly what it is. That is the whole
 * degradation story, and it is why this is a link and not a fence or a shortcode.
 *
 * The label is a SNAPSHOT of the name (so the file reads right on its own); the
 * card shows the live one. The pair (kind, id) is the only thing that matters.
 *
 * Depends on nothing — no CodeMirror, no React, no Muralink package — so a
 * server, an exporter or a preview can read the same links.
 */

/** The scheme. Chosen over a bare path so a link is unambiguous in any context. */
export const INSTANCE_SCHEME = 'mural:'

/**
 * The drag payload this editor accepts, by interop: a JSON `{ kind, id, label }`
 * on this MIME type becomes an instance link when dropped on the surface. It is
 * a documented format, not a dependency — the editor imports nothing to read it.
 */
export const INSTANCE_DRAG_MIME = 'application/x-mural-item+json'

export interface InstanceRef {
  kind: string
  id: string
  /** The name as it was when the link was written. Never the source of truth. */
  label: string
  /**
   * A place INSIDE the thing: `mural:mural/m-12#e-7` is one block of a document.
   * Meaning belongs to the kind — the syntax only carries it.
   */
  anchor?: string
}

/** `[Noa](mural:contact/c-8f2a19)` — the bytes we write. */
export function formatInstanceLink(ref: InstanceRef): string {
  // A label is free text inside brackets: escape what would close them early,
  // and keep it on one line (a link cannot span lines in CommonMark).
  const label = (ref.label || ref.kind)
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\s+/g, ' ')
    .trim()
  const anchor = ref.anchor ? `#${encodeURIComponent(ref.anchor)}` : ''
  return `[${label}](${INSTANCE_SCHEME}${encodeURIComponent(ref.kind)}/${encodeURIComponent(ref.id)}${anchor})`
}

/**
 * The target of a `mural:` href, or null for any other link.
 *
 * Also reads the older `mural://<muralId>` form, which murales documented for
 * cross-mural links before this syntax existed. It is an alias, never written
 * again: `mural://m-12` IS `mural:mural/m-12`, and a file that used it keeps
 * working without a migration.
 */
export function parseInstanceHref(href: string): { kind: string; id: string; anchor?: string } | null {
  const raw = href.trim()
  if (!raw.toLowerCase().startsWith(INSTANCE_SCHEME)) return null
  let rest = raw.slice(INSTANCE_SCHEME.length)

  // The fragment is split off FIRST: an id may contain anything but a '#'.
  let anchor: string | undefined
  const hash = rest.indexOf('#')
  if (hash >= 0) {
    const frag = rest.slice(hash + 1).trim()
    if (frag) anchor = decodeURIComponent(frag)
    rest = rest.slice(0, hash)
  }

  // Legacy: `mural://<muralId>` — a mural, by the old spelling.
  if (rest.startsWith('//')) {
    const id = decodeURIComponent(rest.slice(2))
    if (!id) return null
    return { kind: 'mural', id, ...(anchor ? { anchor } : {}) }
  }

  const slash = rest.indexOf('/')
  if (slash <= 0) return null
  const kind = decodeURIComponent(rest.slice(0, slash))
  const id = decodeURIComponent(rest.slice(slash + 1))
  if (!kind || !id) return null
  return { kind, id, ...(anchor ? { anchor } : {}) }
}

/** The link as a whole, from `[label](mural:kind/id)`. */
const RE_LINK = /^\[((?:\\.|[^\]\\])*)\]\(\s*([^)\s]+)\s*\)$/

/**
 * The card case: a line that is NOTHING but one instance link. That is the rule
 * for drawing a block instead of a chip — same as a bare image URL elsewhere —
 * so a link inside a sentence never swallows the sentence.
 */
export function matchInstanceLine(lineText: string): InstanceRef | null {
  const m = RE_LINK.exec(lineText.trim())
  if (!m) return null
  const target = parseInstanceHref(m[2] ?? '')
  if (!target) return null
  return { ...target, label: unescapeLabel(m[1] ?? '') }
}

function unescapeLabel(label: string): string {
  return label.replace(/\\(.)/g, '$1')
}

/** A dragged thing, if this drag carries one. */
export function readInstanceDrag(dt: DataTransfer | null): InstanceRef | null {
  if (!dt) return null
  try {
    const raw = dt.getData(INSTANCE_DRAG_MIME)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<InstanceRef>
    if (typeof parsed?.kind !== 'string' || typeof parsed?.id !== 'string') return null
    return { kind: parsed.kind, id: parsed.id, label: typeof parsed.label === 'string' ? parsed.label : parsed.kind }
  } catch {
    return null
  }
}

/** Is this drag one we can drop? Readable during dragover, unlike the payload. */
export function isInstanceDrag(dt: DataTransfer | null): boolean {
  return !!dt && Array.from(dt.types).includes(INSTANCE_DRAG_MIME)
}

// ── The card renderer ────────────────────────────────────────────────────────
// The editor knows the syntax; it cannot know what a contact looks like. The
// host installs ONE renderer for the whole app — imperative on purpose, so this
// package needs neither React DOM nor a prop threaded through every surface
// that embeds an editor (notes, murales, postits, contact cells…).
//
// No renderer installed = instance links stay ordinary links. Nothing breaks.

/**
 * Fill `el` with the thing. `variant` is the box it was given: a block card
 * (the link alone on its line) or an inline chip (inside a sentence). Return a
 * cleanup function if the renderer mounts anything that must be torn down.
 */
export type InstanceRenderer = (
  ref: InstanceRef,
  el: HTMLElement,
  variant: 'card' | 'chip',
) => (() => void) | void

let renderer: InstanceRenderer | null = null

/** Installs the app's renderer. Returns the uninstall function. */
export function setInstanceRenderer(fn: InstanceRenderer | null): () => void {
  renderer = fn
  return () => { if (renderer === fn) renderer = null }
}

export function getInstanceRenderer(): InstanceRenderer | null {
  return renderer
}

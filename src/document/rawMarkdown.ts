/**
 * rawMarkdown.ts — "see the raw markdown", one switch for every editor.
 *
 * By default the editor is REFINED: `**negrita**` reads as bold, a link as its
 * label, and the markers stay out of the way. Raw is something you ask for —
 * a switch the host puts in a menu (Notas: the widget's ⋯, the app header).
 *
 * It is a preference of the person, not of a note: flipped anywhere, every
 * mounted editor follows (MarkdownEditor and DocumentSurface read it when the
 * host passes no `richFormatting`). Kept in localStorage — a per-device
 * convenience — and it survives a private window by simply being off.
 */

import { useSyncExternalStore } from 'react'

const KEY = 'muralink.editor.rawMarkdown'
const listeners = new Set<() => void>()

function read(): boolean {
  try { return globalThis.localStorage?.getItem(KEY) === '1' } catch { return false }
}

let current = read()

export function getRawMarkdown(): boolean {
  return current
}

export function setRawMarkdown(raw: boolean): void {
  if (raw === current) return
  current = raw
  try { globalThis.localStorage?.setItem(KEY, raw ? '1' : '0') } catch { /* private mode: this session only */ }
  for (const l of listeners) l()
}

export function subscribeRawMarkdown(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Another tab flipped it.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    const next = read()
    if (next === current) return
    current = next
    for (const l of listeners) l()
  })
}

/** `[raw, setRaw]` — re-renders when the switch flips anywhere. */
export function useRawMarkdown(): [boolean, (raw: boolean) => void] {
  const raw = useSyncExternalStore(subscribeRawMarkdown, getRawMarkdown, () => false)
  return [raw, setRawMarkdown]
}

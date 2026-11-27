// The side LIBRARY: every module and, inside each, the widgets it declares.
// Click a widget to insert it where the caret is; drag it onto the page to drop
// it between two blocks; `/` on an empty line comes here with the search
// focused (Enter inserts the first match, Escape goes back to the text).

import { useMemo, useState, type KeyboardEvent, type Ref } from 'react'
import { searchLibrary, type DocWidget, type WidgetLibrary } from './registry.ts'
import { et } from '../strings.ts'

/** dataTransfer type of a widget dragged from the library. */
export const DOC_WIDGET_DRAG_MIME = 'application/x-mural-doc-widget'

export interface LibraryPanelProps {
  library: WidgetLibrary
  onInsert: (widget: DocWidget) => void
  /** Escape in the search: the host puts the caret back. */
  onDismiss?: () => void
  searchRef?: Ref<HTMLInputElement>
  className?: string
}

export function LibraryPanel({ library, onInsert, onDismiss, searchRef, className }: LibraryPanelProps) {
  const [query, setQuery] = useState('')
  const shown = useMemo(() => searchLibrary(library, query), [library, query])

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      const first = shown[0]?.widgets[0]
      if (first) { e.preventDefault(); onInsert(first); setQuery('') }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setQuery('')
      onDismiss?.()
    }
  }

  return (
    <aside className={['mae-library', className].filter(Boolean).join(' ')} aria-label={et('library')}>
      <header className="mae-library-head">
        <h2>{et('library')}</h2>
        <input
          ref={searchRef}
          type="search"
          value={query}
          placeholder={et('librarySearch')}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
        />
      </header>
      <div className="mae-library-body">
        {shown.length === 0 && <p className="mae-library-empty">{et('libraryEmpty')}</p>}
        {shown.map((m) => (
          <section key={m.id} className="mae-library-module" data-module={m.id}>
            <h3><Icon d={m.icon} />{m.label}</h3>
            <ul>
              {m.widgets.map((w) => (
                <li key={w.type}>
                  <button
                    type="button"
                    className="mae-library-widget"
                    data-widget={w.type}
                    draggable
                    title={`${et('insert')}: ${w.label}`}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DOC_WIDGET_DRAG_MIME, w.type)
                      e.dataTransfer.setData('text/plain', w.label)
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    onClick={() => onInsert(w)}
                  >
                    <Icon d={w.icon} />
                    <span>
                      <strong>{w.label}</strong>
                      {w.description && <small>{w.description}</small>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  )
}

function Icon({ d }: { d?: string | string[] }) {
  const paths = d === undefined ? ['M5 5h14v14H5z'] : Array.isArray(d) ? d : [d]
  return (
    <svg className="mae-icon" viewBox="0 0 24 24" aria-hidden>
      {paths.map((p) => <path key={p} d={p} />)}
    </svg>
  )
}

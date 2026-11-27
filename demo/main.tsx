// A sample article on the article editor, with the essentials stub plus a
// second module, to show the library grouping widgets by module.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArticleEditor, ESSENTIALS, defineDocWidget, elementsFromMarkdown, type ArticleValue, type WidgetLibrary,
} from '../src/document/article/index.ts'

let n = 0
const newId = () => `demo-${++n}`

const library: WidgetLibrary = [
  ESSENTIALS,
  {
    id: 'appointments',
    label: 'Citas',
    widgets: [defineDocWidget({
      type: 'appointments/book',
      label: 'Reservar cita',
      description: 'Botón que abre la agenda',
      icon: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v5', 'M16 3v5'],
      fit: 'flow',
      defaults: { service: 'Primera visita' },
      Component: ({ props }) => <div style={{ padding: 10, background: '#f3f6fd', borderRadius: 6 }}>Reservar: <strong>{String(props.service)}</strong></div>,
    })],
  },
]

const body = `Este artículo está escrito en el **mismo motor** que Notas y Murales: un solo documento, bloques con id, y los widgets intercalados en el texto.

## Por qué una página

Se escribe pensando en ordenador: ancho de folio, texto de documento y márgenes. En el móvil se lee y se retoca.

- Haz clic en un widget de la biblioteca para insertarlo donde está el cursor.
- Arrástralo a la página para dejarlo entre dos párrafos.
- Escribe \`/\` en una línea vacía para buscarlo.`

function Demo() {
  const [value, setValue] = useState<ArticleValue>({
    title: 'Cómo preparamos la temporada',
    summary: 'Un artículo de ejemplo con texto, fotos y widgets.',
    elements: elementsFromMarkdown(body, newId),
  })
  ;(window as unknown as { article: ArticleValue }).article = value
  return <ArticleEditor value={value} onChange={setValue} library={library} newId={newId} autoFocus />
}

createRoot(document.getElementById('root')!).render(<Demo />)

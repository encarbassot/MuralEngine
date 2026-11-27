// A STUB of the CMS essentials, until the site components registry lands
// (session `sites-componentes`, muralink-cms: components with `fit: "flow"`).
// Three widgets every article needs on day one — a carousel, a code block and a
// file to download — so the editor and its library can be built and shown.
// When the real registry exists, the host passes it as `library` and this
// module is no longer used (nothing else imports it).

import { defineDocWidget, type WidgetLibraryModule } from './registry.ts'

const ICON_CAROUSEL = ['M3 7h4v10H3z', 'M9 5h6v14H9z', 'M17 7h4v10h-4z']
const ICON_CODE = ['m8 8-4 4 4 4', 'm16 8 4 4-4 4', 'm13.5 5-3 14']
const ICON_FILE = ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M12 11v6', 'm9 14 3 3 3-3']
const ICON_ESSENTIALS = ['M4 5h16', 'M4 12h10', 'M4 19h16']

export interface CarouselProps extends Record<string, unknown> {
  images: { src: string; alt?: string }[]
  caption?: string
}

export interface FileProps extends Record<string, unknown> {
  name: string
  url?: string
  size?: string
}

export const carousel = defineDocWidget<CarouselProps>({
  type: 'essentials/carousel',
  label: 'Carrusel',
  description: 'Fotos que se pasan de lado',
  icon: ICON_CAROUSEL,
  fit: 'flow',
  defaults: { images: [] },
  Component: ({ props }) => {
    const images = props.images ?? []
    return (
      <figure className="mae-w-carousel">
        <div className="mae-w-carousel-track">
          {images.length
            ? images.map((im, i) => <img key={i} src={im.src} alt={im.alt ?? ''} />)
            : [0, 1, 2].map((i) => <div key={i} className="mae-w-carousel-empty" aria-hidden />)}
        </div>
        <figcaption>{props.caption || (images.length ? `${images.length} fotos` : 'Añade fotos al carrusel')}</figcaption>
      </figure>
    )
  },
})

export const codeBlock = defineDocWidget({
  type: 'essentials/code',
  label: 'Bloque de código',
  description: 'Código con resaltado e indentación',
  icon: ICON_CODE,
  fit: 'flow',
  // Markdown first: a fenced block any renderer reads; the editor highlights it.
  insertText: '```js\n\n```',
})

export const fileDownload = defineDocWidget<FileProps>({
  type: 'essentials/file',
  label: 'Descarga de archivo',
  description: 'Un archivo que el visitante se lleva',
  icon: ICON_FILE,
  fit: 'flow',
  defaults: { name: 'documento.pdf' },
  Component: ({ props }) => (
    <div className="mae-w-file">
      <svg viewBox="0 0 24 24" aria-hidden>{ICON_FILE.map((d) => <path key={d} d={d} />)}</svg>
      <div className="mae-w-file-text">
        <strong>{props.name || 'Archivo'}</strong>
        <span>{props.size ?? 'Sin subir todavía'}</span>
      </div>
      <span className="mae-w-file-button">Descargar</span>
    </div>
  ),
})

/** The essentials module, as the library lists it. */
export const ESSENTIALS: WidgetLibraryModule = {
  id: 'essentials',
  label: 'Esenciales',
  icon: ICON_ESSENTIALS,
  widgets: [carousel, codeBlock, fileDownload],
}

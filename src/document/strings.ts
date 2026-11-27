// The editor's own words (toolbar, link bubble, list and code-block widgets,
// the article editor and its library). The widgets are built outside React, so
// the language is a module setting: MarkdownEditor / DocumentSurface /
// ArticleEditor set it from their `lang` prop, and every widget built after
// that reads it. Default Spanish, as the editor spoke before.
//
// Merged from muralink-cms kernel/editor/strings.ts (the CMS's copy had it; the
// platform's spoke a mix of hardcoded English and Spanish).

/** The languages the editor's controls speak. Never a document's language. */
export const EDITOR_LANGS = ['ca', 'es', 'en'] as const
export type Lang = (typeof EDITOR_LANGS)[number]

type Dict<K extends string> = Record<Lang, Record<K, string>>

function translator<K extends string>(dict: Dict<K>, lang: Lang): (key: K, vars?: Record<string, string | number>) => string {
  const d = dict[lang] ?? dict.en
  return (key, vars) => {
    const s = d[key] ?? dict.en[key] ?? key
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
  }
}

type Key =
  | 'bold' | 'italic' | 'code' | 'bulletList' | 'heading' | 'showSyntax' | 'hideSyntax'
  | 'editLink' | 'openLink' | 'copyLinkAddress' | 'addressCopied' | 'copyLinkText' | 'textCopied'
  | 'copyMarkdown' | 'markdownCopied' | 'moreOptions' | 'moreOptionsOf'
  | 'newItem' | 'addItem' | 'copyCode' | 'copyBlockContent' | 'copyFencedBlock' | 'cancel'
  | 'shareLink'
  | 'library' | 'librarySearch' | 'libraryEmpty' | 'insert' | 'articleTitle' | 'articleSummary' | 'zoom'

const dict: Dict<Key> = {
  en: {
    bold: 'Bold', italic: 'Italic', code: 'Code', bulletList: 'Bullet list', heading: 'Heading',
    showSyntax: 'Show markdown syntax', hideSyntax: 'Hide markdown syntax',
    editLink: 'Edit link', openLink: 'Open link', copyLinkAddress: 'Copy link address', addressCopied: 'Address copied',
    copyLinkText: 'Copy link text', textCopied: 'Text copied', copyMarkdown: 'Copy as markdown', markdownCopied: 'Markdown copied',
    moreOptions: 'More options', moreOptionsOf: 'More options for {name}',
    newItem: '+ new', addItem: 'Add item', copyCode: 'Copy code', copyBlockContent: 'Copy block content',
    copyFencedBlock: 'Copy fenced block', cancel: 'Cancel', shareLink: 'Share link',
    library: 'Library', librarySearch: 'Search widgets', libraryEmpty: 'Nothing matches', insert: 'Insert',
    articleTitle: 'Title', articleSummary: 'Summary', zoom: 'Zoom',
  },
  ca: {
    bold: 'Negreta', italic: 'Cursiva', code: 'Codi', bulletList: 'Llista de punts', heading: 'Títol',
    showSyntax: 'Mostra la sintaxi markdown', hideSyntax: 'Amaga la sintaxi markdown',
    editLink: 'Edita l’enllaç', openLink: 'Obre l’enllaç', copyLinkAddress: 'Copia l’adreça de l’enllaç', addressCopied: 'Adreça copiada',
    copyLinkText: 'Copia el text de l’enllaç', textCopied: 'Text copiat', copyMarkdown: 'Copia com a markdown', markdownCopied: 'Markdown copiat',
    moreOptions: 'Més opcions', moreOptionsOf: 'Més opcions de {name}',
    newItem: '+ nou', addItem: 'Afegeix un element', copyCode: 'Copia el codi', copyBlockContent: 'Copia el contingut del bloc',
    copyFencedBlock: 'Copia el bloc amb tanques', cancel: 'Cancel·la', shareLink: 'Comparteix l’enllaç',
    library: 'Biblioteca', librarySearch: 'Cerca widgets', libraryEmpty: 'Res no coincideix', insert: 'Insereix',
    articleTitle: 'Títol', articleSummary: 'Resum', zoom: 'Zoom',
  },
  es: {
    bold: 'Negrita', italic: 'Cursiva', code: 'Código', bulletList: 'Lista de puntos', heading: 'Título',
    showSyntax: 'Mostrar la sintaxis markdown', hideSyntax: 'Ocultar la sintaxis markdown',
    editLink: 'Editar enlace', openLink: 'Abrir enlace', copyLinkAddress: 'Copiar dirección del enlace', addressCopied: 'Dirección copiada',
    copyLinkText: 'Copiar texto del enlace', textCopied: 'Texto copiado', copyMarkdown: 'Copiar como markdown', markdownCopied: 'Markdown copiado',
    moreOptions: 'Más opciones', moreOptionsOf: 'Más opciones de {name}',
    newItem: '+ nuevo', addItem: 'Añadir elemento', copyCode: 'Copiar código', copyBlockContent: 'Copiar el contenido del bloque',
    copyFencedBlock: 'Copiar el bloque con vallas', cancel: 'Cancelar', shareLink: 'Compartir enlace',
    library: 'Biblioteca', librarySearch: 'Buscar widgets', libraryEmpty: 'Nada coincide', insert: 'Insertar',
    articleTitle: 'Título', articleSummary: 'Resumen', zoom: 'Zoom',
  },
}

let lang: Lang = 'es'

export function setEditorLang(next: Lang): void { lang = next }

export function getEditorLang(): Lang { return lang }

/** A string in the editor's current language. */
export const et = (key: Key, vars?: Record<string, string | number>): string => translator(dict, lang)(key, vars)

// mural-engine/document/article — the article editor (sites.mural.ink §5.3):
// a word-processor page on the document surface, with the library of every
// module's widgets on the side. See ArticleEditor.tsx for how it works.

export { ArticleEditor } from './ArticleEditor.tsx'
export type { ArticleEditorProps, ArticleValue } from './ArticleEditor.tsx'
export { mountArticleEditor } from './mount.tsx'
export type { ArticleEditorHandle } from './mount.tsx'
export { LibraryPanel, DOC_WIDGET_DRAG_MIME } from './LibraryPanel.tsx'
export type { LibraryPanelProps } from './LibraryPanel.tsx'
export { defineDocWidget, flowLibrary, widgetIndex, searchLibrary } from './registry.ts'
export type { DocWidget, DocWidgetProps, WidgetFit, WidgetLibrary, WidgetLibraryModule } from './registry.ts'
export { ESSENTIALS, carousel, codeBlock, fileDownload } from './essentials.tsx'
export type { CarouselProps, FileProps } from './essentials.tsx'
export { elementsFromMarkdown, articleMarkdown } from './article.ts'
export type { BufferElement } from '../buffer.ts'

// For a host that is not React (or wants the editor in a node it owns): the
// article editor in `dom`, updated with new props, unmounted with destroy().
// React and react-dom are the host's (peer dependencies), never a second copy.

import { createRoot } from 'react-dom/client'
import { ArticleEditor, type ArticleEditorProps } from './ArticleEditor.tsx'
import type { BufferElement } from '../buffer.ts'

export interface ArticleEditorHandle<E extends BufferElement = BufferElement> {
  update(props: ArticleEditorProps<E>): void
  destroy(): void
}

export function mountArticleEditor<E extends BufferElement = BufferElement>(
  dom: HTMLElement,
  props: ArticleEditorProps<E>,
): ArticleEditorHandle<E> {
  const root = createRoot(dom)
  const render = (p: ArticleEditorProps<E>) => root.render(<ArticleEditor<E> {...p} />)
  render(props)
  return { update: render, destroy: () => root.unmount() }
}

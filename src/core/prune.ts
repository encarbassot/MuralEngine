import type { Registry } from './registry.js';
import type { Doc, DocNode } from './types.js';

/** El Doc sin lo que nunca se publica (`publish: 'drop'`). El RECORRIDO se hace sobre esto, no sobre el original:
 *  si no, una referencia que solo aparece dentro de `{{private}}` arrastraría su instancia al bundle. */
export function prunePrivate(doc: Doc, registry: Registry): Doc {
  const go = (nodes: readonly DocNode[]): DocNode[] =>
    nodes.flatMap((n): DocNode[] => (registry.kind(n.kind).publish === 'drop' ? [] : n.t === 'container' ? [{ ...n, children: go(n.children) }] : [n]));
  return { ...doc, nodes: go(doc.nodes) };
}

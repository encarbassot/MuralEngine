/*
 * TRAMOS · se DEDUCEN de los átomos, nunca se guardan. Regla única: CONTIGÜIDAD = AGRUPACIÓN.
 *   · átomos seguidos de la misma familia (`check`, `bullet`, `number`, `instance`) → un tramo `list`;
 *   · celdas seguidas → un tramo `cells` (el layout decide si es Strip o Grid con el ancho que tenga);
 *   · cualquier otra cosa en medio (texto, una línea vacía, un widget) corta el tramo: una rejilla con un párrafo en
 *     medio son DOS rejillas;
 *   · los contenedores son frontera: un tramo nunca cruza la marca de un contenedor (cada uno deduce los suyos).
 * El id de un tramo es el de su primer átomo (`cells:<id>`): la metadata del tramo (escala, filas) cuelga de ahí.
 */
import type { Registry } from './registry.js';
import type { Atom, DocNode, Span } from './types.js';

export function inferSpans(nodes: readonly DocNode[], registry: Registry): Span[] {
  const spans: Span[] = [];
  for (const n of nodes) {
    if (n.t === 'container') {
      spans.push({ kind: 'container', id: 'container:' + n.id, node: n, children: inferSpans(n.children, registry) });
      continue;
    }
    const k = registry.kind(n.kind);
    const last = spans[spans.length - 1];
    if (k.cell) {
      if (last?.kind === 'cells') last.items.push(n);
      else spans.push({ kind: 'cells', id: 'cells:' + n.id, items: [n] });
    } else if (k.family) {
      if (last?.kind === 'list' && last.family === k.family) last.items.push(n);
      else spans.push({ kind: 'list', id: 'list:' + n.id, family: k.family, items: [n] });
    } else {
      spans.push({ kind: 'single', id: n.id, node: n });
    }
  }
  return spans;
}

/** Lo inverso (para comprobar que no se pierde nada): tramos → átomos y contenedores en orden. */
export function spansToNodes(spans: readonly Span[]): DocNode[] {
  return spans.flatMap((s): DocNode[] => (s.kind === 'single' ? [s.node] : s.kind === 'container' ? [s.node] : (s.items as Atom[])));
}

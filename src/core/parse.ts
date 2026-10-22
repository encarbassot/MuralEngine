/*
 * GRAMÁTICA · texto plano ↔ Doc. Ida y vuelta EXACTA: serialize(parse(t)) === t para cualquier texto con `\n`.
 *
 *   línea 0            título (fila 0, fija; nunca lleva id)
 *   <sangría><cuerpo>[ ^id]
 *     cuerpo de átomo  lo reconoce el primer kind de línea cuyo `match` acierta (por prioridad)
 *     {{name args}}    abre un contenedor si `name` es un kind contenedor registrado (split, stack, card, private…)
 *     {{col}}          separa columnas dentro de un contenedor con separador (`split`)
 *     {{end}}          cierra el contenedor abierto
 *   Una marca `{{…}}` que no es nada de lo anterior es TEXTO (nunca se pierde).
 *   Un contenedor sin `{{end}}` se cierra solo al final y se recuerda (`closed: false`) para no inventar el cierre.
 */
import { defaultIdGen, splitLineId, withLineId, type IdGen } from './ids.js';
import { parseRef } from './refs.js';
import type { Registry } from './registry.js';
import type { Atom, Container, Doc, DocNode } from './types.js';

export interface ParseOptions {
  /** Generador de ids efímeros para las líneas sin `^id`. */
  idGen?: IdGen;
}

const OPEN = /^\{\{([a-z][\w-]*)(?:\s+([^}]*))?\}\}$/;
const INDENT = /^[ \t]*/;

interface Frame {
  node: Container;
  /** Dónde van los hijos ahora (el contenedor o su columna actual). */
  target: DocNode[];
}

export function parse(text: string, registry: Registry, { idGen = defaultIdGen }: ParseOptions = {}): Doc {
  const [title = '', ...rest] = text.replace(/\r\n?/g, '\n').split('\n');
  const root: DocNode[] = [];
  const stack: Frame[] = [];
  const target = () => (stack.length ? stack[stack.length - 1]!.target : root);
  const lineKinds = registry.lineKinds();

  for (const raw of rest) {
    const { body: withIndent, id } = splitLineId(raw);
    const indent = INDENT.exec(withIndent)![0];
    const body = withIndent.slice(indent.length);
    const nodeId = id ?? idGen();
    const top = stack[stack.length - 1];

    if (body === '{{end}}' && top && !id) {
      top.node.closed = true;
      stack.pop();
      continue;
    }
    if (body === '{{col}}' && top && registry.kind(top.node.kind).separator === 'col') {
      const col = newContainer('col', '', indent, nodeId, !!id);
      top.node.children.push(col);
      top.target = col.children;
      continue;
    }
    const open = OPEN.exec(body);
    if (open && open[1] !== 'col' && registry.isContainer(open[1]!)) {
      const node = newContainer(open[1]!, open[2] ?? '', indent, nodeId, !!id);
      target().push(node);
      const frame: Frame = { node, target: node.children };
      if (registry.kind(node.kind).separator) {
        // La primera columna es implícita (no lleva marca propia).
        const first = newContainer('col', '', indent, idGen(), false);
        node.children.push(first);
        frame.target = first.children;
      }
      stack.push(frame);
      continue;
    }
    target().push(parseAtom(body, indent, nodeId, !!id, lineKinds));
  }
  return { title, nodes: root };
}

function newContainer(kind: string, args: string, indent: string, id: string, persisted: boolean): Container {
  return { t: 'container', kind, args, indent, id, persisted, children: [], closed: false };
}

function parseAtom(body: string, indent: string, id: string, persisted: boolean, kinds: ReturnType<Registry['lineKinds']>): Atom {
  for (const k of kinds) {
    const hit = k.match!(body);
    if (!hit) continue;
    const atom: Atom = { t: 'atom', kind: k.name, id, persisted, indent, content: hit.content, data: hit.data ?? {} };
    const ref = k.name === 'widget' ? null : parseRef(hit.content);
    if (ref) atom.ref = ref;
    return atom;
  }
  // Sin `text` registrado no hay red de seguridad: mejor fallar que perder una línea.
  throw new Error(`Ningún kind reconoce la línea: ${JSON.stringify(body)}`);
}

export function serialize(doc: Doc, registry: Registry): string {
  const out: string[] = [doc.title];
  const write = (nodes: readonly DocNode[]) => {
    for (const n of nodes) {
      const suffix = (body: string) => (n.persisted ? withLineId(body, n.id) : body);
      if (n.t === 'atom') {
        out.push(suffix(n.indent + registry.kind(n.kind).serialize(n)));
        continue;
      }
      const c = n;
      const indent = c.indent;
      out.push(suffix(`${indent}{{${c.kind}${c.args ? ' ' + c.args : ''}}}`));
      if (registry.kind(c.kind).separator) {
        c.children.forEach((col, i) => {
          if (col.t !== 'container') return;
          if (i > 0) out.push(col.persisted ? withLineId(`${col.indent}{{col}}`, col.id) : `${col.indent}{{col}}`);
          write(col.children);
        });
      } else {
        write(c.children);
      }
      if (c.closed) out.push(`${indent}{{end}}`);
    }
  };
  write(doc.nodes);
  return out.join('\n');
}

/** Recorre todos los nodos (contenedores incluidos), en orden de documento. */
export function* walk(nodes: readonly DocNode[]): Generator<DocNode> {
  for (const n of nodes) {
    yield n;
    if (n.t === 'container') yield* walk(n.children);
  }
}

/** Vuelve permanentes los ids (antes de colgar metadata de una línea, arrastrarla o promoverla). */
export function persistIds(doc: Doc): Doc {
  const map = (nodes: readonly DocNode[]): DocNode[] =>
    nodes.map((n) => (n.t === 'atom' ? (n.kind === 'blank' ? n : { ...n, persisted: true }) : { ...n, persisted: n.kind === 'col' ? n.persisted : true, children: map(n.children) }));
  return { ...doc, nodes: map(doc.nodes) };
}

/** Busca un nodo por id de línea. */
export const findNode = (doc: Doc, id: string): DocNode | undefined => [...walk(doc.nodes)].find((n) => n.id === id);

/*
 * INPUT QUE ESCALA · el mismo editor a tres escalas: línea → área → documento. Sube con Enter, al pegar varias
 * líneas o al crecer; NUNCA baja solo (borrar no te devuelve a una línea: lo decide el usuario).
 *
 * RECURSIÓN POR SANGRÍA · sangrar bajo una línea = escribir el contenido de esa línea como instancia hija, sin salir
 * del padre: la línea pasa a referencia `[[hija|título]]` y lo sangrado vive en el texto de la hija.
 */
import { parse, serialize } from './parse.js';
import { refToken } from './refs.js';
import type { Registry } from './registry.js';
import type { Atom, DocNode } from './types.js';

export type InputScale = 'line' | 'area' | 'document';
const RANK: Record<InputScale, number> = { line: 0, area: 1, document: 2 };

export interface ScaleThresholds {
  /** Caracteres de una sola línea a partir de los que pasa a área. */
  lineChars?: number;
  /** Líneas a partir de las que pasa a documento. */
  documentLines?: number;
}

export function scaleFor(text: string, { pasted = false, lineChars = 80, documentLines = 8 }: ScaleThresholds & { pasted?: boolean } = {}): InputScale {
  const n = text.split('\n').length;
  if (n >= documentLines || (pasted && n > 2)) return 'document';
  if (n > 1 || text.length > lineChars) return 'area';
  return 'line';
}

/** La escala nueva: la mayor entre la de ahora y la que pide el texto. */
export const nextScale = (prev: InputScale, text: string, opts?: Parameters<typeof scaleFor>[1]): InputScale => {
  const want = scaleFor(text, opts);
  return RANK[want] > RANK[prev] ? want : prev;
};

/**
 * Promueve una línea con lo sangrado debajo a instancia hija.
 * Devuelve el texto nuevo del padre y el de la hija (título = contenido de la línea; cuerpo = lo sangrado, con la
 * sangría común quitada). v0: solo líneas de primer nivel del documento, y que no sean ya referencia.
 */
export function promoteIndented(parentText: string, lineId: string, childId: string, registry: Registry): { parentText: string; childText: string } {
  const doc = parse(parentText, registry);
  const i = doc.nodes.findIndex((n) => n.id === lineId);
  const line = doc.nodes[i];
  if (!line || line.t !== 'atom') throw new Error('Línea no encontrada (o no es un átomo de primer nivel).');
  if (line.ref) throw new Error('La línea ya es una referencia.');
  let j = i + 1;
  const deeper = (n: DocNode | undefined) => !!n && n.t === 'atom' && n.kind !== 'blank' && n.indent.length > line.indent.length && n.indent.startsWith(line.indent);
  while (deeper(doc.nodes[j])) j++;
  const body = doc.nodes.slice(i + 1, j) as Atom[];
  const base = body[0]?.indent ?? '';
  const childBody = body.map((a) => ({ ...a, indent: a.indent.startsWith(base) ? a.indent.slice(base.length) : a.indent.trimStart() }));
  const childText = serialize({ title: line.content, nodes: childBody }, registry);
  const ref: Atom = { ...line, content: refToken(childId, line.content), ref: { id: childId, title: line.content } };
  const nodes = [...doc.nodes.slice(0, i), ref, ...doc.nodes.slice(j)];
  return { parentText: serialize({ ...doc, nodes }, registry), childText };
}

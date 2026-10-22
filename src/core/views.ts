/*
 * VISTAS · datos ≠ vistas. Una vista es una forma de representar instancias y declara:
 *   · su base: `document` (columna en orden de texto) o `mural` (lienzo: flujo + piezas absolutas);
 *   · `needs`: la MATRIZ vista × tipo — qué campos de cada tipo necesita (`*` = cualquier tipo). La vista documento
 *     no necesita `vehicle`; la vista «vehículo» sí. Lo que no pide no se le da (`project`): minimiza datos y es lo
 *     que usa publicar como lista blanca de campos;
 *   · `traverse`: su script de recorrido / filtrado (self, children, dfs, bfs, query, planets).
 * Lo propio de cada vista (posición, orden, escala, plegado, estado flotante) es METADATA DE VISTA por instancia y
 * por padre, nunca contenido: cambiar de vista solo cambia qué claves se leen; nada se destruye.
 */
import { bfs, dashboardIds, dfs, type ChildrenOf, type DensityOptions } from './graph.js';
import type { Scale } from './layout.js';
import type { Instance } from './types.js';

export type TraverseSpec =
  | { strategy: 'self' }
  | { strategy: 'children' }
  | { strategy: 'dfs' | 'bfs'; depth?: number }
  | { strategy: 'query'; where: (inst: Instance) => boolean }
  | ({ strategy: 'planets'; pinned?: readonly string[] } & DensityOptions);

export interface ViewDef {
  id: string;
  base: 'document' | 'mural';
  label?: string;
  /** tipo (o `*`) → campos que necesita (`'*'` = todos). */
  needs?: Readonly<Record<string, readonly string[] | '*'>>;
  traverse?: TraverseSpec;
}

/** Campos que una vista necesita de una instancia con estos tipos (unión; `'*'` si alguno pide todos). */
export function fieldsFor(view: ViewDef, types: readonly string[]): readonly string[] | '*' {
  const needs = view.needs ?? {};
  const out = new Set<string>();
  for (const key of ['*', ...types]) {
    const f = needs[key];
    if (f === '*') return '*';
    for (const x of f ?? []) out.add(x);
  }
  return [...out];
}

/** La instancia con SOLO los campos que la vista pide. */
export function project(inst: Instance, view: ViewDef): Instance {
  const want = fieldsFor(view, inst.types);
  if (want === '*') return inst;
  const fields = Object.fromEntries(Object.entries(inst.fields ?? {}).filter(([k]) => want.includes(k)));
  return { ...inst, fields };
}

export interface TraverseInput {
  root: string;
  childrenOf: ChildrenOf;
  /** Todas las instancias conocidas (para `query` y `planets`). */
  all?: readonly Instance[];
}

/** Qué instancias pinta una vista, en su orden. */
export function traverse(view: ViewDef, { root, childrenOf, all = [] }: TraverseInput): string[] {
  const t = view.traverse ?? { strategy: 'self' };
  switch (t.strategy) {
    case 'self':
      return [root];
    case 'children':
      return [...childrenOf(root)];
    case 'dfs':
      return dfs(root, childrenOf, t.depth);
    case 'bfs':
      return bfs(root, childrenOf, t.depth);
    case 'query':
      return all.filter(t.where).map((i) => i.id);
    case 'planets':
      return dashboardIds(all.map((i) => i.id), childrenOf, t);
  }
}

/* ---------- Metadata de vista ---------- */

export type Presentation = 'block' | 'floating';

export interface ViewMeta {
  /** Mural: orden en el flujo. */
  index?: number;
  /** Mural: pieza absoluta en el lienzo. */
  isAbsolute?: boolean;
  x?: number;
  y?: number;
  scale?: Scale;
  /** Tramo de celdas: 1 = tira forzada. */
  rows?: number;
  collapsed?: boolean;
  presentation?: Presentation;
  /** Fila virtual movida: va detrás de esta línea. */
  after?: string;
}

/** Clave de metadata: vista × padre × hija (id de línea, de tramo o de instancia). */
export const metaKey = (viewId: string, parentId: string, childKey: string): string => `${viewId}|${parentId}|${childKey}`;

export interface MetaStore {
  get(key: string): ViewMeta | undefined;
  set(key: string, patch: ViewMeta): void;
}

export function memoryMetaStore(initial: Record<string, ViewMeta> = {}): MetaStore & { dump(): Record<string, ViewMeta> } {
  const m = new Map(Object.entries(initial));
  return {
    get: (k) => m.get(k),
    set: (k, patch) => void m.set(k, { ...m.get(k), ...patch }),
    dump: () => Object.fromEntries(m),
  };
}

/**
 * Disposición en una vista mural: lo absoluto va al lienzo con su x/y; lo demás fluye por `index` (lo que no tiene
 * usa su posición en el texto; a igualdad gana el colocado a mano). En una vista documento el orden es SIEMPRE el del texto (el orden es contenido).
 */
export function arrange(view: ViewDef, parentId: string, keys: readonly string[], store: MetaStore) {
  if (view.base === 'document') return { flow: [...keys], absolute: [] as { key: string; x: number; y: number }[] };
  const meta = (k: string) => store.get(metaKey(view.id, parentId, k)) ?? {};
  const absolute = keys.filter((k) => meta(k).isAbsolute).map((k) => ({ key: k, x: meta(k).x ?? 0, y: meta(k).y ?? 0 }));
  const flow = keys
    .filter((k) => !meta(k).isAbsolute)
    .map((k, i) => ({ k, i, idx: meta(k).index ?? i, own: meta(k).index != null ? 0 : 1 }))
    .sort((a, b) => a.idx - b.idx || a.own - b.own || a.i - b.i)
    .map((x) => x.k);
  return { flow, absolute };
}

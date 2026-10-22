/*
 * GRAFO · todo es un árbol con multi-padre (una instancia puede estar referenciada desde varios sitios).
 * Las aristas salen del texto: cada `[[id|…]]` de una instancia es una hija. Funciones puras y a prueba de ciclos.
 *
 * DENSIDAD: se clasifican los nodos por cuántos descendientes distintos tienen:
 *   planeta (muchos) → luna (intermedio) → satélite (alguno) → hoja (ninguno).
 * Es estructural (no es un tipo): cambia sola al crecer el árbol. Un dashboard principal enseña los planetas,
 * lo fijado a mano y los widgets.
 */
import { refsIn } from './refs.js';
import type { Instance } from './types.js';

export type ChildrenOf = (id: string) => readonly string[];

/** Aristas desde el texto de cada instancia (hijas en orden, sin repetir). */
export function graphOf(instances: readonly Instance[]): { ids: string[]; childrenOf: ChildrenOf } {
  const map = new Map(instances.map((i) => [i.id, [...new Set(refsIn(i.text).map((r) => r.id))]]));
  return { ids: [...map.keys()], childrenOf: (id) => map.get(id) ?? [] };
}

export function dfs(root: string, childrenOf: ChildrenOf, maxDepth = Infinity): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const go = (id: string, d: number) => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
    if (d < maxDepth) for (const c of childrenOf(id)) go(c, d + 1);
  };
  go(root, 0);
  return out;
}

export function bfs(root: string, childrenOf: ChildrenOf, maxDepth = Infinity): string[] {
  const seen = new Set([root]);
  const out: string[] = [];
  let level = [root];
  for (let d = 0; level.length; d++) {
    out.push(...level);
    if (d >= maxDepth) break;
    const next: string[] = [];
    for (const id of level) for (const c of childrenOf(id)) if (!seen.has(c)) (seen.add(c), next.push(c));
    level = next;
  }
  return out;
}

/** Nº de descendientes DISTINTOS (multi-padre y ciclos no cuentan dos veces). */
export const descendantCount = (id: string, childrenOf: ChildrenOf): number => dfs(id, childrenOf).length - 1;

export type DensityLevel = 'planet' | 'moon' | 'satellite' | 'leaf';

export interface DensityOptions {
  /** Descendientes para ser planeta (por defecto 20). */
  planet?: number;
  /** Para ser luna (por defecto 5). */
  moon?: number;
}

export interface DensityInfo {
  level: DensityLevel;
  size: number;
  /** Planetas (o lunas, para un satélite) más cercanos hacia arriba: los cuerpos alrededor de los que orbita. */
  orbits: string[];
}

export function classifyDensity(ids: readonly string[], childrenOf: ChildrenOf, { planet = 20, moon = 5 }: DensityOptions = {}): Map<string, DensityInfo> {
  const parents = new Map<string, string[]>();
  for (const id of ids) for (const c of childrenOf(id)) parents.set(c, [...(parents.get(c) ?? []), id]);
  const size = new Map(ids.map((id) => [id, descendantCount(id, childrenOf)]));
  const levelOf = (n: number): DensityLevel => (n >= planet ? 'planet' : n >= moon ? 'moon' : n >= 1 ? 'satellite' : 'leaf');

  // Hacia arriba por BFS hasta el primer cuerpo de un rango mayor en cada rama.
  const orbitsOf = (id: string, level: DensityLevel): string[] => {
    if (level === 'planet') return [];
    const bigger = (l: DensityLevel) => (level === 'moon' ? l === 'planet' : l === 'planet' || l === 'moon');
    const found = new Set<string>();
    const seen = new Set([id]);
    let frontier = parents.get(id) ?? [];
    while (frontier.length) {
      const next: string[] = [];
      for (const p of frontier) {
        if (seen.has(p)) continue;
        seen.add(p);
        if (bigger(levelOf(size.get(p) ?? 0))) found.add(p);
        else next.push(...(parents.get(p) ?? []));
      }
      frontier = next;
    }
    return [...found];
  };

  return new Map(ids.map((id) => {
    const n = size.get(id) ?? 0;
    const level = levelOf(n);
    return [id, { level, size: n, orbits: orbitsOf(id, level) }];
  }));
}

/** El dashboard principal: planetas (de mayor a menor) y después lo fijado a mano que no sea ya planeta. */
export function dashboardIds(ids: readonly string[], childrenOf: ChildrenOf, { pinned = [], ...opts }: DensityOptions & { pinned?: readonly string[] } = {}): string[] {
  const d = classifyDensity(ids, childrenOf, opts);
  const planets = ids.filter((id) => d.get(id)?.level === 'planet').sort((a, b) => d.get(b)!.size - d.get(a)!.size);
  return [...planets, ...pinned.filter((id) => !planets.includes(id))];
}

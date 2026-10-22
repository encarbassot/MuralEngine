/*
 * FILAS · el título es la fila 0 (fija): Enter / ↓ baja a la fila 1, ↑ vuelve. La cabecera no es una zona aparte:
 * lo que aportan los módulos son FILAS VIRTUALES (no se guardan en el texto). Por defecto van justo detrás del
 * título; si el usuario mueve una, su sitio va a la metadata de vista (`after: <id de línea>`).
 */
import type { VirtualRowDef } from './registry.js';

export type RowKey = { kind: 'title' } | { kind: 'line'; id: string } | { kind: 'virtual'; id: string };

/**
 * Orden de las filas de un documento: título, virtuales sin sitio, y las líneas con las virtuales colocadas
 * detrás de su ancla. Una virtual cuyo ancla ya no existe vuelve tras el título (nunca se pierde).
 */
export function orderRows(lineIds: readonly string[], virtuals: readonly VirtualRowDef[], afterOf: (virtualId: string) => string | undefined): RowKey[] {
  const known = new Set(lineIds);
  const anchored = new Map<string, string[]>();
  const head: string[] = [];
  for (const v of virtuals) {
    const after = afterOf(v.id);
    if (after && known.has(after)) anchored.set(after, [...(anchored.get(after) ?? []), v.id]);
    else head.push(v.id);
  }
  const out: RowKey[] = [{ kind: 'title' }, ...head.map((id) => ({ kind: 'virtual' as const, id }))];
  for (const id of lineIds) {
    out.push({ kind: 'line', id });
    for (const v of anchored.get(id) ?? []) out.push({ kind: 'virtual', id: v });
  }
  return out;
}

/** Fila a la que va el foco al pulsar ↓ / Enter (desde el título baja a la 1) o ↑. */
export function moveFocus(rows: readonly RowKey[], from: number, dir: 'up' | 'down'): number {
  return Math.max(0, Math.min(rows.length - 1, from + (dir === 'down' ? 1 : -1)));
}

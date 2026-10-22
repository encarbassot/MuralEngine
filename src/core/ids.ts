/*
 * Ids de línea estables (estilo block-ref de Obsidian): un sufijo ` ^a1b2` al final de la línea.
 * Son la base de la metadata por línea, de promover una línea a instancia y del arrastre.
 * Una línea sin sufijo recibe un id EFÍMERO al parsear (no se escribe al serializar): así un texto
 * escrito a mano hace ida y vuelta idéntico. `persistIds` los vuelve permanentes cuando hacen falta.
 */
const SUFFIX = /\s\^([a-z0-9]{4,12})$/;

export function splitLineId(line: string): { body: string; id: string | null } {
  const m = SUFFIX.exec(line);
  return m ? { body: line.slice(0, m.index), id: m[1]! } : { body: line, id: null };
}

export const withLineId = (body: string, id: string): string => `${body} ^${id}`;

/** Generador de ids. Inyectable para que tests y SSR sean deterministas. */
export type IdGen = () => string;

export const defaultIdGen: IdGen = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');

/** Generador determinista: `e1`, `e2`… prefijados (útil para ids efímeros reproducibles). */
export const counterIdGen = (prefix = 'e'): IdGen => {
  let n = 0;
  return () => `${prefix}${(++n).toString(36).padStart(3, '0')}`;
};

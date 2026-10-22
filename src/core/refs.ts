/*
 * Referencias `[[id|título]]`. Un solo sitio sabe leerlas y escribirlas: así la redacción no se salta ninguna.
 * Formas que existen en el texto:
 *   [[id|título]]       referencia (en su línea = átomo `ref`; dentro de un texto = referencia en línea)
 *   ![[id|título]]      celda: la instancia embebida como cuadrado (estilo «embed» de Obsidian)
 *   [] [[id|título]]    una casilla cuyo elemento es una instancia
 */
import type { Ref } from './types.js';

const REF_SRC = String.raw`\[\[([^|\]\n]+)(?:\|([^\]\n]*))?\]\]`;
const REF_ONLY = new RegExp(String.raw`^\s*${REF_SRC}\s*$`);

/** Título apto para la caché: sin `]`, `|` ni saltos (romperían el token). */
export const cleanTitle = (title: string): string => String(title).replace(/[\]|\n\r]/g, ' ').trim();

export const refToken = (id: string, title = ''): string => `[[${id}|${cleanTitle(title)}]]`;

/** La referencia si el contenido ENTERO es una (si no, null). */
export function parseRef(content: string): Ref | null {
  const m = REF_ONLY.exec(content);
  return m ? { id: m[1]!, title: m[2] ?? '' } : null;
}

/** Todas las referencias de un texto, en orden (con repetidas). */
export function refsIn(text: string): Ref[] {
  return [...text.matchAll(new RegExp(REF_SRC, 'g'))].map((m) => ({ id: m[1]!, title: m[2] ?? '' }));
}

/**
 * Reescribe cada referencia de un texto. `fn` devuelve el texto que la sustituye (un token nuevo, el título suelto
 * o '' para quitarla). Es la ÚNICA forma de tocar referencias en línea: la usan hidratar, deshidratar y redactar.
 */
export function mapRefs(text: string, fn: (ref: Ref) => string): string {
  return text.replace(new RegExp(REF_SRC, 'g'), (_m, id: string, title?: string) => fn({ id, title: title ?? '' }));
}

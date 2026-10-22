/*
 * HIDRATAR / DESHIDRATAR.
 *   · Deshidratado = texto plano con ids `[[id|título]]` (lo que viaja y se guarda). El título es CACHÉ.
 *   · Hidratado    = el Doc con cada referencia resuelta por el resolver PARA UN `viewer` concreto.
 *
 * Reglas de seguridad (ver docs/ARCHITECTURE.md › Modelo de amenazas):
 *   1. Toda referencia pasa por el resolver; nada se resuelve «porque está en el texto».
 *   2. Para quien NO es autor, el Doc hidratado ya no lleva el título cacheado de nada: una referencia permitida
 *      lleva el título VIVO; una no disponible pierde id y título (el átomo queda marcado `unavailable`).
 *      Así un render (también SSR) no puede pintar por descuido lo que estaba en la caché.
 *   3. Un hidratado de no-autor es `lossy`: no se puede deshidratar (no se guarda nunca encima del original).
 *   4. Hidratar NO es publicar: lo publicado sale de `publish()`, un paso de build con redacción.
 */
import type { Resolution, Resolver } from './access.js';
import { mapRefs, refToken, refsIn } from './refs.js';
import { serialize, walk } from './parse.js';
import { prunePrivate } from './prune.js';
import type { Registry } from './registry.js';
import type { Atom, Doc, DocNode, Viewer } from './types.js';

export interface HydratedRef {
  status: 'ok' | 'unavailable';
  /** Título vivo (null si no disponible). */
  title: string | null;
  types: readonly string[];
  /** Solo para el autor: por qué no está (enlace roto vs sin permiso). */
  reason?: 'missing' | 'denied' | 'error';
}

export interface HydratedDoc {
  doc: Doc;
  /** Por id de instancia. Para no-autores, las no disponibles NO están aquí (ni su id). */
  refs: Readonly<Record<string, HydratedRef>>;
  viewer: Viewer;
  lossy: boolean;
}

/** Todos los ids referenciados en un Doc (título, contenido de átomos, en línea y en bloque). */
export function refIdsOf(doc: Doc): string[] {
  const ids = refsIn(doc.title).map((r) => r.id);
  for (const n of walk(doc.nodes)) if (n.t === 'atom') ids.push(...refsIn(n.content).map((r) => r.id));
  return [...new Set(ids)];
}

export interface HydrateOptions {
  resolver: Resolver;
  viewer: Viewer;
  registry: Registry;
}

export async function hydrate(input: Doc, { resolver, viewer, registry }: HydrateOptions): Promise<HydratedDoc> {
  // Un no-autor nunca recibe lo que no se publica (secciones privadas, widgets con datos vivos): ni lo ve ni se
  // resuelven sus referencias.
  const doc = viewer.role === 'author' ? input : prunePrivate(input, registry);
  const resolved = await resolver.resolveMany(refIdsOf(doc), viewer);
  return applyResolutions(doc, resolved, viewer);
}

/** La parte síncrona de hydrate (útil si las resoluciones ya se tienen). No poda: eso lo hace `hydrate`. */
export function applyResolutions(doc: Doc, resolved: ReadonlyMap<string, Resolution>, viewer: Viewer): HydratedDoc {
  const author = viewer.role === 'author';
  const refs: Record<string, HydratedRef> = {};
  for (const [id, r] of resolved) {
    if (r.status === 'ok') refs[id] = { status: 'ok', title: firstLine(r.instance.text), types: r.instance.types };
    else if (author) refs[id] = { status: 'unavailable', title: null, types: [], ...(r.reason ? { reason: r.reason } : {}) };
  }
  if (author) return { doc, refs, viewer, lossy: false };

  // No-autor: reescribir TODO token. Permitido → título vivo; no disponible → fuera (sin id ni título).
  const live = (text: string) => mapRefs(text, ({ id }) => (refs[id]?.status === 'ok' ? refToken(id, refs[id]!.title ?? '') : ''));
  const rewrite = (nodes: readonly DocNode[]): DocNode[] =>
    nodes.map((n): DocNode => {
      if (n.t === 'container') return { ...n, children: rewrite(n.children) };
      if (n.ref && refs[n.ref.id]?.status !== 'ok') {
        const { ref: _gone, ...rest } = n;
        return { ...rest, content: '', data: { ...n.data, unavailable: true } } satisfies Atom;
      }
      const content = live(n.content);
      return n.ref ? { ...n, content, ref: { id: n.ref.id, title: refs[n.ref.id]!.title ?? '' } } : { ...n, content };
    });
  return { doc: { title: live(doc.title), nodes: rewrite(doc.nodes) }, refs, viewer, lossy: true };
}

/**
 * Deshidratar: Doc hidratado → texto plano, refrescando la caché de títulos con los vivos. Solo para el autor
 * (un hidratado de no-autor es parcial y guardarlo borraría referencias).
 */
export function dehydrate(h: HydratedDoc, registry: Registry): string {
  if (h.lossy) throw new Error('No se deshidrata un documento hidratado para otro lector (es parcial).');
  const fresh = (text: string) => mapRefs(text, ({ id, title }) => refToken(id, h.refs[id]?.status === 'ok' ? (h.refs[id]!.title ?? title) : title));
  const rewrite = (nodes: readonly DocNode[]): DocNode[] =>
    nodes.map((n): DocNode => (n.t === 'container' ? { ...n, children: rewrite(n.children) } : { ...n, content: fresh(n.content) }));
  return serialize({ title: fresh(h.doc.title), nodes: rewrite(h.doc.nodes) }, registry);
}

/** Título = línea 0 sin su sufijo de referencias (texto llano). */
export const firstLine = (text: string): string => mapRefs(text.split('\n', 1)[0] ?? '', ({ title }) => title).trim();

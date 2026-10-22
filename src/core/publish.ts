/*
 * PUBLICAR = un paso de BUILD con redacción (como generar un sitio estático), nunca un filtro en el cliente.
 * Lo publicado es un paquete cerrado de instancias YA redactadas para el público: lo que no está dentro no existe.
 *
 *   publish(rootId) ──► resolver(público) ──► recorrido BFS por referencias PERMITIDAS (hasta `depth`)
 *                   ──► redact(doc) de cada una ──► bundle { instances, report }
 *
 * Redacción (redact, síncrona y pura):
 *   · contenedores y átomos cuyo kind dice `publish: 'drop'` (secciones `{{private}}`, widgets con datos vivos) → fuera;
 *   · referencia en bloque a algo no publicable (`[[x|…]]`, `![[x|…]]`, `[] [[x|…]]`) → la línea entera fuera;
 *   · referencia en línea (en un texto o en el título) a algo no publicable → el token fuera (ni id ni título);
 *   · referencia a algo publicable que está en el bundle → token con el título VIVO (nunca el cacheado);
 *   · publicable pero fuera del bundle (más allá de `depth`) → solo el título vivo, sin id (no se enlaza a lo que no sale);
 *   · campos: solo los de la lista blanca (`fields`, normalmente la matriz vista × tipo); metadata: ninguna.
 */
import type { Resolver } from './access.js';
import { firstLine, refIdsOf } from './hydrate.js';
import { mapRefs, refToken } from './refs.js';
import { parse, serialize } from './parse.js';
import { prunePrivate } from './prune.js';
import type { Registry } from './registry.js';
import { PUBLIC_VIEWER, type Doc, type DocNode, type Instance, type Viewer } from './types.js';

export type RefDecision = { action: 'link'; title: string } | { action: 'text'; title: string } | { action: 'drop' };

export interface RedactReport {
  droppedRefs: number;
  droppedNodes: number;
}

export interface RedactOptions {
  /** Quitar también los ids de línea (`^abcd`). Por defecto se quedan (anclas y metadata pública). */
  stripLineIds?: boolean;
}

/** Redacta un Doc. `decide(id)` dice qué hacer con cada referencia; ante la duda, `drop`. */
export function redact(doc: Doc, registry: Registry, decide: (id: string) => RefDecision, opts: RedactOptions = {}): { doc: Doc; report: RedactReport } {
  const report: RedactReport = { droppedRefs: 0, droppedNodes: 0 };
  const safe = (id: string): RefDecision => {
    try {
      return decide(id) ?? { action: 'drop' };
    } catch {
      return { action: 'drop' };
    }
  };
  const inline = (text: string) =>
    mapRefs(text, ({ id }) => {
      const d = safe(id);
      if (d.action === 'drop') return (report.droppedRefs++, '');
      return d.action === 'link' ? refToken(id, d.title) : d.title;
    }).replace(/[ \t]{2,}/g, ' ');
  const walkNodes = (nodes: readonly DocNode[]): DocNode[] =>
    nodes.flatMap((n): DocNode[] => {
      const persisted = opts.stripLineIds ? false : n.persisted;
      if (registry.kind(n.kind).publish === 'drop') return (report.droppedNodes++, []);
      if (n.t === 'container') return [{ ...n, persisted, children: walkNodes(n.children) }];
      if (n.ref) {
        const d = safe(n.ref.id);
        if (d.action === 'drop') return (report.droppedRefs++, report.droppedNodes++, []);
        if (d.action === 'text') {
          // Sin id: una referencia en su línea (o una celda) pasa a texto; una casilla conserva su marcador.
          const { ref: _gone, ...rest } = n;
          const isRefLine = registry.kind(n.kind).is('ref');
          return [{ ...rest, persisted, kind: isRefLine ? 'text' : n.kind, content: d.title }];
        }
        return [{ ...n, persisted, content: refToken(n.ref.id, d.title), ref: { id: n.ref.id, title: d.title } }];
      }
      return [{ ...n, persisted, content: inline(n.content) }];
    });
  return { doc: { title: inline(doc.title).trim(), nodes: walkNodes(doc.nodes) }, report };
}

export interface PublishedInstance {
  id: string;
  types: string[];
  text: string;
  fields: Record<string, unknown>;
}

export interface PublishedBundle {
  rootId: string;
  instances: Record<string, PublishedInstance>;
  report: RedactReport & { instances: number };
}

export interface PublishOptions extends RedactOptions {
  resolver: Resolver;
  registry: Registry;
  /** Para quién se publica. Por defecto el público anónimo. */
  viewer?: Viewer;
  /** Profundidad del recorrido por referencias (0 = solo la raíz). */
  depth?: number;
  /** Lista blanca de campos por instancia (p. ej. `fieldsFor(view, inst.types)`). Por defecto, ninguno. */
  fields?: (inst: Instance) => readonly string[];
}

export async function publish(rootId: string, opts: PublishOptions): Promise<PublishedBundle> {
  const { resolver, registry, viewer = PUBLIC_VIEWER, depth = 1, fields = () => [] } = opts;
  const root = await resolver.resolve(rootId, viewer);
  if (root.status !== 'ok') throw new Error('La raíz no es publicable para este lector.');

  // 1. Recorrido: qué instancias entran (solo por referencias permitidas al lector).
  const included = new Map<string, Instance>([[rootId, root.instance]]);
  const titles = new Map<string, string>([[rootId, firstLine(root.instance.text)]]);
  const docs = new Map<string, Doc>();
  let frontier = [rootId];
  for (let level = 0; frontier.length; level++) {
    const next: string[] = [];
    for (const id of frontier) {
      const doc = prunePrivate(parse(included.get(id)!.text, registry), registry);
      docs.set(id, doc);
      const res = await resolver.resolveMany(refIdsOf(doc), viewer);
      for (const [rid, r] of res) {
        if (r.status !== 'ok') continue;
        titles.set(rid, firstLine(r.instance.text));
        if (level < depth && !included.has(rid)) {
          included.set(rid, r.instance);
          next.push(rid);
        }
      }
    }
    frontier = level < depth ? next : [];
  }
  // Las de la última capa se parsean para redactarlas, pero no abren más.
  for (const [id, inst] of included) if (!docs.has(id)) docs.set(id, prunePrivate(parse(inst.text, registry), registry));

  // 2. Redacción con el bundle ya cerrado (sobre los docs podados: lo de `drop` ya no está, el informe lo cuenta aparte).
  const decide = (id: string): RefDecision => {
    const title = titles.get(id);
    if (title === undefined) return { action: 'drop' };
    return included.has(id) ? { action: 'link', title } : { action: 'text', title };
  };
  const report = { droppedRefs: 0, droppedNodes: 0, instances: included.size };
  const instances: Record<string, PublishedInstance> = {};
  for (const [id, inst] of included) {
    const r = redact(docs.get(id)!, registry, decide, opts);
    report.droppedRefs += r.report.droppedRefs;
    report.droppedNodes += r.report.droppedNodes;
    const allow = new Set(fields(inst));
    const picked = Object.fromEntries(Object.entries(inst.fields ?? {}).filter(([k]) => allow.has(k)));
    instances[id] = { id, types: [...inst.types], text: serialize(r.doc, registry), fields: picked };
  }
  return { rootId, instances, report };
}

/**
 * Red de seguridad para CI y para el hosting: ¿aparece en el bundle algún id o texto prohibido?
 * Devuelve lo que encuentra (vacío = limpio). Mira texto, tipos y campos serializados.
 */
export function findLeaks(bundle: PublishedBundle, forbidden: readonly string[]): string[] {
  const blob = JSON.stringify(bundle.instances);
  return forbidden.filter((s) => s && blob.includes(s));
}

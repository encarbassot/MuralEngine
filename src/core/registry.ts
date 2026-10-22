/*
 * REGISTRO · kinds con herencia, vistas, tipos de lista, filas virtuales y adaptadores. El core no conoce a nadie:
 * todo entra por aquí (los builtins también, con `use(corePackage)`).
 *
 * HERENCIA POR COMPOSICIÓN (no clases de React). Un kind declara `extends` y el registro resuelve la cadena:
 *   node → line → listItem → check → (un paquete) shopping.product
 * Reglas de resolución (de la raíz al hijo; el hijo gana):
 *   · escalares (`family`, `cell`, `node`, `separator`, `publish`): el más cercano que lo DEFINE (también `null`).
 *   · `serialize`: el del hijo, que recibe el del padre como `inherited` (llamarlo = «super»).
 *   · `verbs`: se suman por `id`; el hijo sustituye el verbo del mismo id.
 *   · `render`: se suma por vista (`document`, `mural`…); el hijo sustituye la de su vista.
 *   · PROPIOS (no se heredan): `match`, `priority`, `abstract`, `create`. Un subtipo no secuestra la sintaxis de su
 *     padre ni duplica sus entradas de «crear» salvo que las declare.
 */
import type { Atom } from './types.js';
import type { SourceAdapter } from './access.js';
import type { ViewDef } from './views.js';

export interface ParseHit {
  content: string;
  data?: Record<string, unknown>;
}

export interface VerbDef {
  id: string;
  label: string;
  /** Dónde vale: la propia línea, el elemento dentro de una lista, el padre. */
  contexts?: readonly ('self' | 'item' | 'parent')[];
  /** Peso 0–1 (sube al menú principal por encima de un umbral que decide la app). */
  weight?: number;
}

export interface CreateDef {
  /** Cómo se crea: escribiendo, desde el menú «＋», soltando algo, desde una vista. */
  via: 'type' | 'menu' | 'drag' | 'widget';
  label?: string;
}

export type SerializeFn = (atom: Atom, inherited?: (atom: Atom) => string) => string;

export interface KindDef {
  name: string;
  extends?: string;
  /** `atom` (una línea) o `container` (`{{name args}}` … `{{end}}`). Se hereda. */
  node?: 'atom' | 'container';
  /** Propio. Un kind abstracto no se parsea ni se crea: solo aporta comportamiento a sus hijos. */
  abstract?: boolean;
  /** Propio. Reconoce el cuerpo de una línea (sin sangría ni id). */
  match?: (body: string) => ParseHit | null;
  /** Propio. Orden de prueba de `match` (mayor primero). */
  priority?: number;
  serialize?: SerializeFn;
  /** Familia de lista: átomos seguidos de la misma familia forman un tramo `list`. `null` = ninguna. */
  family?: string | null;
  /** Celda: átomos seguidos que son celda forman un tramo `cells` (Strip o Grid). */
  cell?: boolean;
  /** Contenedor con separador interno (`split` → `col`). */
  separator?: string | null;
  /** Qué pasa al PUBLICAR: `keep` o `drop` (secciones privadas, widgets con datos vivos). */
  publish?: 'keep' | 'drop';
  verbs?: readonly VerbDef[];
  /** Propio. */
  create?: readonly CreateDef[];
  /** Representación por vista. Opaco para el core: la capa React pone aquí componentes. */
  render?: Readonly<Record<string, unknown>>;
}

export interface ResolvedKind {
  name: string;
  /** De la raíz al propio: `['node', 'line', 'listItem', 'check']`. */
  chain: readonly string[];
  node: 'atom' | 'container';
  abstract: boolean;
  match?: (body: string) => ParseHit | null;
  priority: number;
  serialize: (atom: Atom) => string;
  family: string | null;
  cell: boolean;
  separator: string | null;
  publish: 'keep' | 'drop';
  verbs: readonly VerbDef[];
  create: readonly CreateDef[];
  render: Readonly<Record<string, unknown>>;
  /** ¿Es (o hereda de) `name`? */
  is(name: string): boolean;
}

export interface ListTypeDef {
  /** `list:todo`, `list:ideas`, `list:shopping`… */
  id: string;
  /** Kind de sus elementos al crear (`check` para todo). */
  itemKind: string;
  /** Estados de presentación que admite y el de serie. */
  presentations: readonly ('block' | 'floating')[];
  defaultPresentation: 'block' | 'floating';
  label?: string;
}

/** Una fila que aporta un módulo y no se guarda en el texto (cabecera = filas virtuales tras el título). */
export interface VirtualRowDef {
  id: string;
  label?: string;
  /** Para qué tipos de instancia sale (vacío = todos). */
  forTypes?: readonly string[];
}

/** El contrato de un paquete (inspirado en el manifest.json de Idea Maker, ARQUITECTURA §13). */
export interface MuralPackage {
  name: string;
  version?: string;
  kinds?: readonly KindDef[];
  views?: readonly ViewDef[];
  listTypes?: readonly ListTypeDef[];
  virtualRows?: readonly VirtualRowDef[];
  adapters?: readonly SourceAdapter[];
}

const SCALARS = ['node', 'family', 'cell', 'separator', 'publish'] as const;

export class Registry {
  private kinds = new Map<string, { def: KindDef; pkg: string }>();
  private cache = new Map<string, ResolvedKind>();
  private viewDefs = new Map<string, ViewDef>();
  private listTypeDefs = new Map<string, ListTypeDef>();
  private virtualDefs = new Map<string, VirtualRowDef>();
  private adapterList: SourceAdapter[] = [];
  private packages = new Set<string>();

  /** Instala un paquete. Las colisiones FALLAN (nada se pisa en silencio). */
  use(pkg: MuralPackage): this {
    if (this.packages.has(pkg.name)) throw new Error(`Paquete repetido: ${pkg.name}`);
    this.packages.add(pkg.name);
    for (const k of pkg.kinds ?? []) this.defineKind(k, pkg.name);
    for (const v of pkg.views ?? []) this.put(this.viewDefs, v.id, v, 'vista', pkg.name);
    for (const l of pkg.listTypes ?? []) this.put(this.listTypeDefs, l.id, l, 'tipo de lista', pkg.name);
    for (const r of pkg.virtualRows ?? []) this.put(this.virtualDefs, r.id, r, 'fila virtual', pkg.name);
    for (const a of pkg.adapters ?? []) {
      if (this.adapterList.some((x) => x.id === a.id)) throw new Error(`Adaptador repetido: ${a.id} (${pkg.name})`);
      this.adapterList.push(a);
    }
    return this;
  }

  defineKind(def: KindDef, pkg = 'app'): this {
    const prev = this.kinds.get(def.name);
    if (prev) throw new Error(`Kind repetido: ${def.name} (${pkg}; ya lo trae ${prev.pkg})`);
    this.kinds.set(def.name, { def, pkg });
    this.cache.clear();
    return this;
  }

  hasKind(name: string): boolean {
    return this.kinds.has(name);
  }

  kind(name: string): ResolvedKind {
    const hit = this.cache.get(name);
    if (hit) return hit;
    const resolved = this.resolve(name, []);
    this.cache.set(name, resolved);
    return resolved;
  }

  /** Kinds de línea concretos, en orden de prueba (prioridad, luego el más profundo). */
  lineKinds(): ResolvedKind[] {
    return [...this.kinds.keys()]
      .map((n) => this.kind(n))
      .filter((k) => k.node === 'atom' && !k.abstract && k.match)
      .sort((a, b) => b.priority - a.priority || b.chain.length - a.chain.length);
  }

  isContainer(name: string): boolean {
    return this.kinds.has(name) && this.kind(name).node === 'container' && !this.kind(name).abstract;
  }

  view(id: string): ViewDef | undefined {
    return this.viewDefs.get(id);
  }
  views(): ViewDef[] {
    return [...this.viewDefs.values()];
  }
  listType(id: string): ListTypeDef | undefined {
    return this.listTypeDefs.get(id);
  }
  listTypes(): ListTypeDef[] {
    return [...this.listTypeDefs.values()];
  }
  virtualRows(types: readonly string[] = []): VirtualRowDef[] {
    return [...this.virtualDefs.values()].filter((r) => !r.forTypes?.length || r.forTypes.some((t) => types.includes(t)));
  }
  adapters(): readonly SourceAdapter[] {
    return this.adapterList;
  }

  private put<T>(map: Map<string, T>, id: string, value: T, what: string, pkg: string): void {
    if (map.has(id)) throw new Error(`${what} repetido: ${id} (${pkg})`);
    map.set(id, value);
  }

  private resolve(name: string, seen: string[]): ResolvedKind {
    if (seen.includes(name)) throw new Error(`Herencia circular: ${[...seen, name].join(' → ')}`);
    const entry = this.kinds.get(name);
    if (!entry) throw new Error(`Kind desconocido: ${name}${seen.length ? ` (lo extiende ${seen[seen.length - 1]})` : ''}`);
    const { def } = entry;
    const parent = def.extends ? (this.cache.get(def.extends) ?? this.resolve(def.extends, [...seen, name])) : null;

    const scalar = <K extends (typeof SCALARS)[number]>(key: K, fallback: NonNullable<KindDef[K]> | null) =>
      (key in def ? def[key] : parent ? (parent as unknown as Record<string, unknown>)[key] : fallback) as never;

    const inherited = parent?.serialize;
    const own = def.serialize;
    const serialize = own ? (a: Atom) => own(a, inherited) : (inherited ?? ((a: Atom) => a.content));

    const verbs = new Map((parent?.verbs ?? []).map((v) => [v.id, v] as const));
    for (const v of def.verbs ?? []) verbs.set(v.id, v);

    const chain = [...(parent?.chain ?? []), name];
    const resolved: ResolvedKind = {
      name,
      chain,
      node: scalar('node', 'atom') ?? 'atom',
      abstract: !!def.abstract,
      ...(def.match ? { match: def.match } : {}),
      priority: def.priority ?? 0,
      serialize,
      family: scalar('family', null) ?? null,
      cell: !!scalar('cell', false),
      separator: scalar('separator', null) ?? null,
      publish: scalar('publish', 'keep') ?? 'keep',
      verbs: [...verbs.values()],
      create: def.create ?? [],
      render: { ...(parent?.render ?? {}), ...(def.render ?? {}) },
      is: (n: string) => chain.includes(n),
    };
    this.cache.set(name, resolved);
    return resolved;
  }
}

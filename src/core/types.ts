/*
 * Tipos del modelo. Todo lo de aquí es PURO: sin React, sin DOM, sin red.
 *
 *   Instancia (dato)  →  texto plano con ids  →  parse  →  Doc (átomos + contenedores)
 *                                                       →  tramos (deducidos)  →  layout  →  render
 */

/** Una instancia: lo que se guarda y viaja. El texto es la fuente de verdad del documento. */
export interface Instance {
  id: string;
  /** Tipos (el primero manda). */
  types: string[];
  /** Línea 0 = título; el resto, el documento. Las hijas son referencias `[[id|título]]` dentro. */
  text: string;
  /** Campos tipados (los de un paquete: `vehicle`, `product`…). La vista decide cuáles necesita. */
  fields?: Record<string, unknown>;
  /** Visibilidad de la instancia entera. Si falta: `private` (fail-closed). */
  visibility?: Visibility;
  /** Cuenta dueña (la que puede leerlo todo). */
  owner?: string;
}

export type Visibility = 'private' | 'account' | 'public';

/** Una referencia a otra instancia: `[[id|título]]`. El título es CACHÉ (puede estar viejo y ser sensible). */
export interface Ref {
  id: string;
  title: string;
}

/** Un nodo del documento: átomo (una línea) o contenedor (un bloque explícito, anidable). */
export type DocNode = Atom | Container;

export interface NodeBase {
  /** Id estable de línea (sufijo ` ^abcd`). Si no venía en el texto, es efímero (`persisted: false`). */
  id: string;
  persisted: boolean;
  /** Nombre del kind registrado (`text`, `check`, `cell`, `split`…). */
  kind: string;
}

export interface Atom extends NodeBase {
  t: 'atom';
  /** Lo que va después del marcador (para `text` es la línea entera). Puede llevar refs en línea. */
  content: string;
  /** Sangría literal (espacios / tabs) tal cual venía: se reescribe idéntica. */
  indent: string;
  /** Datos que el kind saca al parsear (`checked`, `n`, `sym`, `url`, `widget`…). */
  data: Record<string, unknown>;
  /** Si el contenido entero es una referencia (`[] [[id|t]]`, `[[id|t]]`, `![[id|t]]`). */
  ref?: Ref;
}

export interface Container extends NodeBase {
  t: 'container';
  /** Lo que sigue al nombre en la marca: `{{split 60/40}}` → `60/40`. */
  args: string;
  /** Sangría literal de la marca. */
  indent: string;
  /** false si el texto no traía `{{end}}` (no se inventa al serializar). */
  closed: boolean;
  /** Hijos. En un contenedor con separador (`split` → `{{col}}`) cada hijo es una columna `col`. */
  children: DocNode[];
}

/** Un documento parseado. La fila 0 (título) es fija y nunca tiene sufijo de id. */
export interface Doc {
  title: string;
  nodes: DocNode[];
}

/* ---------- Tramos (deducidos, nunca guardados) ---------- */

export type Span =
  | { kind: 'single'; id: string; node: Atom }
  | { kind: 'list'; id: string; family: string; items: Atom[] }
  | { kind: 'cells'; id: string; items: Atom[] }
  | { kind: 'container'; id: string; node: Container; children: Span[] };

/* ---------- Quién mira ---------- */

export type Role = 'author' | 'account' | 'public';

export interface Viewer {
  role: Role;
  /** Cuenta del que mira (autor o cuenta). El público anónimo no tiene. */
  accountId?: string;
  /** Capacidades extra concedidas (p. ej. `read:ext:github`). Deterministas: nada se infiere. */
  caps?: readonly string[];
}

export const PUBLIC_VIEWER: Viewer = Object.freeze({ role: 'public' as const });

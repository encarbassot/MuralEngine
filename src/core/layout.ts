/*
 * LAYOUT · matemáticas puras: tramos + ancho → disposición. Sin DOM: el ancho entra como número (lo mide la capa
 * React con ResizeObserver, o lo fija el SSR / un test).
 *
 * Cada contenedor resuelve su responsive con SU ancho, no con el de la pantalla: un `split 60/40` dentro de una
 * columna estrecha se apila aunque la pantalla sea ancha. Las celdas eligen columnas por la escala del tramo
 * (S · M · L; L = 3 columnas a ancho de móvil) y la regla mín/máx de lado de celda.
 */
import type { Span } from './types.js';

export type Scale = 'S' | 'M' | 'L';

export interface CellRule {
  /** Lado buscado. */
  target: number;
  /** Nunca por debajo (manda sobre `max`). */
  min: number;
  /** Nunca por encima (salvo que choque con `min`). */
  max: number;
}

/** Lado de celda por escala (px). Con 358 px de ancho útil (390 − 2×16): L → 3 columnas, M → 4, S → 5. */
export const SCALE_CELL: Readonly<Record<Scale, CellRule>> = {
  L: { target: 120, min: 96, max: 200 },
  M: { target: 84, min: 64, max: 130 },
  S: { target: 56, min: 44, max: 84 },
};

/** Columnas para un lado de celda cercano a `target`, entre `min` y `max` (si chocan, manda el mínimo). */
export function colsFor(width: number, gap: number, rule: CellRule): number {
  if (!(width > 0)) return 3;
  const byMin = Math.max(1, Math.floor((width + gap) / (rule.min + gap))); // las más columnas sin bajar del mínimo
  const byMax = Math.max(1, Math.ceil((width + gap) / (rule.max + gap))); // las menos columnas sin pasar del máximo
  const want = Math.max(1, Math.round((width + gap) / (rule.target + gap)));
  return Math.min(byMin, Math.max(byMax, want));
}

export const cellPxFor = (width: number, cols: number, gap: number): number => Math.floor((width - (cols - 1) * gap) / cols);

/** Metadata de un tramo (vive en la metadata de vista, nunca en el texto). */
export interface SpanMeta {
  scale?: Scale;
  /** 1 = tira forzada (scroll horizontal aunque haya más celdas que columnas). */
  rows?: number;
}

export type Laid =
  | { kind: 'single' | 'list'; span: Span; width: number }
  | { kind: 'strip' | 'grid'; span: Extract<Span, { kind: 'cells' }>; width: number; cols: number; cellPx: number; rows: number; scroll: boolean; scale: Scale }
  | { kind: 'container'; span: Extract<Span, { kind: 'container' }>; width: number; direction: 'row' | 'column'; children: Laid[]; ratios: number[] };

export interface LayoutOptions {
  width: number;
  gap?: number;
  /** Metadata por id de tramo. */
  meta?: (spanId: string) => SpanMeta | undefined;
  /** Por debajo de este ancho, una columna de un `split` obliga a apilar. */
  minColumnPx?: number;
  /** Relleno interior de una `card` (por lado). */
  cardPadding?: number;
}

/** `60/40` → [0.6, 0.4]; vacío o inválido → partes iguales. */
export function parseRatios(args: string, n: number): number[] {
  const parts = args.split('/').map((x) => Number(x.trim())).filter((x) => x > 0);
  const use = parts.length === n ? parts : Array.from({ length: n }, () => 1);
  const sum = use.reduce((a, b) => a + b, 0);
  return use.map((x) => x / sum);
}

export function layoutSpans(spans: readonly Span[], opts: LayoutOptions): Laid[] {
  const { width, gap = 12, meta = () => undefined, minColumnPx = 240, cardPadding = 16 } = opts;
  return spans.map((span): Laid => {
    if (span.kind === 'single' || span.kind === 'list') return { kind: span.kind, span, width };
    if (span.kind === 'cells') {
      const m = meta(span.id) ?? {};
      const scale: Scale = m.scale ?? 'L';
      const cols = colsFor(width, gap, SCALE_CELL[scale]);
      const n = span.items.length;
      const strip = m.rows === 1 || n <= cols;
      return { kind: strip ? 'strip' : 'grid', span, width, cols, cellPx: cellPxFor(width, cols, gap), rows: strip ? 1 : Math.ceil(n / cols), scroll: strip && n > cols, scale };
    }
    const node = span.node;
    if (node.kind === 'split') {
      const ratios = parseRatios(node.args, span.children.length);
      const usable = width - gap * (span.children.length - 1);
      const widths = ratios.map((r) => Math.floor(usable * r));
      const stacked = widths.some((w) => w < minColumnPx);
      const children = span.children.map((c, i) => layoutSpans([c], { ...opts, width: stacked ? width : widths[i]! })[0]!);
      return { kind: 'container', span, width, direction: stacked ? 'column' : 'row', children, ratios };
    }
    const inner = node.kind === 'card' ? width - 2 * cardPadding : width;
    return { kind: 'container', span, width, direction: 'column', children: layoutSpans(span.children, { ...opts, width: inner }), ratios: [] };
  });
}

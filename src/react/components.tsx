/*
 * Los componentes públicos. Finos a propósito: toda decisión (tramos, columnas, apilar un split) ya viene del core
 * (`laid`); aquí solo se pinta. Cada pieza lleva `data-mural="…"` para estilos y depuración.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { Atom, Laid } from '../core/index.js';
import { useMural } from './context.js';
import { InlineText, rendererFor } from './kinds.js';

export function MuralRow({ id, children }: { id: string; children: ReactNode }) {
  return <div data-mural="row" data-id={id}>{children}</div>;
}

/** Pinta un átomo con el renderer que le toca por herencia. Lo no disponible para quien mira no se pinta. */
export function MuralNode({ atom }: { atom: Atom }) {
  const { registry, preset } = useMural();
  if (atom.data.unavailable) return null;
  const C = rendererFor(registry.kind(atom.kind), preset.view);
  return <C atom={atom} />;
}

export function MuralTitle() {
  const { doc } = useMural();
  return (
    <h1 data-mural="title" style={{ margin: 0 }}>
      <InlineText text={doc.title} />
    </h1>
  );
}

export function MuralList({ laid }: { laid: Laid }) {
  const span = laid.span;
  if (span.kind !== 'list') return null;
  const Tag = span.family === 'number' ? 'ol' : 'ul';
  return (
    <Tag data-mural="list" data-family={span.family} data-id={span.id} style={{ margin: 0, paddingLeft: span.family === 'check' || span.family === 'instance' ? 0 : 20, listStyle: span.family === 'check' || span.family === 'instance' ? 'none' : undefined }}>
      {span.items.filter((a) => !a.data.unavailable).map((a) => (
        <li key={a.id} data-id={a.id}>
          <MuralNode atom={a} />
        </li>
      ))}
    </Tag>
  );
}

export function MuralCell({ atom, size }: { atom: Atom; size: number }) {
  return (
    <div data-mural="cell" data-id={atom.id} style={{ width: size, height: size, flex: 'none' }}>
      <MuralNode atom={atom} />
    </div>
  );
}

/** Tramo de celdas: Strip (una fila, scroll si no cabe) o Grid (salto de línea). */
export function MuralGrid({ laid }: { laid: Extract<Laid, { kind: 'strip' | 'grid' }> }) {
  const { preset } = useMural();
  const items = laid.span.items.filter((a) => !a.data.unavailable);
  const style: CSSProperties =
    laid.kind === 'strip'
      ? { display: 'flex', gap: preset.gap, overflowX: laid.scroll ? 'auto' : 'visible', scrollSnapType: laid.scroll ? 'x mandatory' : undefined }
      : { display: 'grid', gap: preset.gap, gridTemplateColumns: `repeat(${laid.cols}, ${laid.cellPx}px)` };
  return (
    <div data-mural={laid.kind} data-id={laid.span.id} data-cols={laid.cols} style={style}>
      {items.map((a) => <MuralCell key={a.id} atom={a} size={laid.cellPx} />)}
    </div>
  );
}

/** Contenedor: split (fila o apilado según SU ancho), stack, card, col. */
export function MuralSplit({ laid }: { laid: Extract<Laid, { kind: 'container' }> }) {
  const { preset } = useMural();
  const node = laid.span.node;
  const row = laid.direction === 'row';
  const style: CSSProperties = {
    display: 'flex',
    flexDirection: row ? 'row' : 'column',
    gap: preset.gap,
    ...(node.kind === 'card' ? { padding: 16, borderRadius: 16, border: '1px solid currentColor' } : {}),
  };
  return (
    <div data-mural={node.kind} data-id={node.id} data-direction={laid.direction} style={style}>
      {laid.children.map((c, i) => (
        <div key={c.span.id} style={row && laid.ratios[i] ? { flex: `${laid.ratios[i]} 1 0`, minWidth: 0 } : undefined}>
          <MuralSpan laid={c} />
        </div>
      ))}
    </div>
  );
}

export function MuralSpan({ laid }: { laid: Laid }) {
  switch (laid.kind) {
    case 'single':
      return laid.span.kind === 'single' && !laid.span.node.data.unavailable ? (
        <MuralRow id={laid.span.id}>
          <MuralNode atom={laid.span.node} />
        </MuralRow>
      ) : null;
    case 'list':
      return <MuralList laid={laid} />;
    case 'strip':
    case 'grid':
      return <MuralGrid laid={laid} />;
    case 'container':
      return <MuralSplit laid={laid} />;
  }
}

/** El cuerpo por defecto: título (fila 0) y los tramos. `title={false}` cuando la página ya lo dice (un sitio con su cabecera). */
export function MuralBody({ title = true }: { title?: boolean }) {
  const { laid, preset } = useMural();
  return (
    <div data-mural="doc" data-preset={preset.id} style={{ display: 'flex', flexDirection: 'column', gap: preset.gap }}>
      {title && <MuralTitle />}
      {laid.map((l) => <MuralSpan key={l.span.id} laid={l} />)}
    </div>
  );
}

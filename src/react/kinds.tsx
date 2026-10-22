/*
 * Kinds de ejemplo en React. La resolución sigue la cadena de herencia del core: para pintar un átomo se busca, del
 * kind más concreto al más general, (1) `render[vista]` declarado en el kind por un paquete, (2) uno de estos por
 * nombre. Así `shopping.product` (que extiende `check`) se pinta como casilla sin que nadie lo diga.
 */
import type { ComponentType } from 'react';
import type { Atom, ResolvedKind } from '../core/index.js';
import { useInstanceRef, useMural } from './context.js';

export interface AtomProps {
  atom: Atom;
}

/** Texto (y por herencia: heading, bullet, number… si nadie dice otra cosa). Las refs en línea se pintan con su título. */
export function MuralLine({ atom }: AtomProps) {
  const Tag = atom.kind === 'heading' ? (`h${Math.min(6, Number(atom.data.level ?? 1) + 1)}` as 'h2') : 'p';
  return (
    <Tag className="mural-line" data-kind={atom.kind} style={{ margin: 0, paddingLeft: atom.indent.length * 8 }}>
      <InlineText text={atom.content} />
    </Tag>
  );
}

export function MuralCheck({ atom }: AtomProps) {
  const ref = useInstanceRef(atom.ref?.id);
  return (
    <label className="mural-check" data-kind={atom.kind} style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
      <input type="checkbox" checked={!!atom.data.checked} readOnly />
      <span>{atom.ref ? (ref?.status === 'ok' ? ref.title : null) : <InlineText text={atom.content} />}</span>
    </label>
  );
}

/** Una instancia en su línea o como celda. Sin hidratar o no disponible: no se pinta (nunca el título cacheado). */
export function MuralRefCard({ atom }: AtomProps) {
  const ref = useInstanceRef(atom.ref?.id);
  if (!ref || ref.status !== 'ok') return null;
  return (
    <a className="mural-ref" data-kind={atom.kind} href={`#${atom.ref!.id}`} style={{ display: 'block', height: '100%' }}>
      {ref.title}
    </a>
  );
}

export function MuralImage({ atom }: AtomProps) {
  return <img className="mural-image" src={String(atom.data.url)} alt={String(atom.data.alt ?? '')} style={{ maxWidth: '100%' }} />;
}

export function MuralWidget({ atom }: AtomProps) {
  return <div className="mural-widget" data-widget={String(atom.data.widget)} />;
}

/** Texto con referencias en línea: solo el título hidratado; lo no disponible desaparece. */
export function InlineText({ text }: { text: string }) {
  const { refs } = useMural();
  const parts = text.split(/(\[\[[^\]\n]+\]\])/g);
  return (
    <>
      {parts.map((p, i) => {
        const m = /^\[\[([^|\]\n]+)(?:\|[^\]\n]*)?\]\]$/.exec(p);
        if (!m) return p;
        const r = refs[m[1]!];
        return r?.status === 'ok' ? <a key={i} href={`#${m[1]}`}>{r.title}</a> : null;
      })}
    </>
  );
}

export const DEFAULT_RENDERERS: Readonly<Record<string, ComponentType<AtomProps>>> = {
  line: MuralLine,
  check: MuralCheck,
  ref: MuralRefCard,
  image: MuralImage,
  widget: MuralWidget,
  blank: () => null,
};

/** El componente para un kind en una vista, por herencia. */
export function rendererFor(kind: ResolvedKind, view: string): ComponentType<AtomProps> {
  for (let i = kind.chain.length - 1; i >= 0; i--) {
    const name = kind.chain[i]!;
    const own = i === kind.chain.length - 1 ? kind.render[view] : undefined;
    if (own) return own as ComponentType<AtomProps>;
    if (DEFAULT_RENDERERS[name]) return DEFAULT_RENDERERS[name]!;
  }
  return MuralLine;
}

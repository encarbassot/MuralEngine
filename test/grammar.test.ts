import { describe, expect, it } from 'vitest';
import { counterIdGen, createRegistry, findNode, parse, persistIds, serialize, walk, type Atom } from '../src/core/index.js';

const reg = createRegistry();
const roundtrip = (t: string) => serialize(parse(t, reg), reg);

const SAMPLE = [
  '🚀 Lanzar la web',
  'Un párrafo con [[n1|una ref]] en medio.',
  '# Sección',
  '[] comprar dominio ^a1b2',
  '[x] diseñar logo',
  '[ ] casilla con espacio',
  '- viñeta',
  '* otra viñeta',
  '3) tercero',
  '[[n2|Cliente]]',
  '![[n3|Foto]]',
  '![alt](https://x.test/i.png)',
  '{{widget:inbox}}',
  '',
  '  sangrado con dos espacios',
  '\ttab',
  '{{split 60/40}} ^sp01',
  'izquierda',
  '{{col}}',
  '![[n4|A]]',
  '{{end}}',
  '{{card}}',
  '{{stack}}',
  'anidado',
  '{{end}}',
  '{{end}}',
  '{{desconocido}}',
  'texto que acaba en ^abcd',
].join('\n');

describe('ida y vuelta texto ↔ Doc', () => {
  it('es exacta en una muestra con todos los átomos y contenedores', () => {
    expect(roundtrip(SAMPLE)).toBe(SAMPLE);
  });

  it.each(['', 'Solo título', 'Título\n', 'T\n\n\n', '[] sin título arriba', 'T\n{{split}}\nsin cierre', 'T\n{{end}}', 'T\n{{col}}'])('exacta: %j', (t) => {
    expect(roundtrip(t)).toBe(t);
  });

  it('reconoce cada kind', () => {
    const doc = parse(SAMPLE, reg);
    const kinds = doc.nodes.map((n) => n.kind);
    expect(kinds.slice(0, 13)).toEqual(['text', 'heading', 'check', 'check', 'check', 'bullet', 'bullet', 'number', 'ref', 'cell', 'image', 'widget', 'blank']);
    const cell = doc.nodes[9] as Atom;
    expect(cell.ref).toEqual({ id: 'n3', title: 'Foto' });
    expect((doc.nodes[3] as Atom).data.checked).toBe(true);
  });

  it('el título es la fila 0 y nunca se trocea', () => {
    const doc = parse('Título [[x|y]] ^abcd\nlinea', reg);
    expect(doc.title).toBe('Título [[x|y]] ^abcd');
  });

  it('ids de línea: persistidos se conservan; efímeros no se escriben', () => {
    const doc = parse('T\n[] uno ^a1b2\n[] dos', reg, { idGen: counterIdGen() });
    const [a, b] = doc.nodes as Atom[];
    expect(a!.id).toBe('a1b2');
    expect(a!.persisted).toBe(true);
    expect(b!.persisted).toBe(false);
    expect(findNode(doc, 'a1b2')?.kind).toBe('check');
    const fixed = serialize(persistIds(doc), reg);
    expect(fixed).toBe('T\n[] uno ^a1b2\n[] dos ^e001');
    expect(roundtrip(fixed)).toBe(fixed);
  });

  it('split: columnas separadas por {{col}}', () => {
    const doc = parse('T\n{{split 60/40}}\na\nb\n{{col}}\nc\n{{end}}', reg);
    const split = doc.nodes[0]!;
    expect(split.t).toBe('container');
    if (split.t !== 'container') return;
    expect(split.args).toBe('60/40');
    expect(split.children.map((c) => c.kind)).toEqual(['col', 'col']);
    expect([...walk(doc.nodes)].filter((n) => n.t === 'atom').length).toBe(3);
  });

  it('cambiar un átomo y serializar solo toca su línea', () => {
    const doc = parse('T\n[] uno\n- dos', reg);
    const check = doc.nodes[0] as Atom;
    check.data.checked = true;
    expect(serialize(doc, reg)).toBe('T\n[x] uno\n- dos');
  });
});

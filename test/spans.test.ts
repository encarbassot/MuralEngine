import { describe, expect, it } from 'vitest';
import { colsFor, createRegistry, inferSpans, layoutSpans, parse, SCALE_CELL, spansToNodes } from '../src/core/index.js';

const reg = createRegistry();
const spansOf = (t: string) => inferSpans(parse(t, reg).nodes, reg);

describe('tramos por contigüidad', () => {
  it('átomos seguidos de la misma familia = una lista; otra familia = otra lista', () => {
    const s = spansOf('T\n[] a\n[x] b\n- c\n- d\n[[r|R]]\n[[q|Q]]');
    expect(s.map((x) => (x.kind === 'list' ? `${x.kind}:${x.family}:${x.items.length}` : x.kind))).toEqual(['list:check:2', 'list:bullet:2', 'list:instance:2']);
  });

  it('un componente entre dos rejillas = DOS rejillas', () => {
    const s = spansOf('T\n![[a|A]]\n![[b|B]]\nun párrafo\n![[c|C]]');
    expect(s.map((x) => x.kind)).toEqual(['cells', 'single', 'cells']);
    expect(s[0]!.kind === 'cells' && s[0]!.items.length).toBe(2);
  });

  it('una línea vacía corta la lista', () => {
    expect(spansOf('T\n- a\n\n- b').map((x) => x.kind)).toEqual(['list', 'single', 'list']);
  });

  it('un contenedor es frontera: no se une con lo de fuera', () => {
    const s = spansOf('T\n![[a|A]]\n{{card}}\n![[b|B]]\n{{end}}\n![[c|C]]');
    expect(s.map((x) => x.kind)).toEqual(['cells', 'container', 'cells']);
  });

  it('no pierde nada: tramos → nodos devuelve los mismos', () => {
    const doc = parse('T\n[] a\n![[a|A]]\n![[b|B]]\ntexto', reg);
    expect(spansToNodes(inferSpans(doc.nodes, reg))).toEqual(doc.nodes);
  });
});

describe('layout con el ancho propio', () => {
  it('escala L = 3 columnas en móvil (358 px útiles); M = 4', () => {
    expect(colsFor(358, 12, SCALE_CELL.L)).toBe(3);
    expect(colsFor(358, 12, SCALE_CELL.M)).toBe(4);
  });

  it('celdas que caben en una fila = Strip; más = Grid; rows=1 fuerza tira con scroll', () => {
    const three = layoutSpans(spansOf('T\n![[a|A]]\n![[b|B]]\n![[c|C]]'), { width: 358 });
    expect(three[0]!.kind).toBe('strip');
    const five = spansOf('T\n![[a|A]]\n![[b|B]]\n![[c|C]]\n![[d|D]]\n![[e|E]]');
    const grid = layoutSpans(five, { width: 358 })[0]!;
    expect(grid.kind === 'grid' && grid.rows).toBe(2);
    const strip = layoutSpans(five, { width: 358, meta: () => ({ rows: 1 }) })[0]!;
    expect(strip.kind === 'strip' && strip.scroll).toBe(true);
  });

  it('un split resuelve con SU ancho: estrecho se apila, ancho va en fila', () => {
    const s = spansOf('T\n{{split 60/40}}\na\n{{col}}\nb\n{{end}}');
    const narrow = layoutSpans(s, { width: 358 })[0]!;
    const wide = layoutSpans(s, { width: 1000 })[0]!;
    expect(narrow.kind === 'container' && narrow.direction).toBe('column');
    expect(wide.kind === 'container' && wide.direction).toBe('row');
    expect(wide.kind === 'container' && wide.children.map((c) => c.width)).toEqual([592, 395]);
  });

  it('las celdas dentro de una columna usan el ancho de la columna, no el de la pantalla', () => {
    const s = spansOf('T\n{{split 50/50}}\n![[a|A]]\n![[b|B]]\n![[c|C]]\n![[d|D]]\n{{col}}\nx\n{{end}}');
    const laid = layoutSpans(s, { width: 1000 })[0]!;
    if (laid.kind !== 'container') throw new Error();
    const col = laid.children[0]!;
    if (col.kind !== 'container') throw new Error();
    const cells = col.children[0]!;
    expect(cells.kind === 'strip' || cells.kind === 'grid').toBe(true);
    expect(cells.width).toBe(494);
  });
});

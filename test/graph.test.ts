import { describe, expect, it } from 'vitest';
import { arrange, classifyDensity, createRegistry, dashboardIds, fieldsFor, graphOf, memoryMetaStore, metaKey, nextScale, orderRows, project, promoteIndented, traverse, type Instance } from '../src/core/index.js';

const inst = (id: string, kids: string[] = []): Instance => ({ id, types: ['note'], text: [id, ...kids.map((k) => `[[${k}|${k}]]`)].join('\n') });

describe('densidad: planetas → lunas → satélites → hojas', () => {
  // big tiene 2 lunas (m1, m2) con 3 satélites cada una (s*), y cada satélite una hoja. Multi-padre: s1 también cuelga de m2.
  const world: Instance[] = [
    inst('big', ['m1', 'm2']),
    inst('m1', ['s1', 's2', 's3']),
    inst('m2', ['s4', 's5', 's6', 's1']),
    ...['s1', 's2', 's3', 's4', 's5', 's6'].map((s) => inst(s, [s + 'l'])),
    ...['s1', 's2', 's3', 's4', 's5', 's6'].map((s) => inst(s + 'l')),
    inst('loop', ['loop']),
  ];
  const { ids, childrenOf } = graphOf(world);
  const d = classifyDensity(ids, childrenOf, { planet: 12, moon: 5 });

  it('clasifica por descendientes distintos (multi-padre y ciclos no cuentan dos veces)', () => {
    expect(d.get('big')).toMatchObject({ level: 'planet', size: 14 });
    expect(d.get('m1')).toMatchObject({ level: 'moon', size: 6, orbits: ['big'] });
    expect(d.get('m2')!.size).toBe(8);
    expect(d.get('s1')).toMatchObject({ level: 'satellite' });
    expect(d.get('s1')!.orbits.sort()).toEqual(['m1', 'm2']);
    expect(d.get('s1l')!.level).toBe('leaf');
    expect(d.get('loop')!.level).toBe('leaf');
  });

  it('dashboard = planetas + fijados a mano', () => {
    expect(dashboardIds(ids, childrenOf, { planet: 12, moon: 5, pinned: ['s3', 'big'] })).toEqual(['big', 's3']);
  });
});

describe('vistas: matriz vista × tipo, recorrido y metadata', () => {
  const vehicle: Instance = { id: 'car', types: ['vehicle'], text: 'Coche', fields: { vehicle: { plate: '1234' }, price: 3 } };
  const docView = { id: 'document', base: 'document' as const, needs: { '*': [] } };
  const vehView = { id: 'vehicle', base: 'mural' as const, needs: { vehicle: ['vehicle'], '*': ['price'] } };

  it('la vista documento no recibe los datos de vehículo; la vista vehículo sí', () => {
    expect(project(vehicle, docView).fields).toEqual({});
    expect(project(vehicle, vehView).fields).toEqual({ vehicle: { plate: '1234' }, price: 3 });
    expect(fieldsFor(vehView, ['note'])).toEqual(['price']);
  });

  it('recorridos', () => {
    const { childrenOf } = graphOf([inst('r', ['a', 'b']), inst('a', ['c']), inst('b'), inst('c')]);
    expect(traverse({ id: 'v', base: 'mural', traverse: { strategy: 'dfs' } }, { root: 'r', childrenOf })).toEqual(['r', 'a', 'c', 'b']);
    expect(traverse({ id: 'v', base: 'mural', traverse: { strategy: 'bfs' } }, { root: 'r', childrenOf })).toEqual(['r', 'a', 'b', 'c']);
    expect(traverse({ id: 'v', base: 'mural', traverse: { strategy: 'children' } }, { root: 'r', childrenOf })).toEqual(['a', 'b']);
  });

  it('cambiar de vista no destruye nada: el mural lee su metadata, el documento el orden del texto', () => {
    const store = memoryMetaStore();
    const mural = { id: 'mural', base: 'mural' as const };
    store.set(metaKey('mural', 'p', 'b'), { index: 0 });
    store.set(metaKey('mural', 'p', 'c'), { isAbsolute: true, x: 10, y: 20 });
    expect(arrange(mural, 'p', ['a', 'b', 'c'], store)).toEqual({ flow: ['b', 'a'], absolute: [{ key: 'c', x: 10, y: 20 }] });
    expect(arrange(docView, 'p', ['a', 'b', 'c'], store).flow).toEqual(['a', 'b', 'c']);
  });
});

describe('filas, input y recursión', () => {
  it('filas virtuales: tras el título por defecto; movidas, tras su ancla; ancla perdida → vuelve arriba', () => {
    const rows = orderRows(['l1', 'l2'], [{ id: 'timer' }, { id: 'price' }, { id: 'lost' }], (v) => ({ price: 'l1', lost: 'gone' })[v]);
    expect(rows.map((r) => (r.kind === 'title' ? 'title' : r.id))).toEqual(['title', 'timer', 'lost', 'l1', 'price', 'l2']);
  });

  it('el input sube de escala y nunca baja solo', () => {
    let s = nextScale('line', 'hola');
    expect(s).toBe('line');
    s = nextScale(s, 'hola\nmundo');
    expect(s).toBe('area');
    s = nextScale(s, 'h');
    expect(s).toBe('area');
    expect(nextScale('line', 'a\nb\nc', { pasted: true })).toBe('document');
  });

  it('sangrar bajo una línea = escribirla como instancia hija sin salir del padre', () => {
    const reg = createRegistry();
    const parent = ['Padre', '- Viaje a Roma ^ln01', '  [] billetes', '  [] hotel', '    detalle', '- otra'].join('\n');
    const { parentText, childText } = promoteIndented(parent, 'ln01', 'roma', reg);
    expect(parentText).toBe(['Padre', '- [[roma|Viaje a Roma]] ^ln01', '- otra'].join('\n'));
    expect(childText).toBe(['Viaje a Roma', '[] billetes', '[] hotel', '  detalle'].join('\n'));
  });
});

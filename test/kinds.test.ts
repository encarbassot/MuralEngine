import { describe, expect, it } from 'vitest';
import { createRegistry, parse, Registry, serialize, type Atom } from '../src/core/index.js';

describe('registro de kinds con herencia', () => {
  it('3 niveles: node → line → listItem → check → shopping.product', () => {
    const reg = createRegistry().use({
      name: 'shopping',
      kinds: [
        {
          name: 'shopping.product',
          extends: 'check',
          verbs: [{ id: 'provider', label: 'Proveedor' }, { id: 'toggle', label: 'Al carro' }],
          serialize: (a, inherited) => inherited!(a).replace(/^\[\] /, '[] 🛒 ').replace(/🛒 🛒 /, '🛒 '),
          render: { document: 'ProductRow' },
        },
      ],
    });
    const k = reg.kind('shopping.product');
    expect(k.chain).toEqual(['node', 'line', 'listItem', 'check', 'shopping.product']);
    expect(k.is('listItem')).toBe(true);
    // escalares heredados
    expect(k.family).toBe('check');
    // verbos: se suman y el hijo sustituye por id
    expect(k.verbs.map((v) => `${v.id}:${v.label}`)).toEqual(['promote:A instancia', 'toggle:Al carro', 'provider:Proveedor']);
    // serialize con «super»
    const atom: Atom = { t: 'atom', id: 'x', persisted: false, kind: 'shopping.product', indent: '', content: 'leche', data: { checked: false } };
    expect(k.serialize(atom)).toBe('[] 🛒 leche');
    // match es PROPIO: el subtipo no secuestra `[] ` al parsear
    expect(k.match).toBeUndefined();
    expect(parse('T\n[] leche', reg).nodes[0]!.kind).toBe('check');
    // create es propio
    expect(k.create).toEqual([]);
  });

  it('un kind concreto de un paquete con su propia sintaxis entra en el parser', () => {
    const reg = createRegistry().use({
      name: 'callouts',
      kinds: [{ name: 'callout', extends: 'line', priority: 50, match: (b) => (b.startsWith('> ') ? { content: b.slice(2) } : null), serialize: (a) => '> ' + a.content }],
    });
    const t = 'T\n> ojo\nnormal';
    const doc = parse(t, reg);
    expect(doc.nodes.map((n) => n.kind)).toEqual(['callout', 'text']);
    expect(serialize(doc, reg)).toBe(t);
  });

  it('null sobrescribe un escalar heredado (cell extiende ref pero no es lista)', () => {
    const reg = createRegistry();
    expect(reg.kind('ref').family).toBe('instance');
    expect(reg.kind('cell').family).toBeNull();
    expect(reg.kind('cell').cell).toBe(true);
    expect(reg.kind('cell').verbs.map((v) => v.id)).toContain('open');
  });

  it('colisiones y ciclos fallan', () => {
    expect(() => createRegistry().use({ name: 'x', kinds: [{ name: 'check' }] })).toThrow(/repetido/);
    const r = new Registry();
    r.defineKind({ name: 'a', extends: 'b' }).defineKind({ name: 'b', extends: 'a' });
    expect(() => r.kind('a')).toThrow(/circular/);
    expect(() => new Registry().defineKind({ name: 'z', extends: 'nope' }).kind('z')).toThrow(/desconocido/);
  });
});

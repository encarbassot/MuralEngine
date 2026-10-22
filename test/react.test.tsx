import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRegistry, createResolver, hydrate, memoryAdapter, parse, PUBLIC_VIEWER, type Instance } from '../src/core/index.js';
import { MuralDoc, MuralEngine, MuralLanding, MuralCheck } from '../src/react/index.js';

const OWNER = 'acct';
const world: Instance[] = [
  { id: 'pub', types: ['project'], owner: OWNER, visibility: 'public', text: 'Proyecto público' },
  { id: 'sec', types: ['note'], owner: OWNER, text: 'Salario secreto' },
];
const resolver = createResolver({ adapters: [memoryAdapter(world)] });
const TEXT = ['Landing', 'Hola [[sec|Salario secreto]] y [[pub|caché vieja]]', '[] [[sec|Salario secreto]]', '![[pub|caché vieja]]', '![[sec|Salario secreto]]', '{{private}}', 'interno', '{{end}}', '[] leche'].join('\n');

describe('capa React', () => {
  it('SSR para el público: ni el título cacheado de lo privado ni la sección privada', async () => {
    const reg = createRegistry();
    const h = await hydrate(parse(TEXT, reg), { resolver, viewer: PUBLIC_VIEWER, registry: reg });
    const html = renderToStaticMarkup(<MuralLanding doc={h} registry={reg} />);
    expect(html).toContain('Proyecto público');
    expect(html).not.toContain('Salario');
    expect(html).not.toContain('sec');
    expect(html).not.toContain('interno');
    expect(html).not.toContain('caché vieja');
  });

  it('un Doc sin hidratar no pinta títulos cacheados de referencias', () => {
    const html = renderToStaticMarkup(<MuralDoc text={TEXT} />);
    expect(html).not.toContain('Salario');
    expect(html).not.toContain('caché vieja');
    expect(html).toContain('leche');
  });

  it('composición: <MuralDoc><MuralEngine/></MuralDoc> pone el preset document', () => {
    const html = renderToStaticMarkup(
      <MuralDoc>
        <MuralEngine text={'T\n![[a|A]]\n![[b|B]]\npárrafo\n![[c|C]]'} />
      </MuralDoc>,
    );
    expect(html).toContain('data-preset="document"');
    expect(html.match(/data-mural="strip"/g)?.length).toBe(2); // un párrafo entre celdas = dos tramos
  });

  it('un kind de paquete se pinta por herencia (shopping.product → MuralCheck)', () => {
    const reg = createRegistry().use({
      name: 'shop',
      kinds: [{ name: 'shopping.product', extends: 'check', priority: 60, match: (b) => (b.startsWith('[] 🛒 ') ? { content: b.slice(5), data: { checked: false } } : null), serialize: (a) => '[] 🛒 ' + a.content }],
    });
    const html = renderToStaticMarkup(<MuralDoc text={'T\n[] 🛒 pan'} registry={reg} />);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('data-kind="shopping.product"');
    expect(MuralCheck).toBeTypeOf('function');
  });

  it('un split se apila en móvil y va en fila con ancho', () => {
    const t = 'T\n{{split 60/40}}\na\n{{col}}\nb\n{{end}}';
    expect(renderToStaticMarkup(<MuralDoc text={t} width={390} />)).toContain('data-direction="column"');
    expect(renderToStaticMarkup(<MuralDoc text={t} width={1200} />)).toContain('data-direction="row"');
  });
});

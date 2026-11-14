import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRegistry, openState, parse, serialize, siteTextDefault, weekLines } from '../src/core/index.js';
import { MuralLanding, prettyPhone, sitePackage } from '../src/react/index.js';

const HOURS = { 0: [['09:00', '19:00']], 1: [['09:00', '19:00']], 2: [['09:00', '19:00']], 3: [['09:00', '19:00']], 4: [['09:00', '19:00']], 5: [['08:00', '14:00']] } as const;
const SITE = {
  name: 'Mercè Estil', phone: '938730187', whatsapp: '34652890583', instagram: '@merce_estil',
  address: 'Carrer de Dante, 9, 08242 Manresa', maps: 'https://maps.app.goo.gl/x', geo: { lat: 41.7355633, lng: 1.8271762 }, hours: HOURS,
};

describe('widgets de sitio', () => {
  it('son kinds del motor que SÍ se publican (el widget base no)', () => {
    const reg = createRegistry().use(sitePackage);
    const doc = parse(siteTextDefault('Web'), reg);
    expect(doc.nodes.map((n) => n.kind)).toEqual(['widget.site-hero', 'widget.site-contact', 'widget.site-social', 'widget.site-hours', 'widget.site-map']);
    expect(reg.kind('widget.site-map').publish).toBe('keep');
    expect(reg.kind('widget').publish).toBe('drop');
    expect(parse('T\n{{widget:inbox}}', reg).nodes[0]!.kind).toBe('widget');
  });

  it('ida y vuelta exacta', () => {
    const reg = createRegistry().use(sitePackage);
    const t = siteTextDefault('Web pública');
    expect(serialize(parse(t, reg), reg)).toBe(t);
  });

  it('pintan los datos del sitio; sin datos, nada', () => {
    const reg = createRegistry().use(sitePackage);
    const html = renderToStaticMarkup(<MuralLanding text={siteTextDefault()} registry={reg} data={SITE} />);
    expect(html).toContain('tel:938730187');
    expect(html).toContain('https://wa.me/34652890583');
    expect(html).toContain('https://www.instagram.com/merce_estil');
    expect(html).toContain('google.com/maps/dir/?api=1&amp;destination=41.7355633,1.8271762');
    expect(html).toContain('tile.openstreetmap.org/17/');
    expect(html).toContain('Carrer de Dante');
    const empty = renderToStaticMarkup(<MuralLanding text={siteTextDefault()} registry={reg} />);
    expect(empty).not.toContain('data-site=');
  });

  it('horario y teléfonos', () => {
    expect(openState(HOURS, [], new Date(2026, 9, 27, 10, 0))).toEqual({ open: true, text: 'Abierto ahora · hasta las 19:00' });
    expect(openState(HOURS, [], new Date(2026, 9, 31, 15, 0))!.text).toBe('Cerrado · abre el lunes a las 9:00');
    expect(openState(HOURS, [{ date: '2026-12-08', name: 'Inmaculada' }], new Date(2026, 11, 8, 10))!.text).toBe('Cerrado hoy (Inmaculada) · abre mañana a las 9:00');
    expect(weekLines(HOURS)[6]).toEqual({ day: 6, name: 'domingo', text: 'Cerrado' });
    expect(prettyPhone('34652890583')).toBe('652 89 05 83');
    expect(prettyPhone('938730187')).toBe('938 73 01 87');
  });
});

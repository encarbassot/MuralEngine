import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRegistry, openState, parse, serialize, siteTextDefault, siteThemeVars, weekLines } from '../src/core/index.js';
import { MuralLanding, daySlots, firstFree, prettyPhone, sitePackage } from '../src/react/index.js';

const HOURS = { 0: [['09:00', '19:00']], 1: [['09:00', '19:00']], 2: [['09:00', '19:00']], 3: [['09:00', '19:00']], 4: [['09:00', '19:00']], 5: [['08:00', '14:00']] } as const;
const SITE = {
  name: 'Mercè Estil', phone: '938730187', whatsapp: '34652890583', instagram: '@merce_estil',
  address: 'Carrer de Dante, 9, 08242 Manresa', maps: 'https://maps.app.goo.gl/x', geo: { lat: 41.7355633, lng: 1.8271762 }, hours: HOURS,
};

describe('widgets de sitio', () => {
  it('son kinds del motor que SÍ se publican (el widget base no)', () => {
    const reg = createRegistry().use(sitePackage);
    const doc = parse(siteTextDefault('Web'), reg);
    // La ficha estándar: portada y aviso arriba, principal · aside en un split, el formulario al final.
    expect(doc.nodes.map((n) => n.kind)).toEqual(['widget.site-hero', 'widget.site-notice', 'split', 'widget.site-form']);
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
    expect(openState(HOURS, [], new Date(2026, 9, 27, 10, 0))).toEqual({ open: true, text: 'Abierto ahora · hasta las 19:00', closesIn: 540 });
    expect(openState(HOURS, [], new Date(2026, 9, 27, 18, 20))!.text).toBe('Abierto · cierra en 40 min');
    expect(openState(HOURS, [], new Date(2026, 9, 31, 15, 0))!.text).toBe('Cerrado · abre el lunes a las 9:00');
    expect(openState(HOURS, [{ date: '2026-12-08', name: 'Inmaculada' }], new Date(2026, 11, 8, 10))!.text).toBe('Cerrado hoy (Inmaculada) · abre mañana a las 9:00');
    expect(weekLines(HOURS)[6]).toEqual({ day: 6, name: 'domingo', text: 'Cerrado' });
    expect(prettyPhone('34652890583')).toBe('652 89 05 83');
    expect(prettyPhone('938730187')).toBe('938 73 01 87');
  });

  it('ficha estándar: el tier bajo deja fuera galería, reseñas y reservar; pro lo tiene todo', () => {
    const basic = siteTextDefault('X', { plan: 'basic' });
    expect(basic).not.toContain('site-gallery');
    expect(basic).not.toContain('site-booking');
    expect(basic).toContain('site-services');
    const pro = siteTextDefault('X', { plan: 'pro' });
    for (const w of ['site-gallery', 'site-reviews', 'site-booking', 'site-map']) expect(pro).toContain(w);
    expect(pro.indexOf('{{col}}')).toBeLessThan(pro.indexOf('site-map'));
  });

  it('servicios (con y sin precio), aviso caducado, mapa con el botón dentro y la línea de hoy', () => {
    const reg = createRegistry().use(sitePackage);
    const data = {
      ...SITE,
      notice: { text: 'Cerrado por vacaciones', until: '2000-01-01' },
      services: [{ id: 'a', name: 'Corte', minutes: 30, price: 18 }, { id: 'b', name: 'Color', minutes: 90, price: null }],
    };
    const html = renderToStaticMarkup(<MuralLanding text={siteTextDefault('X', { plan: 'pro' })} registry={reg} data={data} />);
    expect(html).not.toContain('Cerrado por vacaciones');
    expect(html).toContain('Corte');
    expect(html).toMatch(/18\s?€/);
    expect(html).toContain('1 h 30 min');
    expect(html).toContain('msite-map-go');
    expect(html).toContain('msite-today');
  });

  it('huecos de reserva: pasos, duración y lo ya pasado', () => {
    const monday = new Date(2026, 10, 30);
    const slots = daySlots(HOURS, [], monday, 60, 30, new Date(2026, 10, 29, 12));
    expect(slots[0]).toBe('9:00');
    expect(slots.at(-1)).toBe('18:00');
    expect(daySlots(HOURS, [], monday, 60, 30, new Date(2026, 10, 30, 17, 0))).toEqual(['18:00']);
  });

  it('tema: preset y lo cambiado encima', () => {
    const v = siteThemeVars({ preset: 'lino', colors: { accent: '#8a2be2' }, fonts: { title: 'Fraunces' } });
    expect(v['--site-bg']).toBe('#f6f1ea');
    expect(v['--site-accent']).toBe('#8a2be2');
    expect(v['--site-font-title']).toContain('Fraunces');
    expect(v['--site-font-body']).toContain('DM Sans');
  });

  it('primera hora libre: hoy si queda sitio, si no el siguiente día que abre', () => {
    const sat = new Date(2026, 10, 28, 13, 50);          // sábado, cierra a las 14:00
    const f = firstFree(HOURS, [], 30, 15, sat)!;
    expect(f.day.getDay()).toBe(1);                       // domingo cerrado → lunes
    expect(f.time).toBe('9:00');
    expect(firstFree(HOURS, [], 30, 15, new Date(2026, 10, 30, 8, 0))!.time).toBe('9:00');
  });

  it('temas con forma: Recto es recto, con borde y etiquetas mono; los pro solo en pro', async () => {
    const { siteThemeVars, siteThemesFor } = await import('../src/core/index.js');
    const v = siteThemeVars({ preset: 'recto' });
    expect(v['--site-radius']).toBe('0px');
    expect(v['--site-pill']).toBe('0px');
    expect(v['--site-card-border']).toContain('1px solid');
    expect(v['--site-title-transform']).toBe('uppercase');
    expect(v['--site-font-label']).toContain('DM Mono');
    expect(siteThemesFor('basic').map((t) => t.id)).not.toContain('recto');
    expect(siteThemesFor('pro').map((t) => t.id)).toContain('papel');
  });
});


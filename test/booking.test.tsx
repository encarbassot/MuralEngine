// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { siteTextDefault } from '../src/core/index.js';
import { MuralLanding, sitePackage } from '../src/react/index.js';
import { createRegistry } from '../src/core/index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ALL = [['00:00', '23:59']] as const;
const DATA = {
  name: 'Negocio', whatsapp: '34600000000',
  hours: { 0: ALL, 1: ALL, 2: ALL, 3: ALL, 4: ALL, 5: ALL, 6: ALL },
  services: [{ id: 's1', name: 'Corto', minutes: 30, price: 10 }, { id: 's2', name: 'Largo', minutes: 90, price: 40 }],
  staff: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Berta' }, { id: 'p3', name: 'Carla', role: 'En prácticas', services: ['s1'] }],
};

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; });

function mount() {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<MuralLanding text={siteTextDefault('X', { plan: 'pro' })} registry={createRegistry().use(sitePackage)} data={DATA} />));
  return host.querySelector('[data-site="booking"], .msite-booking')!.closest('section') ?? host;
}
const steps = (el: Element) => [...el.querySelectorAll('.msite-step')].map((s) => s.querySelector('.msite-step-t')!.textContent + (s.classList.contains('is-open') ? ':open' : ''));
const click = (el: Element | null | undefined) => { expect(el).toBeTruthy(); act(() => (el as HTMLElement).click()); };
const byText = (el: Element, sel: string, text: string) => [...el.querySelectorAll(sel)].find((b) => b.textContent?.includes(text));

describe('reservar cita', () => {
  it('servicio primero; profesional solo quien lo hace; día y hora en un paso', () => {
    const el = mount();
    expect(steps(el)).toEqual(['Servicio:open', 'Profesional', 'Día y hora']);
    click(byText(el, '.msite-pick', 'Largo'));
    expect(steps(el)).toEqual(['Servicio', 'Profesional:open', 'Día y hora']);
    // Carla no hace «Largo».
    expect(byText(el, '.msite-pick', 'Carla')).toBeUndefined();
    click(byText(el, '.msite-pick', 'Ana'));
    expect(steps(el)).toEqual(['Servicio', 'Profesional', 'Día y hora:open']);
    // Cambiar de día deja el paso abierto.
    const days = el.querySelectorAll<HTMLButtonElement>('.msite-day:not([disabled])');
    click(days[1]);
    expect(steps(el)).toContain('Día y hora:open');
    click(el.querySelector('.msite-time'));
    expect(el.querySelector('.msite-sum')).toBeTruthy();
  });

  it('«Cambiar» vuelve a abrir cualquier paso aunque todo esté elegido', () => {
    const el = mount();
    click(el.querySelector('.msite-first'));
    expect(el.querySelector('.msite-sum')).toBeTruthy();
    for (const name of ['Servicio', 'Profesional', 'Día y hora']) {
      const row = byText(el, '.msite-step', name)!;
      click(row.querySelector('.msite-step-x'));
      expect(steps(el)).toContain(`${name}:open`);
      expect(row.querySelector('.msite-step-body')).toBeTruthy();
      click(byText(el, '.msite-step-x', 'Listo'));
    }
    // Elegir un servicio que la profesional elegida no hace la quita.
    click(byText(el, '.msite-step', 'Profesional')!.querySelector('.msite-step-x'));
    click(byText(el, '.msite-pick', 'Carla'));
    click(byText(el, '.msite-step', 'Servicio')!.querySelector('.msite-step-x'));
    click(byText(el, '.msite-pick', 'Largo'));
    expect(steps(el)).toContain('Profesional:open');
  });

  it('un día sin horas sale «Agotado»', () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const now = new Date();
    // Hoy abre solo hasta ahora mismo: no queda ninguna hora.
    const hh = `${String(now.getHours()).padStart(2, '0')}:00`;
    const hours = { 0: ALL, 1: ALL, 2: ALL, 3: ALL, 4: ALL, 5: ALL, 6: ALL, [now.getDay() === 0 ? 6 : now.getDay() - 1]: [['00:00', hh === '00:00' ? '00:30' : hh]] };
    act(() => root!.render(<MuralLanding text={siteTextDefault('X', { plan: 'pro' })} registry={createRegistry().use(sitePackage)} data={{ ...DATA, staff: [], services: [DATA.services[0]], hours }} />));
    const first = host.querySelector('.msite-day')!;
    expect(first.textContent).toContain('Agotado');
    expect((first as HTMLButtonElement).disabled).toBe(true);
  });
});

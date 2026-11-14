/*
 * HORARIO · el horario de apertura de cualquier sitio (negocio, local, oficina), puro. Lo usan los widgets de sitio
 * (`site-hours`, `site-hero`) y cualquier app que quiera decir «abierto ahora».
 *
 *   hours  = { [0..6]: [['09:00','19:00'], …] }   0 = lunes; un día sin entrada = cerrado
 *   closed = [{ date: 'YYYY-MM-DD', name }]       días cerrados concretos (festivos, vacaciones)
 */

export type TimeSpan = readonly [string, string];
export type WeekHours = Readonly<Partial<Record<number | string, readonly TimeSpan[]>>>;
export interface ClosedDay { date: string; name?: string }

export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const;

const pad = (n: number) => String(n).padStart(2, '0');
export const toMinutes = (hm: string) => { const [h, m] = String(hm).split(':').map(Number); return (h ?? 0) * 60 + (m || 0); };
/** «09:00» → «9:00». */
export const shortTime = (hm: string) => String(hm).replace(/^0(\d)/, '$1');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** 0 = lunes. */
export const weekday = (d: Date) => (d.getDay() + 6) % 7;

/** Las franjas en que abre ese día (nada si es un día cerrado). */
export function spansOn(hours: WeekHours | undefined, closed: readonly ClosedDay[] | undefined, d: Date): readonly TimeSpan[] {
  if (!hours) return [];
  if (closed?.some((c) => c.date === dayKey(d))) return [];
  return hours[weekday(d)] ?? [];
}

export interface OpenState {
  open: boolean;
  /** «Abierto ahora · hasta las 19:00» · «Cerrado · abre mañana a las 9:00». */
  text: string;
}

export function openState(hours: WeekHours | undefined, closed?: readonly ClosedDay[], now = new Date()): OpenState | null {
  if (!hours) return null;
  const m = now.getHours() * 60 + now.getMinutes();
  const span = spansOn(hours, closed, now).find(([a, z]) => toMinutes(a) <= m && m < toMinutes(z));
  if (span) return { open: true, text: `Abierto ahora · hasta las ${shortTime(span[1])}` };
  const why = closed?.find((c) => c.date === dayKey(now));
  for (let i = 0; i < 14; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const next = spansOn(hours, closed, d).filter(([a]) => i > 0 || toMinutes(a) > m);
    if (next.length) {
      const when = i === 0 ? 'hoy' : i === 1 ? 'mañana' : `el ${DAY_NAMES[weekday(d)]}`;
      return { open: false, text: `Cerrado${why?.name ? ` hoy (${why.name})` : ''} · abre ${when} a las ${shortTime(next[0]![0])}` };
    }
  }
  return { open: false, text: 'Cerrado' };
}

/** La semana para pintar: cada día con su texto («9:00 – 19:00», «Cerrado»), de lunes a domingo. */
export function weekLines(hours: WeekHours | undefined): { day: number; name: string; text: string }[] {
  return DAY_NAMES.map((name, day) => {
    const spans = hours?.[day] ?? [];
    return { day, name, text: spans.length ? spans.map(([a, z]) => `${shortTime(a)} – ${shortTime(z)}`).join(' · ') : 'Cerrado' };
  });
}

/** Los widgets de sitio (pintados por `mural-engine/react`, `sitePackage`) en su orden de serie. */
export const SITE_WIDGET_NAMES = ['site-hero', 'site-contact', 'site-social', 'site-hours', 'site-map'] as const;
/** El documento de serie de un sitio (línea 0 = título): la ficha (cabecera, contacto, redes, horario, mapa). */
export const siteTextDefault = (title = 'Web') => [title, ...SITE_WIDGET_NAMES.map((w) => `{{widget:${w}}}`)].join('\n');

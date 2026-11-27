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
  /** «Abierto ahora · hasta las 19:00» · «Abierto · cierra en 40 min» (última hora) · «Cerrado · abre mañana a las 9:00». */
  text: string;
  /** Minutos hasta que cierra la franja de ahora (solo abierto). */
  closesIn?: number;
}

export function openState(hours: WeekHours | undefined, closed?: readonly ClosedDay[], now = new Date()): OpenState | null {
  if (!hours) return null;
  const m = now.getHours() * 60 + now.getMinutes();
  const span = spansOn(hours, closed, now).find(([a, z]) => toMinutes(a) <= m && m < toMinutes(z));
  if (span) {
    const left = toMinutes(span[1]) - m;
    // La última hora se dice en minutos: «cierra en 40 min» pesa más que «hasta las 19:00» cuando ya casi es la hora.
    return left <= 60
      ? { open: true, text: `Abierto · cierra en ${left} min`, closesIn: left }
      : { open: true, text: `Abierto ahora · hasta las ${shortTime(span[1])}`, closesIn: left };
  }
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

/** Los widgets de sitio (pintados por `mural-engine/react`, `sitePackage`). */
export const SITE_WIDGET_NAMES = [
  'site-hero', 'site-contact', 'site-social', 'site-hours', 'site-map',
  'site-notice', 'site-services', 'site-gallery', 'site-about', 'site-reviews', 'site-booking', 'site-form',
] as const;
export type SiteWidgetId = (typeof SITE_WIDGET_NAMES)[number];

/**
 * La ficha estándar del negocio (2026-11-27, `muralink-platform/docs/uxui/ficha-negocio.md` › The standard ficha):
 * portada, aviso, y un `split` principal · aside que el motor apila en una columna cuando no cabe (móvil) y pone en dos
 * en ordenador. Mismas tarjetas y mismo orden en los dos. El formulario corto cierra la página.
 */
export const SITE_STANDARD: readonly { widget: SiteWidgetId; area: 'top' | 'main' | 'aside' | 'bottom' }[] = [
  { widget: 'site-hero', area: 'top' },
  { widget: 'site-notice', area: 'top' },
  { widget: 'site-services', area: 'main' },
  { widget: 'site-booking', area: 'main' },
  { widget: 'site-gallery', area: 'main' },
  { widget: 'site-about', area: 'main' },
  { widget: 'site-reviews', area: 'main' },
  { widget: 'site-map', area: 'aside' },
  { widget: 'site-contact', area: 'aside' },
  { widget: 'site-social', area: 'aside' },
  { widget: 'site-form', area: 'bottom' },
];
/** Lo que ofrece el tier más bajo (la ficha gratis); el resto, desde el siguiente (hoy: `plan: 'pro'`). */
export const SITE_BASIC_WIDGETS: readonly SiteWidgetId[] = ['site-hero', 'site-notice', 'site-services', 'site-about', 'site-map', 'site-contact', 'site-social', 'site-form'];

/** El documento de serie de un sitio (línea 0 = título): la ficha estándar. `plan` deja fuera lo que no incluye. */
export function siteTextDefault(title = 'Web', opts: { plan?: string } = {}): string {
  const allowed = (w: SiteWidgetId) => opts.plan === 'pro' || opts.plan === undefined || SITE_BASIC_WIDGETS.includes(w);
  const of = (area: string) => SITE_STANDARD.filter((x) => x.area === area && allowed(x.widget)).map((x) => `{{widget:${x.widget}}}`);
  return [title, ...of('top'), '{{split 64/36}}', ...of('main'), '{{col}}', ...of('aside'), '{{end}}', ...of('bottom')].join('\n');
}

/* ── temas de la ficha: colores y fuentes (título, cuerpo, botones) ───────────────────────────────────────────────
 * Un tema cambia tokens, nunca el contenido ni el orden. El negocio elige un preset y puede tocar colores y las tres
 * fuentes. Las fuentes son nombres de familia: quien monta la página carga sus archivos (autoalojados). */
export interface SiteThemeColors { bg: string; card: string; ink: string; ink2: string; line: string; accent: string; onAccent: string }
export interface SiteThemeFonts { title: string; body: string; button: string }
export interface SiteTheme { preset?: string; colors?: Partial<SiteThemeColors>; fonts?: Partial<SiteThemeFonts> }

export const SITE_FONTS: Readonly<Record<string, string>> = {
  'Fraunces': "'Fraunces Variable', 'Fraunces', Georgia, serif",
  'Playfair Display': "'Playfair Display Variable', 'Playfair Display', Georgia, serif",
  'Inter': "'Inter Variable', 'Inter', system-ui, sans-serif",
  'DM Sans': "'DM Sans Variable', 'DM Sans', system-ui, sans-serif",
  'Nunito': "'Nunito Variable', 'Nunito', system-ui, sans-serif",
  'Sistema': "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
};

export const SITE_THEMES: readonly { id: string; label: string; colors: SiteThemeColors; fonts: SiteThemeFonts }[] = [
  { id: 'noche', label: 'Noche', colors: { bg: '#14110f', card: '#211c19', ink: '#f6f1ea', ink2: '#b3a89c', line: '#352e29', accent: '#f1e9df', onAccent: '#1d1915' }, fonts: { title: 'Fraunces', body: 'Inter', button: 'Inter' } },
  { id: 'lino', label: 'Lino', colors: { bg: '#f6f1ea', card: '#fffdf9', ink: '#1d1915', ink2: '#6a6058', line: '#e8e0d6', accent: '#1d1915', onAccent: '#ffffff' }, fonts: { title: 'Playfair Display', body: 'DM Sans', button: 'DM Sans' } },
  { id: 'suave', label: 'Suave', colors: { bg: '#f7f2f4', card: '#ffffff', ink: '#2a2226', ink2: '#7a6a72', line: '#ecdfe5', accent: '#8b4a68', onAccent: '#ffffff' }, fonts: { title: 'Nunito', body: 'Nunito', button: 'Nunito' } },
];

/** Los tokens CSS (`--site-*`) de un tema: el preset y encima lo que el negocio cambió. Para el `style` del contenedor. */
export function siteThemeVars(theme?: SiteTheme | null): Record<string, string> {
  const base = SITE_THEMES.find((t) => t.id === theme?.preset) ?? SITE_THEMES[0]!;
  const c = { ...base.colors, ...(theme?.colors ?? {}) };
  const f = { ...base.fonts, ...(theme?.fonts ?? {}) };
  const font = (name: string) => SITE_FONTS[name] ?? `'${name}', system-ui, sans-serif`;
  return {
    '--site-bg': c.bg, '--site-card': c.card, '--site-ink': c.ink, '--site-ink-2': c.ink2, '--site-line': c.line,
    '--site-accent': c.accent, '--site-on-accent': c.onAccent,
    '--site-font-title': font(f.title), '--site-font-body': font(f.body), '--site-font-button': font(f.button),
  };
}

/*
 * WIDGETS DE SITIO · las piezas de la página pública de un sitio (un negocio, un local, una persona): cabecera con
 * fotos, contacto, redes, horario y mapa. Son kinds nativos del motor (`{{widget:site-…}}`), así que cualquier
 * documento o landing los usa con su preset; leen los campos de la instancia que se pinta (`data` del motor).
 *
 *   {{widget:site-hero}}      fotos + nombre + subtítulo + abierto/cerrado
 *   {{widget:site-contact}}   llamar · WhatsApp · email
 *   {{widget:site-social}}    Instagram · TikTok · Facebook · web
 *   {{widget:site-hours}}     la semana, hoy resaltado, los próximos días cerrados
 *   {{widget:site-map}}       vista previa del mapa + «Cómo llegar» + dirección con «abrir en Google Maps»
 *
 * A diferencia del `widget` base (datos vivos: no se publica), estos SÍ se publican: solo pintan lo que el sitio ya
 * enseña al público. Quien monta decide qué campos pasa en `data` (nunca más de lo público).
 *
 *   const registry = createRegistry().use(sitePackage);
 *   <MuralLanding text={text} registry={registry} data={site} />
 */
import { useInsertionEffect, type ReactNode } from 'react';
import type { KindDef, MuralPackage } from '../core/index.js';
import { dayKey, openState, weekday, weekLines, type ClosedDay, type SITE_WIDGET_NAMES, type WeekHours } from '../core/index.js';
import { useMuralData } from './context.js';
import type { AtomProps } from './kinds.js';

/** Los campos que leen los widgets de sitio. Todos opcionales: un widget sin sus datos no se pinta. */
export interface SiteData {
  name?: string;
  /** Subtítulo de la cabecera («Peluquería en Manresa»). */
  tagline?: string;
  /** Fotos de la cabecera (URLs). La primera es la grande. */
  photos?: readonly string[];
  phone?: string;
  /** Número con prefijo de país, solo dígitos o con espacios: «34652890583». */
  whatsapp?: string;
  email?: string;
  /** Usuario sin @ o con él. */
  instagram?: string;
  tiktok?: string;
  facebook?: string;
  web?: string;
  address?: string;
  /** Enlace a la ficha de Google Maps (lo que abre el icono del pie del mapa). */
  maps?: string;
  geo?: { lat: number; lng: number };
  hours?: WeekHours;
  closed?: readonly ClosedDay[];
}

/* ── iconos (trazo 2, 24×24, currentColor) ─────────────────────────────────── */

const Svg = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const SiteIcons = {
  phone: () => <Svg><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></Svg>,
  whatsapp: () => <Svg><path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.4z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.3-1.9-1-1 .8a4 4 0 0 1-2.3-2.3l.8-1-1-1.9z" /></Svg>,
  mail: () => <Svg><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></Svg>,
  instagram: () => <Svg><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".6" fill="currentColor" /></Svg>,
  tiktok: () => <Svg><path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" /><path d="M14 3c.5 2.5 2.5 4.5 5 5" /></Svg>,
  facebook: () => <Svg><path d="M15 3h-2a4 4 0 0 0-4 4v3H7v4h2v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h2z" /></Svg>,
  web: () => <Svg><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Svg>,
  clock: () => <Svg><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>,
  pin: () => <Svg><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></Svg>,
  directions: () => <Svg><path d="M12 2 2 12l10 10 10-10z" /><path d="M9 13v-2h5" /><path d="m12 8 3 3-3 3" /></Svg>,
  external: () => <Svg size={18}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></Svg>,
  chevron: () => <Svg size={18}><path d="m9 6 6 6-6 6" /></Svg>,
};

/* ── enlaces ──────────────────────────────────────────────────────────────── */

const digits = (s: string) => String(s).replace(/[^\d+]/g, '');
/** «938730187» → «938 73 01 87» · «34652890583» → «652 89 05 83» (España); otro país, tal cual con su +. */
export function prettyPhone(s: string): string {
  let d = digits(s).replace(/^\+/, '');
  if (d.length === 11 && d.startsWith('34')) d = d.slice(2);
  return d.length === 9 ? `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7)}` : s;
}
const handle = (s: string) => String(s).trim().replace(/^@/, '').replace(/^https?:\/\/[^/]+\//, '').replace(/\/$/, '');
export const siteLinks = {
  tel: (p: string) => 'tel:' + digits(p),
  whatsapp: (n: string) => 'https://wa.me/' + digits(n).replace(/^\+/, ''),
  mail: (e: string) => 'mailto:' + e.trim(),
  instagram: (u: string) => 'https://www.instagram.com/' + handle(u),
  tiktok: (u: string) => 'https://www.tiktok.com/@' + handle(u),
  facebook: (u: string) => (/^https?:/.test(u) ? u : 'https://www.facebook.com/' + handle(u)),
  /** La ficha (o una búsqueda por la dirección). */
  maps: (d: SiteData) => d.maps || (d.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([d.name, d.address].filter(Boolean).join(', '))}` : d.geo ? `https://www.google.com/maps/search/?api=1&query=${d.geo.lat},${d.geo.lng}` : null),
  /** La ruta hasta allí. */
  directions: (d: SiteData) => (d.geo ? `https://www.google.com/maps/dir/?api=1&destination=${d.geo.lat},${d.geo.lng}` : d.address ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}` : null),
};

/* ── estilos (se ponen una vez en <head>; se tematizan con --site-*) ─────────── */

export const SITE_CSS = `
.msite{--_card:var(--site-card,#fffdf9);--_ink:var(--site-ink,#1d1915);--_ink2:var(--site-ink-2,#5f574f);--_line:var(--site-line,#e8e0d6);--_accent:var(--site-accent,#1d1915);--_on:var(--site-on-accent,#fff);--_ok:var(--site-ok,#2e7d4f);--_off:var(--site-off,#b5482f);--_r:var(--site-radius,18px);color:var(--_ink)}
.msite-card{background:var(--_card);border-radius:var(--_r);overflow:hidden}
.msite-h{margin:0;padding:14px 16px 4px;font-size:13px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--_ink2);display:flex;align-items:center;gap:8px}
.msite-hero-photos{display:flex;gap:6px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;border-radius:var(--_r)}
.msite-hero-photos::-webkit-scrollbar{display:none}
.msite-hero-photos img{flex:none;height:240px;object-fit:cover;scroll-snap-align:start;border-radius:calc(var(--_r) - 4px);background:var(--_line)}
.msite-hero-photos img:first-child{width:78%}
.msite-hero-photos img:not(:first-child){width:46%}
.msite-hero-photos.is-one img:first-child{width:100%}
.msite-hero-body{padding:16px 2px 4px}
.msite-hero-name{margin:0;font-size:32px;line-height:1.05;letter-spacing:-.02em}
.msite-hero-tag{margin:6px 0 0;color:var(--_ink2)}
.msite-chip{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:700;background:color-mix(in srgb,var(--_off) 14%,transparent);color:var(--_off)}
.msite-chip.is-open{background:color-mix(in srgb,var(--_ok) 14%,transparent);color:var(--_ok)}
.msite-chip::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.msite-links{display:flex;flex-direction:column;padding:6px}
.msite-link{display:flex;align-items:center;gap:14px;min-height:56px;padding:0 12px;border-radius:calc(var(--_r) - 6px);color:inherit;text-decoration:none;font-weight:700}
.msite-link:active{background:var(--_line)}
.msite-link+.msite-link{border-top:1px solid var(--_line)}
.msite-link-ico{flex:none;width:38px;height:38px;display:grid;place-items:center;border-radius:12px;background:var(--_line)}
.msite-link-txt{flex:1;min-width:0;display:flex;flex-direction:column}
.msite-link-txt small{font-weight:500;color:var(--_ink2);font-size:14px}
.msite-link-go{color:var(--_ink2);display:flex}
.msite-hours{list-style:none;margin:0;padding:4px 16px 14px}
.msite-hours li{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--_line);font-variant-numeric:tabular-nums}
.msite-hours li:last-child{border-bottom:0}
.msite-hours li span:first-child{text-transform:capitalize}
.msite-hours li.is-today{font-weight:800}
.msite-hours li.is-closed span:last-child{color:var(--_ink2)}
.msite-hours-now{padding:2px 16px 4px}
.msite-hours-now .msite-chip{margin-top:0}
.msite-closed{margin:0;padding:0 16px 14px;color:var(--_ink2);font-size:14px}
.msite-map-view{position:relative;display:block;height:190px;overflow:hidden;background:var(--_line)}
.msite-map-view img{position:absolute;width:256px;height:256px;max-width:none;user-select:none}
.msite-map-pin{position:absolute;left:50%;top:50%;transform:translate(-50%,-100%);color:var(--_off);filter:drop-shadow(0 2px 2px rgba(0,0,0,.35))}
.msite-map-pin svg{width:38px;height:38px;fill:currentColor;stroke:#fff;stroke-width:1.5}
.msite-map-credit{position:absolute;right:6px;bottom:4px;font-size:10px;background:rgba(255,255,255,.8);color:#333;padding:1px 4px;border-radius:4px}
.msite-btn{display:flex;align-items:center;justify-content:center;gap:10px;min-height:52px;margin:12px 12px 0;border-radius:14px;background:var(--_accent);color:var(--_on);font-weight:800;text-decoration:none}
.msite-btn:active{transform:scale(.98)}
.msite-map-foot{display:flex;align-items:center;gap:12px;padding:12px 12px 12px 16px}
.msite-map-foot p{flex:1;margin:0;color:var(--_ink2);font-size:15px;line-height:1.35}
.msite-icon-btn{flex:none;width:44px;height:44px;display:grid;place-items:center;border-radius:12px;border:1.5px solid var(--_line);color:inherit}
`;
let styled = false;
function useSiteStyles() {
  useInsertionEffect(() => {
    if (styled || typeof document === 'undefined') return;
    styled = true;
    const el = document.createElement('style');
    el.dataset.mural = 'site';
    el.textContent = SITE_CSS;
    document.head.appendChild(el);
  }, []);
}

const Section = ({ name, title, icon, children }: { name: string; title?: string; icon?: ReactNode; children: ReactNode }) => {
  useSiteStyles();
  return (
    <section className="msite msite-card" data-site={name}>
      {title && <h2 className="msite-h">{icon}{title}</h2>}
      {children}
    </section>
  );
};

function LinkRow({ href, icon, label, sub }: { href: string; icon: ReactNode; label: string; sub?: string }) {
  const out = /^https?:/.test(href);
  return (
    <a className="msite-link" href={href} {...(out ? { target: '_blank', rel: 'noreferrer' } : {})}>
      <span className="msite-link-ico">{icon}</span>
      <span className="msite-link-txt">{label}{sub && <small>{sub}</small>}</span>
      <span className="msite-link-go"><SiteIcons.chevron /></span>
    </a>
  );
}

/* ── los widgets ──────────────────────────────────────────────────────────── */

export function SiteHero(_: AtomProps) {
  useSiteStyles();
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const photos = (d.photos ?? []).filter(Boolean);
  const state = openState(d.hours, d.closed);
  if (!d.name && !photos.length) return null;
  return (
    <header className="msite" data-site="hero">
      {photos.length > 0 && (
        <div className={'msite-hero-photos' + (photos.length === 1 ? ' is-one' : '')}>
          {photos.map((src, i) => <img key={src} src={src} alt={i === 0 && d.name ? d.name : ''} loading={i ? 'lazy' : 'eager'} decoding="async" />)}
        </div>
      )}
      <div className="msite-hero-body">
        {d.name && <h1 className="msite-hero-name">{d.name}</h1>}
        {d.tagline && <p className="msite-hero-tag">{d.tagline}</p>}
        {state && <span className={'msite-chip' + (state.open ? ' is-open' : '')}>{state.text}</span>}
      </div>
    </header>
  );
}

export function SiteContact(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  if (!d.phone && !d.whatsapp && !d.email) return null;
  return (
    <Section name="contact" title="Contacto">
      <div className="msite-links">
        {d.phone && <LinkRow href={siteLinks.tel(d.phone)} icon={<SiteIcons.phone />} label="Llamar" sub={prettyPhone(d.phone)} />}
        {d.whatsapp && <LinkRow href={siteLinks.whatsapp(d.whatsapp)} icon={<SiteIcons.whatsapp />} label="WhatsApp" sub={prettyPhone(d.whatsapp)} />}
        {d.email && <LinkRow href={siteLinks.mail(d.email)} icon={<SiteIcons.mail />} label="Email" sub={d.email} />}
      </div>
    </Section>
  );
}

export function SiteSocial(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const rows = [
    d.instagram && <LinkRow key="ig" href={siteLinks.instagram(d.instagram)} icon={<SiteIcons.instagram />} label="Instagram" sub={'@' + handle(d.instagram)} />,
    d.tiktok && <LinkRow key="tt" href={siteLinks.tiktok(d.tiktok)} icon={<SiteIcons.tiktok />} label="TikTok" sub={'@' + handle(d.tiktok)} />,
    d.facebook && <LinkRow key="fb" href={siteLinks.facebook(d.facebook)} icon={<SiteIcons.facebook />} label="Facebook" />,
    d.web && <LinkRow key="web" href={d.web} icon={<SiteIcons.web />} label="Web" sub={d.web.replace(/^https?:\/\//, '').replace(/\/$/, '')} />,
  ].filter(Boolean);
  if (!rows.length) return null;
  return <Section name="social" title="Síguenos"><div className="msite-links">{rows}</div></Section>;
}

export function SiteHours(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  if (!d.hours) return null;
  const now = new Date();
  const today = weekday(now);
  const state = openState(d.hours, d.closed, now);
  const next = (d.closed ?? []).filter((c) => c.date >= dayKey(now)).slice(0, 3);
  return (
    <Section name="hours" title="Horario" icon={<SiteIcons.clock />}>
      {state && <div className="msite-hours-now"><span className={'msite-chip' + (state.open ? ' is-open' : '')}>{state.text}</span></div>}
      <ul className="msite-hours">
        {weekLines(d.hours).map((l) => (
          <li key={l.day} className={(l.day === today ? 'is-today ' : '') + (l.text === 'Cerrado' ? 'is-closed' : '')}>
            <span>{l.name}</span><span>{l.text}</span>
          </li>
        ))}
      </ul>
      {next.length > 0 && (
        <p className="msite-closed">
          Cerrado: {next.map((c) => `${new Date(c.date + 'T00:00:00').toLocaleDateString('es', { day: 'numeric', month: 'short' })}${c.name ? ` (${c.name})` : ''}`).join(' · ')}
        </p>
      )}
    </Section>
  );
}

/* Vista previa sin iframe ni cookies: las teselas de OpenStreetMap alrededor del punto, con su chincheta. */
const Z = 17;
function tilesAround({ lat, lng }: { lat: number; lng: number }) {
  const n = 2 ** Z;
  const x = ((lng + 180) / 360) * n * 256;
  const r = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n * 256;
  const out: { src: string; dx: number; dy: number }[] = [];
  for (let tx = Math.floor((x - 320) / 256); tx <= Math.floor((x + 320) / 256); tx++)
    for (let ty = Math.floor((y - 110) / 256); ty <= Math.floor((y + 110) / 256); ty++)
      out.push({ src: `https://tile.openstreetmap.org/${Z}/${tx}/${ty}.png`, dx: Math.round(tx * 256 - x), dy: Math.round(ty * 256 - y) });
  return out;
}

export function SiteMap(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const open = siteLinks.maps(d);
  const route = siteLinks.directions(d);
  if (!d.geo && !d.address) return null;
  return (
    <Section name="map" title="Cómo llegar" icon={<SiteIcons.pin />}>
      {d.geo && (
        <a className="msite-map-view" href={open ?? undefined} target="_blank" rel="noreferrer" aria-label="Ver en el mapa">
          {tilesAround(d.geo).map((t) => <img key={t.src} src={t.src} alt="" loading="lazy" decoding="async" style={{ left: `calc(50% + ${t.dx}px)`, top: `calc(50% + ${t.dy}px)` }} />)}
          <span className="msite-map-pin"><svg viewBox="0 0 24 24"><path d="M12 22s-7.5-6.6-7.5-12.5a7.5 7.5 0 0 1 15 0C19.5 15.4 12 22 12 22z" /><circle cx="12" cy="9.5" r="2.6" fill="#fff" stroke="none" /></svg></span>
          <span className="msite-map-credit">© OpenStreetMap</span>
        </a>
      )}
      {route && <a className="msite-btn" href={route} target="_blank" rel="noreferrer"><SiteIcons.directions /> Cómo llegar</a>}
      {d.address && (
        <div className="msite-map-foot">
          <p>{d.address}</p>
          {open && <a className="msite-icon-btn" href={open} target="_blank" rel="noreferrer" aria-label="Abrir en Google Maps" title="Abrir en Google Maps"><SiteIcons.external /></a>}
        </div>
      )}
    </Section>
  );
}

/* ── el paquete ───────────────────────────────────────────────────────────── */

export const SITE_WIDGETS: Record<(typeof SITE_WIDGET_NAMES)[number], (p: AtomProps) => ReactNode> = {
  'site-hero': SiteHero,
  'site-contact': SiteContact,
  'site-social': SiteSocial,
  'site-hours': SiteHours,
  'site-map': SiteMap,
};
export type SiteWidgetName = keyof typeof SITE_WIDGETS;

/** Un kind de widget que se publica, pintado por `Component` en todas las vistas. */
export function widgetKind(name: string, Component: (p: AtomProps) => ReactNode): KindDef {
  const line = `{{widget:${name}}}`;
  return {
    name: `widget.${name}`, extends: 'widget', priority: 41, publish: 'keep',
    match: (b) => (b === line ? { content: '', data: { widget: name } } : null),
    render: { document: Component, mural: Component },
  };
}

export const sitePackage: MuralPackage = {
  name: 'mural-engine/site',
  kinds: Object.entries(SITE_WIDGETS).map(([name, C]) => widgetKind(name, C)),
};


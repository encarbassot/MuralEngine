/*
 * WIDGETS DE SITIO · las piezas de la página pública de un sitio (un negocio, un local, una persona): cabecera con
 * fotos, contacto, redes, horario y mapa. Son kinds nativos del motor (`{{widget:site-…}}`), así que cualquier
 * documento o landing los usa con su preset; leen los campos de la instancia que se pinta (`data` del motor).
 *
 *   {{widget:site-hero}}      fotos + nombre + subtítulo + abierto/cerrado
 *   {{widget:site-contact}}   llamar · WhatsApp · email
 *   {{widget:site-social}}    Instagram · TikTok · Facebook · web
 *   {{widget:site-hours}}     la semana, hoy resaltado, los próximos días cerrados
 *   {{widget:site-map}}       «Cómo llegar»: el mapa arriba (el botón de texto dentro, al pasar el ratón), la dirección y
 *                             el horario de hoy en una línea («Abierto · cierra en 40 min»); tocarla abre la semana
 *   {{widget:site-notice}}    aviso destacado (caduca solo)
 *   {{widget:site-services}}  los servicios que el negocio enseña (con o sin precio); cada uno se abre para ver el detalle
 *   {{widget:site-gallery}}   fotos del negocio
 *   {{widget:site-about}}     «Sobre nosotros»
 *   {{widget:site-reviews}}   3–4 reseñas elegidas por el negocio, en orden aleatorio, con la nota media
 *   {{widget:site-booking}}   «Reservar cita»: servicio, día de la semana y huecos (hoy de muestra: acaba en WhatsApp)
 *   {{widget:site-form}}      un formulario corto al final (hoy acaba en WhatsApp o correo)
 *
 * La ficha estándar (`siteTextDefault`) los coloca en un `split` principal · aside: una columna en móvil, dos en ordenador.
 * Tema: colores y fuentes de título, cuerpo y botones con `siteThemeVars` (core) en el contenedor.
 *
 * A diferencia del `widget` base (datos vivos: no se publica), estos SÍ se publican: solo pintan lo que el sitio ya
 * enseña al público. Quien monta decide qué campos pasa en `data` (nunca más de lo público).
 *
 *   const registry = createRegistry().use(sitePackage);
 *   <MuralLanding text={text} registry={registry} data={site} />
 */
import { useEffect, useInsertionEffect, useMemo, useState, type ReactNode } from 'react';
import type { KindDef, MuralPackage } from '../core/index.js';
import { dayKey, openState, spansOn, toMinutes, weekday, weekLines, type ClosedDay, type SiteWidgetId, type WeekHours } from '../core/index.js';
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
  /** Portada: un tercio del alto de la pantalla, recortada por su punto de interés (0–100 %). Sin ella, `photos[0]`. */
  cover?: { src: string; focal?: { x: number; y: number } };
  /** Aviso destacado. `until` (YYYY-MM-DD) incluido: pasado ese día no sale. */
  notice?: { text: string; until?: string };
  about?: { title?: string; text: string; photo?: string };
  /** Solo los que el negocio marcó «mostrar en la web». `price: null` = sin precio en la web. */
  services?: readonly SiteService[];
  gallery?: readonly { src: string; alt?: string }[];
  /** La selección guardada (la web baraja y enseña 3–4). */
  reviews?: readonly { author: string; rating: number; text: string; date?: string }[];
  reviewsSummary?: { rating: number; count: number; url?: string };
  /** Lo que la reserva lee del negocio (mismos nombres que muralink-enterprise `booking`): paso, cita mínima, espacio entre citas. */
  booking?: { step?: number; minMinutes?: number; gapMinutes?: number; cancelHours?: number } & Record<string, unknown>;
  staff?: readonly SiteStaff[];
}
/** Quien atiende. `services`: qué hace (vacío = todo); `prices`: su precio por servicio (euros), si difiere. */
export interface SiteStaff { id: string; name: string; role?: string; photo?: string; services?: readonly string[]; prices?: Readonly<Record<string, number>> }
export interface SiteService { id: string; name: string; description?: string; minutes?: number; price?: number | null; photo?: string }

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
  megaphone: () => <Svg size={18}><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z" /><path d="M15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12" /></Svg>,
  bolt: () => <Svg size={20}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></Svg>,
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
.msite{font-family:var(--site-font-body,inherit);--_r2:calc(var(--_r) * .7);--_pill:var(--site-pill,999px);--_card:var(--site-card,#fffdf9);--_ink:var(--site-ink,#1d1915);--_ink2:var(--site-ink-2,#5f574f);--_line:var(--site-line,#e8e0d6);--_accent:var(--site-accent,#1d1915);--_on:var(--site-on-accent,#fff);--_ok:var(--site-ok,#2e7d4f);--_off:var(--site-off,#b5482f);--_r:var(--site-radius,18px);color:var(--_ink)}
.msite-card{background:var(--_card);border-radius:var(--_r);overflow:hidden;border:var(--site-card-border,0)}
.msite-h{margin:0;padding:14px 16px 4px;font-size:13px;font-weight:800;letter-spacing:var(--site-label-spacing,.04em);text-transform:uppercase;color:var(--_ink2);display:flex;align-items:center;gap:8px;font-family:var(--site-font-label,var(--site-font-title,inherit))}
.msite-hero-photos{display:flex;gap:6px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;border-radius:var(--_r)}
.msite-hero-photos::-webkit-scrollbar{display:none}
.msite-hero-photos img{flex:none;height:240px;object-fit:cover;scroll-snap-align:start;border-radius:max(0px, calc(var(--_r) - 4px));background:var(--_line)}
.msite-hero-photos img:first-child{width:78%}
.msite-hero-photos img:not(:first-child){width:46%}
.msite-hero-photos.is-one img:first-child{width:100%}
.msite-hero-body{padding:16px 2px 4px}
.msite-hero-name{margin:0;font-size:32px;line-height:1.05;letter-spacing:-.02em}
.msite-hero-tag{margin:6px 0 0;color:var(--_ink2)}
.msite-chip{display:inline-flex;align-items:center;gap:6px;margin-top:10px;padding:4px 10px;border-radius:var(--_pill);font-size:13px;font-weight:700;background:color-mix(in srgb,var(--_off) 14%,transparent);color:var(--_off)}
.msite-chip.is-open{background:color-mix(in srgb,var(--_ok) 14%,transparent);color:var(--_ok)}
.msite-chip::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.msite-links{display:flex;flex-direction:column;padding:6px}
.msite-link{display:flex;align-items:center;gap:14px;min-height:56px;padding:0 12px;border-radius:max(0px, calc(var(--_r) - 6px));color:inherit;text-decoration:none;font-weight:700}
.msite-link:active{background:var(--_line)}
.msite-link+.msite-link{border-top:1px solid var(--_line)}
.msite-link-ico{flex:none;width:38px;height:38px;display:grid;place-items:center;border-radius:var(--_r2);background:var(--_line)}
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
.msite-btn{display:flex;align-items:center;justify-content:center;gap:10px;min-height:52px;margin:12px 12px 0;border-radius:var(--_r2);background:var(--_accent);color:var(--_on);font-weight:800;text-decoration:none}
.msite-btn:active{transform:scale(.98)}
.msite-map-foot{display:flex;align-items:center;gap:12px;padding:12px 12px 12px 16px}
.msite-map-foot p{flex:1;margin:0;color:var(--_ink2);font-size:15px;line-height:1.35}
.msite-icon-btn{flex:none;width:44px;height:44px;display:grid;place-items:center;border-radius:var(--_r2);border:1.5px solid var(--_line);color:inherit}

.msite h1,.msite h2,.msite h3,.msite-hero-name,.msite-step-t,.msite-sum b{font-family:var(--site-font-title,inherit);text-transform:var(--site-title-transform,none)}
.msite-btn,.msite-chipbtn,.msite-form button{font-family:var(--site-font-button,inherit)}
.msite-cover{position:relative;height:33vh;min-height:180px;max-height:440px;overflow:hidden;background:var(--_line);border-radius:var(--_r)}
.msite-cover img{width:100%;height:100%;object-fit:cover;display:block}
.msite-map-go{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:inline-flex;align-items:center;gap:8px;color:#fff;font-weight:800;font-size:17px;font-family:var(--site-font-button,inherit);text-shadow:0 1px 3px rgba(0,0,0,.55),0 0 14px rgba(0,0,0,.35);opacity:0;transition:opacity .2s;pointer-events:none;white-space:nowrap}
.msite-map-go svg{filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}
.msite-map-view:hover .msite-map-go,.msite-map-view:focus-visible .msite-map-go{opacity:1}
@media(hover:none){.msite-map-go{opacity:1}}
.msite-today{display:block;width:100%;text-align:left;border:0;background:none;color:inherit;font:inherit;padding:0 16px 14px;cursor:pointer}
.msite-today summary{list-style:none;display:flex;align-items:center;gap:8px;cursor:pointer}
.msite-today summary::-webkit-details-marker{display:none}
.msite-today summary::after{content:"";width:7px;height:7px;border-right:2px solid var(--_ink2);border-bottom:2px solid var(--_ink2);transform:rotate(45deg);margin-left:auto;transition:transform .2s}
.msite-today[open] summary::after{transform:rotate(-135deg)}
.msite-today .msite-hours{padding:8px 0 0}
.msite-today .msite-closed{padding:6px 0 0}
.msite-notice{display:flex;gap:12px;align-items:center;padding:14px 16px;font-weight:600;line-height:1.4;background:color-mix(in srgb,#f5c542 24%,var(--_card,transparent));border-color:color-mix(in srgb,#f5c542 45%,transparent)}
.msite-notice .msite-notice-ico{background:#f5c542;color:#2a2108}
.msite-notice-ico{flex:none;width:34px;height:34px;display:grid;place-items:center;border-radius:50%;background:var(--_accent);color:var(--_on)}
.msite-body{padding:4px 16px 16px;line-height:1.55}
.msite-body p{margin:0 0 .6em}
.msite-services{list-style:none;margin:0;padding:4px 8px 10px}
.msite-service{border-bottom:1px solid var(--_line)}
.msite-service:last-child{border-bottom:0}
.msite-service summary{list-style:none;display:flex;align-items:center;gap:12px;padding:12px 8px;cursor:pointer}
.msite-service summary::-webkit-details-marker{display:none}
.msite-service-name{flex:1;font-weight:700}
.msite-service-name small{display:block;font-weight:500;color:var(--_ink2);font-size:14px}
.msite-service-price{font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.msite-service-detail{padding:0 8px 14px;color:var(--_ink2);line-height:1.5}
.msite-service-detail img{width:100%;max-height:220px;object-fit:cover;border-radius:var(--_r2);margin-bottom:10px}
.msite-gallery{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px 4px 4px}
.msite-gallery img{width:100%;aspect-ratio:1;object-fit:cover;display:block;border-radius:var(--_r2)}
.msite-about{display:grid;gap:12px;padding:4px 16px 16px;line-height:1.55}
.msite-about img{width:100%;max-height:260px;object-fit:cover;border-radius:var(--_r2)}
.msite-reviews-sum{display:flex;align-items:baseline;gap:8px;padding:0 16px 6px;color:var(--_ink2)}
.msite-reviews-sum b{font-size:26px;color:var(--_ink)}
.msite-stars{color:#e0a526;letter-spacing:1px}
.msite-review{margin:0;padding:12px 16px;border-top:1px solid var(--_line)}
.msite-review p{margin:6px 0 0;line-height:1.5}
.msite-review footer{display:flex;gap:8px;align-items:center;font-size:14px;color:var(--_ink2)}
.msite-booking{padding:4px 16px 16px;display:grid;gap:12px}
.msite-booking label{display:grid;gap:6px;font-size:14px;color:var(--_ink2)}
.msite-booking select,.msite-form input,.msite-form textarea{font:inherit;color:var(--_ink);background:transparent;border:1.5px solid var(--_line);border-radius:var(--_r2);padding:11px 12px;width:100%;box-sizing:border-box}
.msite-days{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
.msite-days::-webkit-scrollbar{display:none}
.msite-chipbtn{flex:none;border:1.5px solid var(--_line);background:transparent;color:inherit;border-radius:var(--_r2);padding:8px 12px;font-weight:700;cursor:pointer;min-height:44px}
.msite-chipbtn small{display:block;font-weight:500;color:var(--_ink2);font-size:12px}
.msite-chipbtn[aria-pressed="true"]{background:var(--_accent);color:var(--_on);border-color:var(--_accent)}
.msite-chipbtn[aria-pressed="true"] small{color:inherit;opacity:.8}
.msite-muted{margin:0;color:var(--_ink2);font-size:14px}
.msite-form{display:grid;gap:10px;padding:4px 16px 16px}
.msite-form button{border:0;cursor:pointer;font-size:16px;margin:4px 0 0}
.msite-btn.is-block{margin:0}

.msite-first{display:flex;align-items:center;gap:12px;width:100%;text-align:left;border:0;cursor:pointer;padding:14px 16px;border-radius:var(--_r2);background:var(--_accent);color:var(--_on);font:inherit;font-family:var(--site-font-button,inherit)}
.msite-first b{display:block;font-size:16px}
.msite-first small{display:block;opacity:.8;font-size:13px}
.msite-first .msite-go{margin-left:auto;font-size:20px}
.msite-booking>*{min-width:0}
.msite-steps{list-style:none;margin:0;padding:0;display:grid;gap:2px;min-width:0}
.msite-step{min-width:0}
.msite-step{border-top:1px solid var(--_line);padding:12px 0}
.msite-step-head{display:flex;align-items:center;gap:12px;min-width:0}
.msite-step-n{font-family:var(--site-font-label,inherit);flex:none;font-size:12px;font-weight:800;color:var(--_ink2);font-variant-numeric:tabular-nums;width:22px}
.msite-step-t{font-weight:800;font-family:var(--site-font-title,inherit);white-space:nowrap}
.msite-step-tv{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;column-gap:12px;row-gap:2px}
.msite-step-v{min-width:0;max-width:100%;color:var(--_ink2);font-size:14px;line-height:1.35;overflow-wrap:anywhere}
.msite-step-x{flex:none;border:0;background:none;color:var(--_ink2);font:inherit;font-size:13px;font-weight:700;cursor:pointer;padding:6px}
.msite-step-body{padding:10px 0 2px 34px;min-width:0}
@media(max-width:480px){.msite-step-body{padding-left:0}}
.msite-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.msite-pick{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;border:1.5px solid var(--_line);background:transparent;color:inherit;font:inherit;border-radius:var(--_r2);padding:12px;cursor:pointer;min-height:56px}
.msite-pick b{font-weight:800}
.msite-pick small{color:var(--_ink2);font-size:13px}
.msite-pick:hover{border-color:var(--_ink2)}
.msite-pick.is-on,.msite-day.is-on{border-color:var(--_accent);background:color-mix(in srgb,var(--_accent) 10%,transparent)}
.msite-avatar{width:40px;height:40px;border-radius:50%;object-fit:cover;background:var(--_line);display:grid;place-items:center;font-weight:800;margin-bottom:6px}
.msite-times{display:grid;gap:10px}
.msite-times p{font-family:var(--site-font-label,inherit);margin:0 0 6px;font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--_ink2)}
.msite-times-row{display:flex;flex-wrap:wrap;gap:6px}
.msite-time{border:0;background:var(--_line);color:inherit;font:inherit;font-weight:700;font-variant-numeric:tabular-nums;border-radius:var(--_pill);padding:8px 14px;cursor:pointer;min-height:40px}
.msite-time.is-more{background:transparent;border:1.5px dashed var(--_line);color:var(--_ink2)}
.msite-time:hover{background:color-mix(in srgb,var(--_accent) 18%,var(--_line))}
.msite-time.is-on{background:var(--_accent);color:var(--_on)}
.msite-sum{border-radius:var(--_r2);background:color-mix(in srgb,var(--_accent) 8%,transparent);padding:14px;display:grid;gap:10px}
.msite-sum b{font-size:17px}
.msite-sum p{margin:0;color:var(--_ink2);font-size:14px}
.msite-day{flex:none;display:flex;flex-direction:column;align-items:flex-start;gap:1px;min-width:92px;text-align:left;border:1.5px solid var(--_line);background:transparent;color:inherit;font:inherit;border-radius:var(--_r2);padding:9px 11px;cursor:pointer}
.msite-day:hover{border-color:var(--_ink2)}
.msite-day-w{font-family:var(--site-font-label,inherit);font-size:11px;font-weight:800;letter-spacing:var(--site-label-spacing,.04em);text-transform:uppercase;color:var(--_ink2)}
.msite-day b{font-size:16px}
.msite-day small{font-size:12px;color:var(--_ink2)}
.msite-day small.is-last{color:#d89a1c;font-weight:700}
.msite-day.is-full{opacity:.5;cursor:not-allowed;border-style:dashed}
.msite-day.is-full:hover{border-color:var(--_line)}
.msite-day small.is-full{font-weight:800;text-transform:uppercase;letter-spacing:.04em}
.msite-step-body .msite-days+.msite-times{margin-top:14px}
.msite-day-parts{display:flex;gap:3px;margin-top:4px}
.msite-day-parts i{width:14px;height:4px;border-radius:2px;background:var(--_line)}
.msite-day-parts i.on{background:var(--_ink)}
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
  const cover = d.cover?.src ? d.cover : (d.photos ?? []).filter(Boolean)[0] ? { src: (d.photos ?? []).filter(Boolean)[0]! } : null;
  const state = openState(d.hours, d.closed);
  if (!d.name && !cover) return null;
  const focal = d.cover?.focal;
  return (
    <header className="msite" data-site="hero">
      {cover && (
        <div className="msite-cover">
          <img src={cover.src} alt={d.name ?? ''} loading="eager" decoding="async" style={focal ? { objectPosition: `${focal.x}% ${focal.y}%` } : undefined} />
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
  const now = new Date();
  const state = openState(d.hours, d.closed, now);
  const today = weekday(now);
  const next = (d.closed ?? []).filter((c) => c.date >= dayKey(now)).slice(0, 3);
  return (
    <Section name="map" title="Cómo llegar" icon={<SiteIcons.pin />}>
      {d.geo && (
        <a className="msite-map-view" href={route ?? open ?? undefined} target="_blank" rel="noreferrer" aria-label="Cómo llegar">
          {tilesAround(d.geo).map((t) => <img key={t.src} src={t.src} alt="" loading="lazy" decoding="async" style={{ left: `calc(50% + ${t.dx}px)`, top: `calc(50% + ${t.dy}px)` }} />)}
          <span className="msite-map-pin"><svg viewBox="0 0 24 24"><path d="M12 22s-7.5-6.6-7.5-12.5a7.5 7.5 0 0 1 15 0C19.5 15.4 12 22 12 22z" /><circle cx="12" cy="9.5" r="2.6" fill="#fff" stroke="none" /></svg></span>
          <span className="msite-map-go"><SiteIcons.directions /> Cómo llegar</span>
          <span className="msite-map-credit">© OpenStreetMap</span>
        </a>
      )}
      {!d.geo && route && <a className="msite-btn" href={route} target="_blank" rel="noreferrer"><SiteIcons.directions /> Cómo llegar</a>}
      {d.address && (
        <div className="msite-map-foot">
          <p>{d.address}</p>
          {open && <a className="msite-icon-btn" href={open} target="_blank" rel="noreferrer" aria-label="Abrir en Google Maps" title="Abrir en Google Maps"><SiteIcons.external /></a>}
        </div>
      )}
      {state && d.hours && (
        <details className="msite-today">
          <summary><SiteIcons.clock /><span className={'msite-chip' + (state.open ? ' is-open' : '')} style={{ marginTop: 0 }}>{state.text}</span></summary>
          <ul className="msite-hours">
            {weekLines(d.hours).map((l) => (
              <li key={l.day} className={(l.day === today ? 'is-today ' : '') + (l.text === 'Cerrado' ? 'is-closed' : '')}>
                <span>{l.name}</span><span>{l.text}</span>
              </li>
            ))}
          </ul>
          {next.length > 0 && (
            <p className="msite-closed">Cerrado: {next.map((c) => `${new Date(c.date + 'T00:00:00').toLocaleDateString('es', { day: 'numeric', month: 'short' })}${c.name ? ` (${c.name})` : ''}`).join(' · ')}</p>
          )}
        </details>
      )}
    </Section>
  );
}

/* ── aviso, servicios, galería, sobre nosotros, reseñas ───────────────────── */

export function SiteNotice(_: AtomProps) {
  useSiteStyles();
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const n = d.notice;
  if (!n?.text?.trim() || (n.until && n.until < dayKey(new Date()))) return null;
  return (
    <aside className="msite msite-card msite-notice" data-site="notice" role="note">
      <span className="msite-notice-ico"><SiteIcons.megaphone /></span><span>{n.text}</span>
    </aside>
  );
}

const euros = (n: number) => n.toLocaleString('es', { style: 'currency', currency: 'EUR', minimumFractionDigits: n % 1 ? 2 : 0 });
const minutesText = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);

export function SiteServices(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const list = (d.services ?? []).filter((x) => x?.name);
  if (!list.length) return null;
  return (
    <Section name="services" title="Servicios">
      <ul className="msite-services">
        {list.map((x) => (
          <li key={x.id} className="msite-service">
            <details>
              <summary>
                <span className="msite-service-name">{x.name}{x.minutes ? <small>{minutesText(x.minutes)}</small> : null}</span>
                {typeof x.price === 'number' && <span className="msite-service-price">{euros(x.price)}</span>}
              </summary>
              {(x.description || x.photo) && (
                <div className="msite-service-detail">
                  {x.photo && <img src={x.photo} alt="" loading="lazy" decoding="async" />}
                  {x.description && <p style={{ margin: 0 }}>{x.description}</p>}
                </div>
              )}
            </details>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function SiteGallery(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const pics = (d.gallery ?? []).filter((p) => p?.src).slice(0, 12);
  if (!pics.length) return null;
  return (
    <Section name="gallery" title="Galería">
      <div className="msite-gallery">{pics.map((p) => <img key={p.src} src={p.src} alt={p.alt ?? ''} loading="lazy" decoding="async" />)}</div>
    </Section>
  );
}

export function SiteAbout(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const a = d.about;
  if (!a?.text?.trim()) return null;
  return (
    <Section name="about" title={a.title || 'Sobre nosotros'}>
      <div className="msite-about">
        {a.photo && <img src={a.photo} alt="" loading="lazy" decoding="async" />}
        <div>{a.text.split(/\n{2,}/).map((p, i) => <p key={i} style={{ margin: i ? '0.6em 0 0' : 0 }}>{p}</p>)}</div>
      </div>
    </Section>
  );
}

const stars = (n: number) => '★★★★★'.slice(0, Math.round(n)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(n));

export function SiteReviews(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const all = (d.reviews ?? []).filter((r) => r?.text);
  // Baraja en el navegador (en el primer pintado van en el orden guardado: igual en servidor y cliente).
  const [order, setOrder] = useState<number[] | null>(null);
  useEffect(() => { setOrder(all.map((_, i) => i).sort(() => Math.random() - 0.5)); }, [all.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!all.length) return null;
  const shown = (order ?? all.map((_, i) => i)).slice(0, 4).map((i) => all[i]!).filter(Boolean);
  const sum = d.reviewsSummary;
  return (
    <Section name="reviews" title="Opiniones">
      {sum && (
        <p className="msite-reviews-sum">
          <b>{sum.rating.toLocaleString('es', { maximumFractionDigits: 1 })}</b>
          <span className="msite-stars" aria-hidden="true">{stars(sum.rating)}</span>
          {sum.url ? <a href={sum.url} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>{sum.count} reseñas en Google</a> : <span>{sum.count} reseñas</span>}
        </p>
      )}
      {shown.map((r) => (
        <blockquote key={r.author + r.text.slice(0, 20)} className="msite-review">
          <footer><span className="msite-stars" aria-label={`${r.rating} de 5`}>{stars(r.rating)}</span><span>{r.author}</span></footer>
          <p>{r.text}</p>
        </blockquote>
      ))}
    </Section>
  );
}

/* ── reservar cita (de muestra) y formulario corto ─────────────────────────── */

const pad2 = (n: number) => String(n).padStart(2, '0');
const hm = (min: number) => `${Math.floor(min / 60)}:${pad2(min % 60)}`;

/** Los huecos de un día: franjas del horario, saltos de `step`, sitio para `minutes` y, hoy, solo lo que aún no ha pasado. */
export function daySlots(hours: WeekHours | undefined, closed: readonly ClosedDay[] | undefined, day: Date, minutes: number, step = 15, now = new Date()): string[] {
  const out: string[] = [];
  const isToday = dayKey(day) === dayKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (const [a, z] of spansOn(hours, closed, day)) {
    for (let t = Math.ceil(toMinutes(a) / step) * step; t + minutes <= toMinutes(z); t += step) {
      if (!isToday || t > nowMin + 30) out.push(hm(t));
    }
  }
  return out;
}

/** La primera hora libre desde ahora (14 días), para un servicio de `minutes`. */
export function firstFree(hours: WeekHours | undefined, closed: readonly ClosedDay[] | undefined, minutes: number, step = 15, now = new Date()): { day: Date; time: string } | null {
  for (let i = 0; i < 14; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const t = daySlots(hours, closed, day, minutes, step, now)[0];
    if (t) return { day, time: t };
  }
  return null;
}

const longDay = (d: Date, now = new Date()) => {
  const k = dayKey(d);
  if (k === dayKey(now)) return 'hoy';
  if (k === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return 'mañana';
  return d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
};
/** Las franjas del día: mañana (antes de las 14), tarde (14–19) y noche (desde las 19). */
const PARTS = [['Mañana', (t: string) => toMinutes(t) < 14 * 60], ['Tarde', (t: string) => toMinutes(t) >= 14 * 60 && toMinutes(t) < 19 * 60], ['Noche', (t: string) => toMinutes(t) >= 19 * 60]] as const;
const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/**
 * «Reservar cita»: servicio primero (de él dependen la duración, el precio y quién lo hace), luego profesional (solo
 * quien hace ese servicio) y al final día y hora en un mismo paso, para poder cambiar de día si no hay la hora que va
 * bien. Cada paso elegido se pliega en una fila con «Cambiar», que lo vuelve a abrir aunque los demás estén elegidos.
 * Los días sin horas libres salen como «Agotado». Hoy de muestra: las horas salen del horario y la duración del
 * servicio (no de la agenda) y la cita acaba en WhatsApp con todo escrito.
 */
type BookingStep = 'svc' | 'who' | 'when';
export function SiteBooking(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const services = (d.services ?? []).filter((x) => x?.name);
  const staff = (d.staff ?? []).filter((x) => x?.name);
  const step = Math.max(5, Number(d.booking?.step) || 15);
  const [svc, setSvc] = useState<string | null>(services.length === 1 ? services[0]!.id : null);
  const [who, setWho] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [edit, setEdit] = useState<BookingStep | null>(null); // el paso que se ha vuelto a abrir con «Cambiar»
  const [more, setMore] = useState<string | null>(null); // la franja (Mañana/Tarde) que enseña todas sus horas
  const days = useMemo(() => {
    const out: Date[] = [];
    const base = new Date();
    for (let i = 0; i < 21 && out.length < 10; i++) {
      const x = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      if (spansOn(d.hours, d.closed, x).length) out.push(x);
    }
    return out;
  }, [d.hours, d.closed]);
  if (!d.hours || !days.length) return null;

  const service = services.find((x) => x.id === svc);
  const doesIt = (p: SiteStaff, s?: SiteService) => !s || !p.services?.length || p.services.includes(s.id);
  const able = staff.filter((p) => doesIt(p, service));
  // Con una sola persona que lo hace no hay nada que elegir.
  const pickWho = able.length > 1;
  const whoId = pickWho ? who : able[0]?.id ?? 'any';
  const person = staff.find((x) => x.id === whoId);
  const minutes = service?.minutes ?? 30;
  const priceOf = (s: SiteService) => {
    if (person) return person.prices?.[s.id] !== undefined ? euros(person.prices[s.id]!) : typeof s.price === 'number' ? euros(s.price) : null;
    const all = [s.price, ...staff.filter((p) => doesIt(p, s)).map((p) => p.prices?.[s.id])].filter((x): x is number => typeof x === 'number');
    if (!all.length) return null;
    const low = Math.min(...all);
    return all.some((x) => x !== low) ? `desde ${euros(low)}` : euros(low);
  };
  const freeOn = (x: Date) => daySlots(d.hours, d.closed, x, minutes, step);
  // El día a la vista: el elegido, o el primero que aún tiene horas.
  const dayDate = days.find((x) => dayKey(x) === day) ?? days.find((x) => freeOn(x).length) ?? null;
  const times = dayDate ? freeOn(dayDate) : [];

  const hasSvc = !services.length || !!service;
  const hasWho = !pickWho || !!who;
  const hasWhen = !!day && !!time;
  const current: BookingStep | null = edit ?? (!hasSvc ? 'svc' : !hasWho ? 'who' : !hasWhen ? 'when' : null);

  const chooseSvc = (s: SiteService) => {
    setSvc(s.id);
    if (who && who !== 'any' && !staff.some((p) => p.id === who && doesIt(p, s))) setWho(null);
    setTime(null); setMore(null); setEdit(null);
  };
  const chooseWho = (id: string) => { setWho(id); setEdit(null); };
  const chooseTime = (t: string) => { if (dayDate) setDay(dayKey(dayDate)); setTime(t); setEdit(null); };

  const first = () => {
    const s = service ?? services[0];
    const f = firstFree(d.hours, d.closed, s?.minutes ?? 30, step);
    if (!f) return;
    if (s) setSvc(s.id);
    setWho((w) => w ?? 'any'); setDay(dayKey(f.day)); setTime(f.time); setEdit(null);
  };
  const firstPreview = firstFree(d.hours, d.closed, (service ?? services[0])?.minutes ?? 30, step);

  const done = hasSvc && hasWho && hasWhen && !edit;
  const whoText = person ? person.name : 'Cualquiera';
  const whenDate = days.find((x) => dayKey(x) === day) ?? null;
  const message = done && whenDate
    ? `Hola, me gustaría pedir cita: ${service?.name ?? 'una cita'}${person ? ` con ${person.name}` : ''}, ${longDay(whenDate)} a las ${time}.`
    : '';
  const contact = d.whatsapp ? `${siteLinks.whatsapp(d.whatsapp)}?text=${encodeURIComponent(message)}` : d.phone ? siteLinks.tel(d.phone) : null;
  const cancel = Number(d.booking?.cancelHours) || 0;

  // Una función, no un componente: así React no vuelve a montar el paso en cada pintado.
  const stepRow = (key: BookingStep, n: number, title: string, value: string | null, body: ReactNode) => {
    const open = current === key;
    return (
      <li key={key} className={`msite-step${open ? ' is-open' : ''}`}>
        <div className="msite-step-head">
          <span className="msite-step-n">{pad2(n)}</span>
          <span className="msite-step-tv">
            <span className="msite-step-t">{title}</span>
            {value && !open && <span className="msite-step-v">{value}</span>}
          </span>
          {value && !open && <button type="button" className="msite-step-x" onClick={() => { setEdit(key); setMore(null); }}>Cambiar</button>}
          {open && edit === key && value && <button type="button" className="msite-step-x" onClick={() => setEdit(null)}>Listo</button>}
        </div>
        {open && <div className="msite-step-body">{body}</div>}
      </li>
    );
  };

  let n = 0;
  const rows: ReactNode[] = [];
  if (services.length) rows.push(stepRow('svc', ++n, 'Servicio', service ? `${service.name}${service.minutes ? ` · ${minutesText(service.minutes)}` : ''}` : null, (
    <div className="msite-cards">
      {services.map((x) => (
        <button key={x.id} type="button" className={`msite-pick${x.id === svc ? ' is-on' : ''}`} onClick={() => chooseSvc(x)}>
          <b>{x.name}</b><small>{[x.minutes ? minutesText(x.minutes) : null, priceOf(x)].filter(Boolean).join(' · ')}</small>
        </button>
      ))}
    </div>
  )));
  if (pickWho) rows.push(stepRow('who', ++n, 'Profesional', who ? whoText : null, (
    <div className="msite-cards">
      <button type="button" className={`msite-pick${who === 'any' ? ' is-on' : ''}`} onClick={() => chooseWho('any')}><span className="msite-avatar">✦</span><b>Cualquiera</b><small>La primera libre</small></button>
      {able.map((p) => (
        <button key={p.id} type="button" className={`msite-pick${who === p.id ? ' is-on' : ''}`} onClick={() => chooseWho(p.id)}>
          {p.photo ? <img className="msite-avatar" src={p.photo} alt="" /> : <span className="msite-avatar">{initials(p.name)}</span>}
          <b>{p.name}</b>{p.role && <small>{p.role}</small>}
        </button>
      ))}
    </div>
  )));
  rows.push(stepRow('when', ++n, 'Día y hora', whenDate && time ? `${longDay(whenDate)} · ${time}` : null, (
    <>
      <div className="msite-days" role="group" aria-label="Día">
        {days.map((x) => {
          // Cada día dice cuántas horas quedan, desde cuándo y en qué franjas; sin horas, «Agotado».
          const free = freeOn(x);
          const on = dayDate && dayKey(x) === dayKey(dayDate);
          const parts = PARTS.filter(([, test]) => free.some(test)).map(([label]) => label);
          return (
            <button key={dayKey(x)} type="button" className={`msite-day${on ? ' is-on' : ''}${free.length ? '' : ' is-full'}`} disabled={!free.length} aria-pressed={!!on}
              onClick={() => { setDay(dayKey(x)); setTime(null); setMore(null); }}>
              <span className="msite-day-w">{x.toLocaleDateString('es', { weekday: 'short' })}</span>
              <b>{x.getDate()} {x.toLocaleDateString('es', { month: 'short' })}</b>
              {free.length ? (
                <>
                  <small className={free.length === 1 ? 'is-last' : ''}>{free.length === 1 ? 'última hora' : `${free.length} horas`}</small>
                  <small>desde {free[0]}</small>
                </>
              ) : <small className="is-full">Agotado</small>}
              <span className="msite-day-parts">{PARTS.map(([label]) => <i key={label} className={parts.includes(label) ? 'on' : ''} title={label} />)}</span>
            </button>
          );
        })}
      </div>
      {times.length ? (
        <div className="msite-times">
          {PARTS.map(([label, inGroup]) => {
            const list = times.filter(inGroup);
            // Pocas horas a la vista (las primeras de cada franja); el resto, a un toque.
            const shown = more === label ? list : list.slice(0, 6);
            return list.length ? (
              <div key={label}>
                <p>{label}</p>
                <div className="msite-times-row">
                  {shown.map((t) => <button key={t} type="button" className={`msite-time${t === time && dayDate && dayKey(dayDate) === day ? ' is-on' : ''}`} onClick={() => chooseTime(t)}>{t}</button>)}
                  {list.length > shown.length && <button type="button" className="msite-time is-more" onClick={() => setMore(label)}>+{list.length - shown.length} horas</button>}
                </div>
              </div>
            ) : null;
          })}
        </div>
      ) : <p className="msite-muted">No quedan horas libres estos días.</p>}
    </>
  )));

  return (
    <Section name="booking" title="Reservar cita">
      <div className="msite-booking">
        {firstPreview && !done && (
          <button type="button" className="msite-first" onClick={first}>
            <SiteIcons.bolt />
            <span><b>Primera hora libre</b><small>{longDay(firstPreview.day)} a las {firstPreview.time}{pickWho || (!service && staff.length > 1) ? ' · con quien esté libre' : ''}</small></span>
            <span className="msite-go" aria-hidden="true">→</span>
          </button>
        )}
        <ol className="msite-steps">{rows}</ol>
        {done && whenDate && (
          <div className="msite-sum">
            <b>{service?.name ?? 'Tu cita'}</b>
            <p>{longDay(whenDate)} a las {time}{person ? ` · con ${person.name}` : ''}{service && priceOf(service) ? ` · ${priceOf(service)}` : ''}</p>
            {contact && <a className="msite-btn is-block" href={contact} target="_blank" rel="noreferrer">Pedir esta cita</a>}
            {cancel > 0 && <p>Cancelar es gratis hasta {cancel} h antes.</p>}
          </div>
        )}
        <p className="msite-muted">La reserva online llega muy pronto: de momento la cita se pide por WhatsApp, ya escrita.</p>
      </div>
    </Section>
  );
}

export function SiteForm(_: AtomProps) {
  const d = useMuralData<SiteData & Record<string, unknown>>();
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  if (!d.whatsapp && !d.email) return null;
  const body = `${text.trim()}${name.trim() ? `\n\n— ${name.trim()}` : ''}`;
  const send = () => {
    if (!text.trim()) return;
    const href = d.whatsapp ? `${siteLinks.whatsapp(d.whatsapp)}?text=${encodeURIComponent(body)}` : `${siteLinks.mail(d.email!)}?subject=${encodeURIComponent('Desde la web')}&body=${encodeURIComponent(body)}`;
    window.open(href, '_blank', 'noopener');
  };
  return (
    <Section name="form" title="Escríbenos">
      <form className="msite-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" autoComplete="name" aria-label="Tu nombre" />
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="¿En qué te podemos ayudar?" rows={3} required aria-label="Mensaje" />
        <button type="submit" className="msite-btn is-block">Enviar</button>
      </form>
    </Section>
  );
}

/* ── el paquete ───────────────────────────────────────────────────────────── */

export const SITE_WIDGETS: Record<SiteWidgetId, (p: AtomProps) => ReactNode> = {
  'site-hero': SiteHero,
  'site-contact': SiteContact,
  'site-social': SiteSocial,
  'site-hours': SiteHours,
  'site-map': SiteMap,
  'site-notice': SiteNotice,
  'site-services': SiteServices,
  'site-gallery': SiteGallery,
  'site-about': SiteAbout,
  'site-reviews': SiteReviews,
  'site-booking': SiteBooking,
  'site-form': SiteForm,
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


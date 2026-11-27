/*
 * LA TIENDA DE TEMAS de los murales: el catálogo (`SITE_THEMES`, core) como tarjetas, cada una con una ficha en
 * miniatura pintada con ese tema de verdad (mismos tokens `--site-*` que la página). Elegir uno devuelve el tema
 * (`{ preset }`) a quien la monta (Studio › Tema de la web); los colores y fuentes que el negocio cambie después van
 * encima. Los temas `pro` salen con su sello y, fuera del plan pro, no se pueden elegir.
 *
 *   <SiteThemeStore value={business.theme} plan={business.plan} name={business.name} onChange={(t) => save({ theme: t })} />
 */
import { useInsertionEffect, type CSSProperties } from 'react';
import { SITE_THEMES, siteThemeVars, type SiteTheme, type SiteThemePreset } from '../core/index.js';

const CSS = `
.mstore{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.mstore-item{display:flex;flex-direction:column;gap:8px;text-align:left;border:2px solid transparent;border-radius:16px;padding:6px;background:none;color:inherit;font:inherit;cursor:pointer}
.mstore-item[aria-pressed="true"]{border-color:currentColor}
.mstore-item:disabled{cursor:not-allowed;opacity:.6}
.mstore-prev{aspect-ratio:4/3;overflow:hidden;border-radius:12px;background:var(--site-bg);color:var(--site-ink);padding:10px;display:grid;gap:6px;align-content:start;font-family:var(--site-font-body);box-shadow:0 0 0 1px rgba(0,0,0,.08)}
.mstore-cover{height:34px;border-radius:var(--site-radius);background:linear-gradient(135deg,var(--site-line),var(--site-ink-2))}
.mstore-name{font-family:var(--site-font-title);text-transform:var(--site-title-transform);font-size:17px;font-weight:800;line-height:1}
.mstore-row{display:grid;grid-template-columns:1.6fr 1fr;gap:6px}
.mstore-card{background:var(--site-card);border-radius:var(--site-radius);border:var(--site-card-border);padding:7px;display:grid;gap:5px}
.mstore-label{font-family:var(--site-font-label);letter-spacing:var(--site-label-spacing);text-transform:uppercase;font-size:7px;font-weight:800;color:var(--site-ink-2)}
.mstore-line{height:5px;border-radius:3px;background:var(--site-line)}
.mstore-btn{height:12px;border-radius:var(--site-pill);background:var(--site-accent)}
.mstore-meta{display:flex;align-items:center;gap:6px;padding:0 4px}
.mstore-meta b{font-size:15px}
.mstore-tier{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:2px 6px;border-radius:6px;background:rgba(127,127,127,.18)}
.mstore-desc{margin:0;padding:0 4px 4px;font-size:13px;opacity:.75;line-height:1.35}
`;
let styled = false;
const useStoreStyles = () => useInsertionEffect(() => {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const el = document.createElement('style');
  el.dataset.mural = 'theme-store';
  el.textContent = CSS;
  document.head.appendChild(el);
}, []);

/** Una ficha en miniatura con el tema `t`: portada, nombre, una tarjeta con etiqueta y botón, otra al lado. */
export function SiteThemePreview({ theme, name = 'Tu negocio' }: { theme: SiteTheme; name?: string }) {
  useStoreStyles();
  return (
    <div className="mstore-prev" style={siteThemeVars(theme) as CSSProperties} aria-hidden="true">
      <div className="mstore-cover" />
      <div className="mstore-name">{name}</div>
      <div className="mstore-row">
        <div className="mstore-card"><span className="mstore-label">Servicios</span><span className="mstore-line" /><span className="mstore-line" style={{ width: '70%' }} /><span className="mstore-btn" /></div>
        <div className="mstore-card"><span className="mstore-label">Cómo llegar</span><span className="mstore-line" /><span className="mstore-line" style={{ width: '55%' }} /></div>
      </div>
    </div>
  );
}

export function SiteThemeStore({ value, plan, name, onChange, themes = SITE_THEMES }: {
  value?: SiteTheme | null; plan?: string; name?: string; onChange: (theme: SiteTheme) => void; themes?: readonly SiteThemePreset[];
}) {
  useStoreStyles();
  const current = value?.preset ?? themes[0]?.id;
  return (
    <div className="mstore" role="list" aria-label="Temas">
      {themes.map((t) => {
        const locked = t.tier === 'pro' && plan !== 'pro';
        return (
          <button key={t.id} type="button" role="listitem" className="mstore-item" aria-pressed={current === t.id} disabled={locked}
            title={locked ? 'Disponible en el plan pro' : t.label}
            // Elegir un tema empieza limpio: los cambios de color y fuente eran del tema anterior.
            onClick={() => onChange({ preset: t.id })}>
            <SiteThemePreview theme={{ preset: t.id }} name={name} />
            <span className="mstore-meta"><b>{t.label}</b>{t.tier === 'pro' && <span className="mstore-tier">Pro</span>}</span>
            <p className="mstore-desc">{t.description}</p>
          </button>
        );
      })}
    </div>
  );
}

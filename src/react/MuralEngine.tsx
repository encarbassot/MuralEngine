import { useContext, useMemo, type ReactNode } from 'react';
import { createRegistry, inferSpans, layoutSpans, metaKey, parse, walk, type Doc, type DocNode, type HydratedDoc, type MetaStore, type Registry, type Viewer, PUBLIC_VIEWER } from '../core/index.js';
import { MuralContext, PresetContext } from './context.js';
import { MuralBody } from './components.js';
import { PRESETS } from './presets.js';

export interface MuralEngineProps {
  /**
   * Lo que se pinta. Preferible un `HydratedDoc` (lo que devuelve `hydrate()` para este `viewer`): un `Doc` o un
   * texto sin hidratar se pinta SIN títulos de referencias (nunca se pinta la caché).
   */
  doc?: HydratedDoc | Doc;
  text?: string;
  registry?: Registry;
  /** Por defecto: el del HydratedDoc o el público. */
  viewer?: Viewer;
  /** Ancho disponible (px). Lo mide quien monta (ResizeObserver) o lo fija el SSR. */
  width?: number;
  meta?: MetaStore;
  /** Instancia que se pinta (para las claves de metadata). */
  instanceId?: string;
  /** Los campos de la instancia que se pinta (lo que leen sus widgets). Solo lo que quien mira puede ver. */
  data?: Readonly<Record<string, unknown>>;
  children?: ReactNode;
}

const NO_DATA: Readonly<Record<string, unknown>> = Object.freeze({});

const isHydrated = (d: HydratedDoc | Doc): d is HydratedDoc => 'refs' in d && 'viewer' in d;
let fallbackRegistry: Registry | null = null;

/** El contexto + núcleo. Sin hijos pinta el cuerpo por defecto (`<MuralBody/>`). */
export function MuralEngine({ doc, text, registry, viewer, width = 390, meta, instanceId = 'root', data = NO_DATA, children }: MuralEngineProps) {
  const preset = useContext(PresetContext);
  const reg = registry ?? (fallbackRegistry ??= createRegistry());
  const value = useMemo(() => {
    const source = doc ?? parse(text ?? '', reg);
    const plain = isHydrated(source) ? source.doc : source;
    const refs = isHydrated(source) ? source.refs : {};
    const who = viewer ?? (isHydrated(source) ? source.viewer : PUBLIC_VIEWER);
    const spans = inferSpans(plain.nodes, reg);
    const laid = layoutSpans(spans, {
      width: width - 32,
      gap: preset.gap,
      meta: (spanId) => {
        const m = meta?.get(metaKey(preset.view, instanceId, spanId));
        return m ? { ...(m.scale ? { scale: m.scale } : {}), ...(m.rows ? { rows: m.rows } : {}) } : { scale: preset.defaultScale };
      },
    });
    const nodeById = new Map<string, DocNode>([...walk(plain.nodes)].map((n) => [n.id, n]));
    return { registry: reg, viewer: who, preset, doc: plain, refs, laid, width, meta, nodeById, data };
  }, [doc, text, reg, viewer, width, meta, instanceId, preset, data]);
  return (
    <MuralContext.Provider value={value}>
      <div data-mural="engine" style={{ padding: '0 16px' }}>{children ?? <MuralBody />}</div>
    </MuralContext.Provider>
  );
}

export interface MuralPresetProps extends MuralEngineProps {
  preset?: keyof typeof PRESETS | string;
}

/**
 * Un preset sobre el núcleo. Dos formas:
 *   <MuralDoc doc={h} />                         → monta el motor con el preset
 *   <MuralDoc><MuralEngine doc={h}>…</MuralEngine></MuralDoc>   → solo pone el preset (composición)
 */
export function MuralPreset({ preset = 'document', children, ...engine }: MuralPresetProps) {
  const cfg = PRESETS[preset] ?? PRESETS.document!;
  const hasEngineProps = engine.doc !== undefined || engine.text !== undefined;
  return <PresetContext.Provider value={cfg}>{hasEngineProps ? <MuralEngine {...engine}>{children}</MuralEngine> : children}</PresetContext.Provider>;
}

export const MuralDoc = (props: Omit<MuralPresetProps, 'preset'>) => <MuralPreset {...props} preset="document" />;
export const MuralCanvas = (props: Omit<MuralPresetProps, 'preset'>) => <MuralPreset {...props} preset="mural" />;
export const MuralLanding = (props: Omit<MuralPresetProps, 'preset'>) => <MuralPreset {...props} preset="landing" />;

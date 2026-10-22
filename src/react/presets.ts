/*
 * PRESETS · cada uso es el MISMO motor con otra configuración. Un preset no es otro componente.
 *   document · columna en orden (detalle de instancia, landing, CMS)
 *   mural    · lienzo: flujo + piezas absolutas (proyecto, dashboard)
 *   landing  · documento pensado para lo publicado (sin verbos de edición)
 */
import type { Scale } from '../core/index.js';

export interface MuralPresetConfig {
  id: string;
  /** Vista con la que se buscan renderers y metadata. */
  view: string;
  gap: number;
  defaultScale: Scale;
  editable: boolean;
}

export const PRESETS: Readonly<Record<string, MuralPresetConfig>> = {
  document: { id: 'document', view: 'document', gap: 12, defaultScale: 'L', editable: true },
  mural: { id: 'mural', view: 'mural', gap: 12, defaultScale: 'L', editable: true },
  landing: { id: 'landing', view: 'document', gap: 16, defaultScale: 'L', editable: false },
};

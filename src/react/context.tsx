import { createContext, useContext } from 'react';
import type { Doc, HydratedRef, Laid, MetaStore, Registry, Viewer, DocNode } from '../core/index.js';
import { PRESETS, type MuralPresetConfig } from './presets.js';

export interface MuralContextValue {
  registry: Registry;
  viewer: Viewer;
  preset: MuralPresetConfig;
  doc: Doc;
  /** Referencias hidratadas (vacío si el doc no se hidrató: entonces no se pinta ningún título de referencia). */
  refs: Readonly<Record<string, HydratedRef>>;
  laid: readonly Laid[];
  width: number;
  meta?: MetaStore;
  nodeById: ReadonlyMap<string, DocNode>;
  /** Los datos de la instancia que se pinta (sus campos): de aquí leen los widgets (`site-contact` lee `phone`…). */
  data: Readonly<Record<string, unknown>>;
}

export const PresetContext = createContext<MuralPresetConfig>(PRESETS.document!);
export const MuralContext = createContext<MuralContextValue | null>(null);

/** El contexto del motor que te contiene. */
export function useMural(): MuralContextValue {
  const ctx = useContext(MuralContext);
  if (!ctx) throw new Error('useMural() fuera de <MuralEngine>.');
  return ctx;
}

/** Los datos de la instancia que se pinta (vacío si quien monta no los da). */
export const useMuralData = <T extends Record<string, unknown> = Record<string, unknown>>(): Partial<T> => useMural().data as Partial<T>;

/** Un nodo del documento por su id de línea. */
export const useNode = (id: string): DocNode | undefined => useMural().nodeById.get(id);

/** La referencia hidratada de una instancia (undefined si no se hidrató o no está disponible para quien mira). */
export const useInstanceRef = (instanceId: string | undefined): HydratedRef | undefined => {
  const { refs } = useMural();
  return instanceId ? refs[instanceId] : undefined;
};

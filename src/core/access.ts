/*
 * ACCESO · quién puede leer qué. La hidratación y la publicación pasan SIEMPRE por un resolver; nadie lee
 * instancias por su cuenta. Principios:
 *   · Fail-closed: sin visibilidad = privado; un adaptador que falla = no disponible; un id sin adaptador = no disponible.
 *   · Sin oráculo: para quien no es autor, «no existe» y «no tienes permiso» son la misma respuesta.
 *   · Doble llave: la política global Y la del adaptador tienen que decir que sí.
 *   · El core nunca hace fetch: las fuentes externas son adaptadores que declara un paquete, y reciben al que mira
 *     (un adaptador no debe usar las credenciales del autor para servir a un público).
 *   · Sin caché compartida: el resolver memoriza dentro de UNA llamada y por un solo `viewer`.
 */
import type { Instance, Viewer } from './types.js';

export interface AccessPolicy {
  canRead(instance: Instance, viewer: Viewer): boolean;
}

export interface SourceAdapter {
  id: string;
  /** Qué ids sirve (p. ej. prefijo `gh:`). El primero que diga sí, sirve. */
  handles(id: string): boolean;
  get(id: string, viewer: Viewer): Instance | null | undefined | Promise<Instance | null | undefined>;
  /** Política propia: se suma a la global. */
  policy?: AccessPolicy;
  /** Capacidad que el que mira debe tener para que este adaptador llegue a consultarse (`read:ext:github`). */
  requires?: string;
}

export type Resolution =
  | { status: 'ok'; instance: Instance }
  | { status: 'unavailable'; reason?: 'missing' | 'denied' | 'error' };

/**
 * Política por defecto:
 *   · el dueño (autor o cuenta con su mismo `accountId`) lo lee todo;
 *   · `public` → cualquiera;
 *   · `account` → cuentas con la capacidad `read:<owner>` (compartido con ellas);
 *   · `private` o sin visibilidad → solo el dueño.
 */
export const defaultPolicy: AccessPolicy = {
  canRead(inst, v) {
    if (v.role !== 'public' && v.accountId && inst.owner && v.accountId === inst.owner) return true;
    const vis = inst.visibility ?? 'private';
    if (vis === 'public') return true;
    if (vis === 'account') return v.role !== 'public' && !!inst.owner && (v.caps ?? []).includes(`read:${inst.owner}`);
    return false;
  },
};

export interface Resolver {
  resolve(id: string, viewer: Viewer): Promise<Resolution>;
  resolveMany(ids: Iterable<string>, viewer: Viewer): Promise<Map<string, Resolution>>;
}

export function createResolver({ adapters, policy = defaultPolicy }: { adapters: readonly SourceAdapter[]; policy?: AccessPolicy }): Resolver {
  const hide = (viewer: Viewer, reason: 'missing' | 'denied' | 'error'): Resolution =>
    viewer.role === 'author' ? { status: 'unavailable', reason } : { status: 'unavailable' };

  async function resolve(id: string, viewer: Viewer): Promise<Resolution> {
    const adapter = adapters.find((a) => a.handles(id));
    if (!adapter) return hide(viewer, 'missing');
    if (adapter.requires && !(viewer.caps ?? []).includes(adapter.requires) && viewer.role !== 'author') return hide(viewer, 'denied');
    let inst: Instance | null | undefined;
    try {
      inst = await adapter.get(id, viewer);
    } catch {
      return hide(viewer, 'error');
    }
    if (!inst || inst.id !== id) return hide(viewer, 'missing');
    if (!policy.canRead(inst, viewer)) return hide(viewer, 'denied');
    if (adapter.policy && !adapter.policy.canRead(inst, viewer)) return hide(viewer, 'denied');
    return { status: 'ok', instance: inst };
  }

  return {
    resolve,
    async resolveMany(ids, viewer) {
      const unique = [...new Set(ids)];
      const out = await Promise.all(unique.map(async (id) => [id, await resolve(id, viewer)] as const));
      return new Map(out);
    },
  };
}

/** Adaptador en memoria (tests, local-first, demos). Sirve los ids que tiene. */
export function memoryAdapter(instances: readonly Instance[], id = 'memory'): SourceAdapter {
  const byId = new Map(instances.map((i) => [i.id, i]));
  return { id, handles: (x) => byId.has(x), get: (x) => byId.get(x) };
}

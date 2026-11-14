/*
 * mural-engine/core · el núcleo PURO (sin React, sin DOM, sin red). Todo lo que decide el motor se puede probar
 * en Node y correr en un servidor (publicar, SSR) igual que en el navegador.
 */
import { corePackage } from './builtins.js';
import { Registry } from './registry.js';

export * from './types.js';
export * from './refs.js';
export * from './ids.js';
export * from './registry.js';
export * from './builtins.js';
export * from './parse.js';
export * from './spans.js';
export * from './layout.js';
export * from './access.js';
export * from './hydrate.js';
export * from './publish.js';
export * from './prune.js';
export * from './graph.js';
export * from './views.js';
export * from './input.js';
export * from './rows.js';
export * from './hours.js';

/** Un registro con el paquete del core instalado. Cada app crea el suyo (nada global). */
export function createRegistry(): Registry {
  return new Registry().use(corePackage);
}

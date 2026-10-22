import { defineConfig } from 'tsup';

// Dos entradas: el núcleo puro (sin React ni DOM) y la capa React. React nunca entra en el bundle.
export default defineConfig({
  entry: { 'core/index': 'src/core/index.ts', 'react/index': 'src/react/index.ts' },
  format: ['esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  external: ['react', 'react/jsx-runtime'],
});

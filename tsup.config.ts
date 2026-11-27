import { defineConfig } from 'tsup';

// El núcleo puro (sin React ni DOM), la capa React, y el editor de documento
// (CodeMirror 6). React y CodeMirror nunca entran en el bundle: el editor los
// declara como dependencias y quien lo instala comparte una sola copia.
//
// El CSS del editor se inyecta desde el JS (injectStyle): quien lo instala no
// importa ninguna hoja aparte, igual que cuando lo pinta Vite desde el código.
export default defineConfig({
  entry: {
    'core/index': 'src/core/index.ts',
    'react/index': 'src/react/index.ts',
    'document/index': 'src/document/index.ts',
    'document/syntax': 'src/document/syntax.ts',
    'document/buffer': 'src/document/buffer.ts',
    'document/article/index': 'src/document/article/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  injectStyle: true,
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', /^@codemirror\//, /^@lezer\//],
});

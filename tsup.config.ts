import { defineConfig } from 'tsup';

// El núcleo puro (sin React ni DOM), la capa React, y el editor de documento
// (CodeMirror 6). React y CodeMirror nunca entran en el bundle: el editor los
// declara como dependencias y quien lo instala comparte una sola copia.
//
// El CSS del editor se inyecta desde el JS (injectStyle): quien lo instala no
// importa ninguna hoja aparte, igual que cuando lo pinta Vite desde el código.
// Solo si hay un DOM de verdad: un check con un `document` de mentira (o el
// servidor) carga el módulo sin tocar nada.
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
  injectStyle: (css) => `if (typeof document !== 'undefined' && document.head && typeof document.createElement === 'function') {
    const style = document.createElement('style');
    style.setAttribute('data-mural-engine', '');
    style.textContent = ${css};
    document.head.appendChild(style);
  }`,
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', /^@codemirror\//, /^@lezer\//],
});

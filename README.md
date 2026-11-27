# MuralEngine

**Un solo motor para documentos, murales, dashboards y landings.** El contenido es texto plano con ids
(`[[id|título]]`, ` ^a1b2`); el motor deduce listas y rejillas por contigüidad, resuelve el responsive con el ancho
de cada contenedor y pinta con React. Cada uso es el mismo motor con un preset. Licencia MIT.

Nace del motor de mural de [Idea Maker](https://idea.mural.ink) y es la base de las landings del CMS de Muralink.

**Para quién:** apps de notas / proyectos estilo Notion · Obsidian · Keep que quieran un documento que también sea
lienzo, y CMS que publiquen esos documentos **sin filtrar datos privados**.

```tsx
import { createRegistry, createResolver, memoryAdapter, parse, hydrate, publish, PUBLIC_VIEWER } from 'mural-engine';
import { MuralDoc } from 'mural-engine/react';

const registry = createRegistry();
const resolver = createResolver({ adapters: [memoryAdapter(instances)] });

// Pintar para quien mira (nunca se pinta un título cacheado de algo que no puede ver)
const doc = await hydrate(parse(landing.text, registry), { resolver, viewer: PUBLIC_VIEWER, registry });
<MuralDoc doc={doc} registry={registry} width={390} />;

// Publicar = build con redacción: lo privado no sale (ni su id, ni su título)
const bundle = await publish(landing.id, { resolver, registry, depth: 1 });
```

```
Mi landing
Hola, trabajamos en [[p1|Proyecto abierto]].
![[g1|Galería]]
![[g2|Equipo]]
{{split 60/40}}
- ventaja uno
- ventaja dos
{{col}}
[] reservar ^a1b2
{{end}}
{{private}}
nota interna
{{end}}
```

## Estado: v0 (esqueleto)
- `mural-engine` (core, puro): gramática con ida y vuelta exacta, tramos por contigüidad, layout, kinds con herencia,
  resolver con permisos, hidratación, publicación con redacción, densidad del grafo (planetas), vistas y metadata.
- `mural-engine/react`: `MuralEngine`, `MuralDoc` / `MuralCanvas` / `MuralLanding`, componentes y kinds de ejemplo.
- `mural-engine/document`: **el editor de documento** (CodeMirror 6), la única fuente para Notas y Murales
  (muralink-platform, vía `@muralink/editor`) y para el CMS (muralink-cms). `MarkdownEditor` (caja controlada),
  `DocumentSurface` (un editor por documento: bloques con id, líneas widget pintadas por quien lo monta), barra,
  burbujas, importadores (docx/odt/rtf), en ca/es/en (`lang`). El dialecto: [docs/document/MARKDOWN.md](docs/document/MARKDOWN.md).
- `mural-engine/document/syntax`: el dialecto como cadenas (sin DOM, sin React): enlaces `mural:`, sellos, bloques.
- `mural-engine/document/buffer`: el puente elementos ⇄ un texto con ids de bloque (genérico; dónde cae un
  elemento nuevo lo decide quien lo usa con `place`).
- `mural-engine/document/article`: **el editor de artículos** — página tipo Word (A4, 12 pt, márgenes, zoom) sobre
  la misma superficie, con la **biblioteca** al lado: cada módulo y sus widgets `fit: "flow"`. Clic = insertar en el
  cursor, arrastrar = soltar entre bloques, `/` en una línea vacía = buscar. `<ArticleEditor value onChange library />`
  o `mountArticleEditor(dom, props)`.
- Sin arrastre ni lienzo absoluto pintado en el motor todavía. Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
  (incluye el modelo de amenazas y las decisiones abiertas).

```bash
npm install && npm run check     # tipos, tests del núcleo, checks del editor, build
npm run demo                     # el editor de artículos solo, en http://localhost:5480
```

Instalarlo desde otro repo: `"mural-engine": "github:encarbassot/MuralEngine#<commit>"` (`prepare` construye `dist`).
En el workspace ML, Vite lee el código de `ML/lib/MuralEngine/src` directamente (alias), así que un cambio aquí se
ve en Notas, Murales y el CMS al instante; el build de producción usa la versión fijada en el lockfile.

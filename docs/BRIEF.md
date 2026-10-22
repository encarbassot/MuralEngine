Eres el arquitecto de **MuralEngine**, una librería React open source (MIT) que nace del motor de mural de la app Idea Maker. Tu trabajo: diseñar su arquitectura y dejar un esqueleto de repo que compile y tenga tests. Escribe todo (docs, comentarios) en español; el código (identificadores) en inglés.

## Repo
- Remoto: https://github.com/encarbassot/MuralEngine (está VACÍO).
- Clónalo en `/Users/eloifabrega/Documents/CODE/MuralEngine`. Rama `main`.
- Commits locales con la línea `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **NO hagas push** ni toques GitHub más allá del clone. **NO modifiques** `/Users/eloifabrega/Documents/CODE/idea maker` (solo lectura).
- Guarda este mismo brief, tal cual, en `docs/BRIEF.md` del repo.

## Contexto que debes leer primero (solo lectura)
En `/Users/eloifabrega/Documents/CODE/idea maker`:
- `CLAUDE.md` (busca las reglas «Mural», «Mural Engine», «Mural documento», «UNA lista», «Todo elemento de lista está hidratado», «Cabecera integrada», «Tareas recientes… soltar entre filas»).
- `ARQUITECTURA.md` §1 (hidratar/deshidratar), §4 (ids de línea pendientes), §6 (forma preset/documento), §12 (metadata de instancia), §13 (contrato de paquete, manifest.json).
- `GUIA.md`, `RELACIONES.md` (matriz padre × hija de representaciones), `docs/conceptos/*.md`.
- Código: `packages/14-mural/` (README, `src/layout.js`, `src/Mural.jsx`, `src/engine/*`), `packages/03-text-engine/src/{rows.js,blocks.js,lists.js,model.js}`.
También mira por encima `/Users/eloifabrega/Documents/CODE/muralink-cms` (README, CLAUDE.md, `sites/`, `kernel/`, `protocol/`): es el hosting/CMS de Muralink donde se publicarán landings hechas con este motor.
No copies código tal cual: extrae los conceptos y rediseña limpio para una librería pública.

## Visión (decidida con el usuario)
**Un solo motor** para dashboards, documentos, detalles de instancia, landings y CMS. Cada uso = el mismo motor con un **preset**. `<MuralDoc>` es solo un wrapper con preset sobre el núcleo:
```jsx
<MuralDoc>            // preset "document"
  <MuralEngine {...}> // contexto + núcleo
    …
  </MuralEngine>
</MuralDoc>
```

1. **Datos ≠ vistas.** Los datos son un árbol de instancias (cada instancia: id, tipos, texto/campos, hijas por referencia `[[id|título]]`). Una **vista** es una forma de representar instancias. Lo clave es la **matriz de mapeo vista × tipo**: qué campos de un tipo necesita cada vista (la vista documento no necesita los datos específicos de un tipo «vehículo»; la vista «vehículo» sí). Cada vista declara su **script de recorrido/filtrado** (DFS, BFS, consulta, «los planetas»…).
2. **Dos vistas base intercambiables en vivo**: **proyecto/mural** (lienzo: `isAbsolute`, `x`, `y`, índice en el mural) y **documento** (columna en orden). Lo propio de cada vista (posición, orden, escala, plegado, estado flotante) es **metadata de vista por instancia y por padre**, nunca contenido. Cambiar de vista no destruye nada. Los módulos/paquetes pueden declarar sus propias vistas.
3. **Gramática del documento, 3 niveles**:
   - Átomo: línea de texto · casilla · viñeta · referencia · imagen · widget · celda.
   - Tramo (SE DEDUCE, no se guarda): átomos seguidos de la misma familia → `List`; celdas seguidas → `Strip` si cabe en 1 fila (scroll horizontal) o `Grid` si son 2+. Regla: **contigüidad = agrupación**; un componente entre dos líneas de una rejilla la corta en dos. Escala del tramo S·M·L (L = 3 columnas en móvil, por defecto).
   - Contenedor (SE GUARDA, explícito, anidable): `split` (p. ej. 60/40), `stack`, `card`; cada uno resuelve su responsive con SU ancho, no con el de la pantalla.
4. **Ids de línea estables** (estilo block-ref de Obsidian, p. ej. sufijo oculto ` ^a1b2`): base de la metadata por línea, de la promoción a instancia y del arrastre.
5. **El título es la fila 0** (fija); Enter/↓ baja a la fila 1, ↑ vuelve. La cabecera no es una zona aparte: lo que aportan los módulos son **filas virtuales** (no se guardan en el texto; posición por defecto tras el título; si el usuario las mueve, su sitio va a metadata).
6. **Input que escala**: el mismo editor a 3 escalas: línea → área → documento (Enter, pegar, longitud). Nunca baja solo. **Recursión**: sangrar bajo una línea = escribir el contenido de esa línea como instancia hija (la línea pasa a referencia y lo sangrado vive en el texto de la hija), sin salir del padre.
7. **Tipos de lista**: `list:todo` (casillas = tareas sin fecha obligatoria), `list:ideas`, `list:shopping`… Cada tipo de lista declara sus **estados de presentación**: `block` (fila del documento) ↔ `floating` (capa absoluta: p. ej. ideas minimizadas como bolas flotantes en la pantalla de SU instancia, con posición en metadata).
8. **Jerarquía de kinds de nodo con herencia**: hay un **core** del que todo mama y subtipos de subtipos (p. ej. `MuralRow` extiende `MuralTextLine`, que extiende otro). Diseña un **registro de kinds** con `extends` (herencia de comportamiento: parse, serialize, render por vista, verbos, cómo se crea, celda en rejilla) resuelto por composición, no por clases de React. Componentes públicos: `MuralEngine` (contexto), `MuralDoc`, `MuralRow`, `MuralList`, `MuralLine`, `MuralGrid`, `MuralCell`, `MuralSplit`… y hooks (`useMural`, `useNode`…).
9. **Grafo con densidad**: todo es un árbol (con multi-padre), pero se detectan **planetas** (instancias con muchos subnodos) → **lunas** → **satélites** → hojas. Función pura de detección; un dashboard principal muestra planetas + instancias fijadas a mano + widgets.
10. **Publicación / CMS / landing**: una landing es una instancia de tipo `landing` cuya vista por defecto es documento; el CMS del hosting es este mismo motor en modo documento. En un documento el autor marca **partes públicas y privadas** (visibilidad por fila/subárbol); no todo lo de la instancia tiene que salir.
11. **Hidratación / deshidratación y acceso a datos — CUIDAR AL MÁXIMO**:
    - Deshidratar = texto plano con ids (lo que viaja y se guarda). Hidratar = resolver referencias a objetos vivos.
    - La hidratación pasa por un **resolver con capacidades/permisos** (quién mira: autor, cuenta, público anónimo). Una referencia a algo privado o a datos externos no públicos **nunca** se resuelve para quien no tiene acceso, y en la publicación se **redacta** (ni título cacheado, ni id si hace falta) antes de salir del dispositivo/servidor. Publicar = paso de build con redacción (como generar un sitio estático), no un filtro en el cliente.
    - Fuentes externas (paquetes/adaptadores de servicios externos) se resuelven por adaptadores declarados con su política de acceso; el núcleo nunca hace fetch por su cuenta.
    - Escribe un **modelo de amenazas** corto: fugas por título cacheado, por referencias transitivas, por metadata, por SSR, por caché.
12. **Paquetes**: un paquete registra kinds, vistas, tipos de lista, verbos y adaptadores por un manifiesto; el core no conoce a nadie. Inspírate en el `manifest.json` de ARQUITECTURA §13.

## Entregables en el repo
1. `docs/BRIEF.md` (este texto).
2. `docs/ARCHITECTURE.md`: modelo de datos; gramática y serialización (markdown + marcas `{{…}}` + ids de línea, con ejemplos ida y vuelta); pipeline parse → filas → tramos → layout → render; registro de kinds con herencia (con un ejemplo de 3 niveles); vistas y metadata de vista; matriz vista × tipo; estrategias de recorrido; contenedores y responsive; escalas del input y recursión por sangría; tipos de lista y estados block/floating; planetas/lunas; hidratación con resolver de capacidades, redacción y modelo de amenazas; API de paquetes; capas de la librería (core puro sin React ↔ react ↔ presets); lo que se queda FUERA de la v0; **decisiones abiertas** numeradas con tu recomendación.
3. Esqueleto: TypeScript, `package.json` (librería, ESM, React como peerDependency), Vite en modo librería o tsup, vitest. `src/core/` PURO (sin React ni DOM) con: parse/serialize con ida y vuelta, inferencia de tramos (List/Strip/Grid por contigüidad), registro de kinds con `extends`, `dehydrate`/`hydrate` con un resolver de capacidades y `redact` para publicar, detección de planetas. `src/react/` fino: `MuralEngine` (contexto), `MuralDoc` (preset) y 2–3 kinds de ejemplo. Tests que cubran: ida y vuelta texto ↔ filas, contigüidad (componente entre dos rejillas = dos rejillas), herencia de kinds, y **que una referencia privada no sale en lo publicado** (ni su título cacheado).
4. `README.md` corto: qué es, para quién, ejemplo mínimo, estado v0.
`npm install && npm test && npm run build` deben pasar. Haz commits pequeños y con sentido.

## Informe final (en tu respuesta)
Máx. ~40 líneas: qué has creado (rutas), resultado de test/build, las 5 decisiones de diseño más importantes que tomaste y por qué, y las decisiones abiertas que necesitan al usuario.

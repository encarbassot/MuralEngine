# MuralEngine · arquitectura (v0)

> Un solo motor para documentos, murales, dashboards, detalles de instancia, landings y CMS. Cada uso es el mismo
> motor con un **preset**. Nace del motor de mural de Idea Maker (`@im/mural` + `@im/text-engine`), rediseñado como
> librería pública: núcleo puro + capa React fina + presets.

Índice: [1 Modelo de datos](#1-modelo-de-datos) · [2 Gramática](#2-gramática-y-serialización) · [3 Pipeline](#3-pipeline) ·
[4 Kinds](#4-registro-de-kinds-con-herencia) · [5 Vistas](#5-vistas-y-metadata-de-vista) · [6 Matriz vista × tipo](#6-matriz-vista--tipo) ·
[7 Recorridos](#7-estrategias-de-recorrido) · [8 Contenedores](#8-contenedores-y-responsive) · [9 Input](#9-input-que-escala-y-recursión-por-sangría) ·
[10 Filas](#10-el-título-es-la-fila-0-y-las-filas-virtuales) · [11 Tipos de lista](#11-tipos-de-lista-y-presentación-blockfloating) ·
[12 Densidad](#12-planetas-lunas-satélites) · [13 Hidratación](#13-hidratación-acceso-y-publicación) · [14 Amenazas](#14-modelo-de-amenazas) ·
[15 Paquetes](#15-api-de-paquetes) · [16 Capas](#16-capas-de-la-librería) · [17 Fuera de la v0](#17-fuera-de-la-v0) · [18 Decisiones abiertas](#18-decisiones-abiertas)

---

## 1. Modelo de datos

**Datos ≠ vistas.** Los datos son un grafo de instancias (árbol con multi-padre); una vista es una forma de pintarlas.

```ts
interface Instance {
  id: string;
  types: string[];                 // el primero manda
  text: string;                    // línea 0 = título; el resto = documento. Hijas = referencias [[id|título]]
  fields?: Record<string, unknown>; // campos de un paquete (vehicle, product…)
  visibility?: 'private' | 'account' | 'public'; // falta = private (fail-closed)
  owner?: string;                  // cuenta dueña
}
```

Tres capas de información, nunca mezcladas:

| Qué | Dónde vive | Ejemplo |
|---|---|---|
| **Contenido** | `text` (+ `fields`) | líneas, referencias, contenedores, ids de línea |
| **Metadata de vista** | registro aparte, clave `vista \| padre \| hija` | posición en el mural, escala de un tramo, plegado, `floating` |
| **Deducido** | nunca se guarda | tramos (List / Strip / Grid), layout, densidad |

El **orden es contenido** (lo que dice el texto); la posición en un lienzo es **metadata**. Por eso cambiar de vista
documento ↔ mural no destruye nada: cada vista lee sus propias claves de metadata.

## 2. Gramática y serialización

Tres niveles:

1. **Átomo** = una línea: `text` · `blank` · `heading` · `check` · `bullet` · `number` · `ref` · `cell` · `image` · `widget`
   (más los que traigan los paquetes).
2. **Tramo** = SE DEDUCE: átomos seguidos de la misma familia → `List`; celdas seguidas → `Strip` o `Grid`. No se guarda.
3. **Contenedor** = SE GUARDA, explícito y anidable: `split`, `stack`, `card`, `private` (+ paquetes).

### Sintaxis

```
Título de la instancia                  ← fila 0 (nunca lleva id)
Texto con una [[n1|referencia]] dentro  ← text (referencia en línea)
# Sección                               ← heading
[] casilla ^a1b2                        ← check, con id de línea estable
[x] hecha                               ← check
- viñeta  /  1. número                  ← bullet / number
[[n2|Cliente]]                          ← ref: una instancia en su línea (familia `instance`)
[] [[n3|Tarea]]                         ← una casilla cuyo elemento es una instancia
![[n4|Foto]]                            ← cell: la instancia como CUADRADO (embed estilo Obsidian)
![alt](https://…/i.png)                 ← image
{{widget:inbox}}                        ← widget (datos vivos de un módulo)
{{split 60/40}}                         ← contenedor con columnas
izquierda
{{col}}
derecha
{{end}}
{{private}}                             ← sección que nunca se publica
nota interna
{{end}}
```

Reglas:
- **Ids de línea** = sufijo ` ^abcd` (4–12 `[a-z0-9]`, estilo block-ref de Obsidian). Una línea sin sufijo recibe un
  id **efímero** al parsear que no se escribe al serializar: un texto escrito a mano vuelve idéntico. `persistIds()`
  los hace permanentes justo cuando hacen falta (colgar metadata, arrastrar, promover). Con ids estables se cierra
  la deuda de ARQUITECTURA §4 de Idea Maker (fecha de entrada de líneas sueltas).
- **Sangría literal**: se guarda la cadena tal cual (`indent`) y se reescribe idéntica.
- Una marca `{{…}}` que no es un contenedor ni un widget registrado es **texto** (nunca se pierde una línea).
- Un contenedor sin `{{end}}` se cierra solo y lo recuerda (`closed: false`): no se inventa el cierre.

### Ida y vuelta (probado en `test/grammar.test.ts`)

```
parse  →  { title: 'T', nodes: [ check#a1b2 'uno' (persisted), check#e001 'dos' (efímero) ] }
'T\n[] uno ^a1b2\n[] dos'   →   serialize   →   'T\n[] uno ^a1b2\n[] dos'          (exacto)
persistIds  →  'T\n[] uno ^a1b2\n[] dos ^e001'   →   parse → serialize  →  idéntico
'T\n{{split}}\nsin cierre'  →  serialize  →  idéntico (no añade {{end}})
'[ ] con espacio' / '* otra' / '3) tercero'  →  se conserva el marcador original
```

Diferencias con Idea Maker, a propósito: la fila-rejilla `{{grid}}…{{gridend}}` desaparece (las celdas `![[…]]`
seguidas YA son una rejilla por contigüidad); `{{slot}}/{{noslot}}` no es contenido (es UI); los ids de bloque dejan
de ser aleatorios por render.

## 3. Pipeline

```
 texto ──parse──► Doc ──hydrate(resolver, viewer)──► HydratedDoc
                   │                                     │
                   └──────────── inferSpans ◄────────────┘
                                     │  (contigüidad = agrupación; contenedores = frontera)
                                     ▼
                                  Span[] ──layoutSpans({ width, meta })──► Laid[] ──render (React)──► DOM / HTML (SSR)
                                                (cada contenedor con SU ancho)
 publicar:  rootId ──publish(resolver, PUBLIC)──► prunePrivate ► BFS por refs permitidas ► redact ► bundle estático
```

Todo hasta `Laid[]` es core puro (Node, navegador, worker, build). El render solo pinta lo ya decidido.

## 4. Registro de kinds con herencia

Un **kind** describe un tipo de nodo. Herencia por **composición** (no clases de React):

```
node (abstracto)
├─ line (abstracto) ─ text · blank · heading · image · ref ─ cell
│                   └ listItem (abstracto) ─ check · bullet · number ─ (paquete) shopping.product
├─ widget
└─ container (abstracto) ─ stack · card · split · col · private
```

```ts
registry.use({ name: 'shopping', kinds: [{
  name: 'shopping.product',
  extends: 'check',                                     // node → line → listItem → check → shopping.product
  verbs: [{ id: 'provider', label: 'Proveedor' }, { id: 'toggle', label: 'Al carro' }],
  serialize: (a, inherited) => inherited!(a) /* «super» */,
  render: { document: ProductRow },                    // opcional: si falta, se pinta como su ancestro (check)
}] });
registry.kind('shopping.product').chain // ['node','line','listItem','check','shopping.product']
```

Reglas de resolución (raíz → hijo, gana el hijo):

| Propiedad | Herencia |
|---|---|
| `node`, `family`, `cell`, `separator`, `publish` | escalar: el más cercano que la **define** (también `null`: `cell` anula la `family` de `ref`) |
| `serialize` | la del hijo recibe la del padre como `inherited` |
| `verbs` | se suman por `id`; el hijo sustituye el del mismo id |
| `render` | se suma por vista; el hijo sustituye la de su vista |
| `match`, `priority`, `abstract`, `create` | **propias**: un subtipo no secuestra la sintaxis de su padre ni duplica sus entradas de «crear» |

Las colisiones de nombre y los ciclos **fallan** (nada se pisa en silencio). La capa React busca el componente
recorriendo la cadena de abajo arriba (`rendererFor`).

## 5. Vistas y metadata de vista

Dos vistas base intercambiables en vivo:
- **document**: columna en el orden del texto.
- **mural** (proyecto): lienzo; cada hija fluye por `index` o es absoluta (`isAbsolute`, `x`, `y`).

Metadata de vista (`ViewMeta`): `index · isAbsolute · x · y · scale · rows · collapsed · presentation · after`, con clave
`metaKey(vista, padre, hija)` donde *hija* es un id de línea, de tramo (`cells:<id del primer átomo>`) o de instancia.
Es **por instancia y por padre**: la misma instancia puede estar en dos padres con dos posiciones. Se guarda donde
vive su instancia (como `instance-meta` de Idea Maker §12). `arrange(view, parent, keys, store)` da `{ flow, absolute }`.

## 6. Matriz vista × tipo

Cada vista declara `needs: { [tipo | '*']: campos[] | '*' }`. `fieldsFor(view, types)` es la unión; `project(inst, view)`
entrega **solo** esos campos. La vista documento no recibe `vehicle`; la vista «vehículo» sí. Tres usos: rendimiento
(no se cargan datos que no se pintan), contrato para paquetes (qué necesita cada vista) y **lista blanca de publicación**
(`publish({ fields: (i) => fieldsFor(landingView, i.types) })`).

## 7. Estrategias de recorrido

`traverse(view, { root, childrenOf, all })` con `view.traverse`:
`self` (detalle) · `children` · `dfs` / `bfs` (con `depth`) · `query` (`where(inst)`) · `planets` (densidad + fijados).
Todas a prueba de ciclos y multi-padre (`graph.ts`). `graphOf(instances)` saca las aristas del texto.

## 8. Contenedores y responsive

Un contenedor resuelve su responsive con **su ancho**, no con el de la pantalla:
- `split a/b/…`: anchos por proporción; si una columna queda por debajo de `minColumnPx` (240), se **apila**.
- `card`: resta su relleno y pasa el ancho interior.
- `stack`, `col`, `private`: pasan el ancho tal cual.
- Celdas: columnas por la **escala** del tramo (S · M · L, de serie L) con una regla `target/min/max` de lado de celda:
  a 390 px de móvil (358 útiles) L = 3 columnas, M = 4, S = 5. `n ≤ cols` → **Strip**; `n > cols` → **Grid**;
  `rows: 1` en la metadata fuerza tira con scroll horizontal.

Contigüidad: dos rejillas con un párrafo en medio son **dos** tramos; un contenedor es frontera (un tramo nunca cruza
su marca); una línea vacía corta una lista.

## 9. Input que escala y recursión por sangría

El mismo editor a tres escalas: **línea → área → documento**. Sube con Enter, al pegar varias líneas o al crecer
(`scaleFor`, umbrales configurables); **nunca baja solo** (`nextScale`). Solo cambian las herramientas visibles.

**Recursión**: sangrar bajo una línea = escribir el contenido de esa línea como instancia hija, sin salir del padre.
`promoteIndented(parentText, lineId, childId)`:

```
Padre                         Padre                          Viaje a Roma        (texto de la hija)
- Viaje a Roma ^ln01    ──►   - [[roma|Viaje a Roma]] ^ln01  [] billetes
  [] billetes                 - otra                         [] hotel
  [] hotel                                                     detalle
    detalle
- otra
```

El id de línea se conserva: la metadata de esa fila sigue valiendo después de promover.

## 10. El título es la fila 0 y las filas virtuales

El título es la fila 0, fija; Enter / ↓ bajan a la fila 1, ↑ vuelve (`moveFocus`). No hay «cabecera» como zona aparte:
lo que aportan los módulos (cronómetro, precio, «3/7 en el carro») son **filas virtuales** (`virtualRows` del
paquete): no se guardan en el texto, van por defecto tras el título y, si el usuario las mueve, su sitio va a la
metadata (`after: <id de línea>`). Si su ancla desaparece vuelven arriba (`orderRows`); nunca se pierden.

## 11. Tipos de lista y presentación block/floating

Un tipo de lista (`list:todo`, `list:ideas`, `list:shopping`…) declara `itemKind` y sus **estados de presentación**:
- `block`: el tramo es una fila del documento.
- `floating`: capa absoluta sobre la pantalla de **su** instancia (p. ej. ideas minimizadas como bolas), con posición
  en la metadata de vista (`presentation: 'floating'`, `x`, `y`).

El tipo de lista de un tramo lo da, en v0, el tipo de la instancia dueña (decisión abierta 7). `list:todo` = casillas
que son tareas sin fecha obligatoria.

## 12. Planetas, lunas, satélites

Estructural, no un tipo. `classifyDensity(ids, childrenOf, { planet: 20, moon: 5 })` cuenta **descendientes distintos**
(multi-padre y ciclos no cuentan dos veces): planeta ≥ 20 · luna ≥ 5 · satélite ≥ 1 · hoja. Cada nodo dice alrededor
de qué cuerpos **orbita** (el primer ancestro de rango mayor en cada rama). `dashboardIds` = planetas (de mayor a
menor) + fijados a mano; los widgets los pone la vista.

## 13. Hidratación, acceso y publicación

- **Deshidratado** = texto plano con ids (lo que viaja y se guarda). El título en `[[id|título]]` es **caché**.
- **Hidratado** = el Doc con cada referencia resuelta **para un lector** (`Viewer { role: author | account | public,
  accountId, caps }`).

### Resolver con capacidades (`access.ts`)

```ts
const resolver = createResolver({ adapters: [memoryAdapter(local), githubAdapter], policy: defaultPolicy });
```
- **Fail-closed**: sin visibilidad = privado; sin adaptador = no disponible; adaptador que lanza = no disponible.
- **Doble llave**: política global **y** la del adaptador; un adaptador puede exigir una capacidad (`requires`).
- **Sin oráculo**: para quien no es autor, «no existe» y «sin permiso» son la misma respuesta.
- **El core nunca hace fetch**: las fuentes externas son adaptadores declarados por paquetes; reciben al lector.
- **Sin caché compartida**: memoriza dentro de una llamada y para un solo lector.

Política por defecto: el dueño lo lee todo; `public` cualquiera; `account` las cuentas con `read:<owner>`; `private` solo el dueño.

### hydrate / dehydrate

`hydrate(doc, { resolver, viewer, registry })`. Para el autor: títulos vivos y el motivo de lo que falta (enlace roto
vs sin permiso), y `dehydrate()` refresca la caché. Para **cualquier otro**: se podan las secciones que no se publican,
cada token se reescribe (permitido → título vivo; no disponible → fuera, sin id ni título) y el resultado es `lossy`
(no se puede deshidratar ni guardar encima). La capa React **nunca** pinta un título cacheado: sin hidratar, una
referencia no muestra título.

### Publicar = build con redacción (`publish.ts`)

```
publish(rootId, { resolver, registry, viewer = PUBLIC, depth = 1, fields })
  1. la raíz tiene que ser legible por el lector (si no, error)
  2. prunePrivate: fuera {{private}} y los kinds publish:'drop' (widgets con datos vivos)
  3. BFS por referencias PERMITIDAS del doc podado, hasta depth
  4. redact cada doc con el bundle cerrado:
       ref en bloque a algo no publicable           → la línea entera fuera
       ref en línea / en el título no publicable     → el token fuera (ni id ni título)
       publicable dentro del bundle                  → [[id|título VIVO]]
       publicable fuera del bundle (> depth)         → solo el título, sin id
  5. campos: solo la lista blanca; metadata: ninguna
  → { rootId, instances: { id: { id, types, text, fields } }, report }
```

Es un paso de **build** (como generar un sitio estático): corre en el dispositivo del autor o en el servidor del
hosting, y lo que sale ya está redactado. El CMS sirve el bundle, no filtra. `findLeaks(bundle, prohibidos)` es la red
de seguridad para CI y para el hosting.

## 14. Modelo de amenazas

| Vector | Riesgo | Mitigación en v0 |
|---|---|---|
| **Título cacheado** | `[[id|Salario de Marta]]` lleva el dato sensible dentro del texto del padre público | `redact` reescribe todo token: vivo si es publicable, fuera si no. El hidratado de no-autor tampoco lo lleva. Test. |
| **Referencias transitivas** | público → público → privado; o una ref solo dentro de `{{private}}` que arrastra su instancia | BFS sobre el doc **podado** y por refs permitidas; cada instancia del bundle se redacta igual. Test (lo encontró: `pub-3`). |
| **Ids** | un id revela existencia o correlaciona | refs no publicables pierden el id; sin oráculo missing/denied; `stripLineIds` opcional. |
| **Metadata** | posiciones, plegados, fijados revelan estructura o nombres de hijas privadas | el bundle no lleva metadata; en v0.1 solo metadata de claves que estén en el bundle (lista blanca). |
| **Widgets** | `{{widget:inbox}}` pinta datos vivos (tareas) en una página pública | kind `widget` con `publish: 'drop'`; un widget publicable lo declara su paquete y exporta datos estáticos. |
| **Campos** | `fields` con teléfonos, importes | lista blanca por instancia (matriz vista × tipo); por defecto ninguno. Test. |
| **SSR** | renderizar en servidor un Doc del autor para un público | el SSR solo recibe `HydratedDoc` del lector o el bundle; los renderers nunca leen la caché. Test SSR. |
| **Caché (CDN, memo)** | una respuesta del autor servida a un público | resolver sin caché entre lectores; el bundle es estático y solo existe la versión pública; claves de caché por rol en el hosting. |
| **Fuentes externas** | un adaptador usa el token del autor para servir a un público | el adaptador recibe al lector; `requires` + política propia; el core no hace fetch. Test. |
| **Fallos** | un adaptador caído devuelve datos parciales o lanza | fail-closed: no disponible; `decide` que lanza = `drop`. |
| **Texto libre** | el autor escribe el nombre a mano fuera de una ref | fuera del alcance: solo se redacta lo estructurado. El editor debe avisar al marcar público. |

## 15. API de paquetes

Un paquete registra kinds, vistas, tipos de lista, filas virtuales y adaptadores por un manifiesto; el core no conoce
a nadie (los builtins son `corePackage`, instalado igual que los demás):

```ts
interface MuralPackage {
  name: string; version?: string;
  kinds?: KindDef[];            // con extends
  views?: ViewDef[];            // con needs (matriz) y traverse
  listTypes?: ListTypeDef[];    // list:shopping…
  virtualRows?: VirtualRowDef[];// filas de cabecera
  adapters?: SourceAdapter[];   // fuentes externas con su política
}
const registry = createRegistry().use(shopping).use(vehicles);
```

Equivale al `manifest.json` de Idea Maker (§13) con dos cambios: es **datos + funciones** (no hay `if (type)` en el
core) y los datos de un paquete siguen siendo **campos de la instancia** (un paquete no crea almacenes). En v0.1:
`manifest.json` serializable + `sources` por entorno (web, server, build), para que el hosting cargue solo lo de build.

## 16. Capas de la librería

```
mural-engine/core    PURO (TS, sin React ni DOM ni red): parse, spans, layout, kinds, access, hydrate, publish,
                     graph, views, input, rows. Test de pureza en CI.
mural-engine/react   fina: MuralEngine (contexto), MuralBody/Row/List/Grid/Cell/Split, kinds de ejemplo
                     (MuralLine, MuralCheck, MuralRefCard, MuralImage, MuralWidget), hooks useMural, useNode,
                     useInstanceRef. React es peerDependency.
presets              MuralDoc (document) · MuralCanvas (mural) · MuralLanding (landing): el MISMO motor con
                     otra configuración. <MuralDoc><MuralEngine …/></MuralDoc> o <MuralDoc doc={h}/>.
```

## 17. Fuera de la v0

Editor (teclado, selección, escalas en la UI), arrastrar y soltar, la vista mural absoluta pintada (la matemática
`arrange` sí está), presentación `floating`, filas virtuales pintadas, medir el ancho con ResizeObserver (hoy prop
`width`), markdown en línea (negrita, enlaces `[t](url)` como átomo), sincronización (es del host), integración con el
CMS de Muralink (bundle → `/_content/…`), estilos/temas, accesibilidad completa, i18n, virtualización de listas largas.

## 18. Decisiones abiertas

1. **Celda = `![[id|título]]`** (embed estilo Obsidian) en vez de `{{grid}}…{{gridend}}`. *Recomiendo* `![[…]]`: la
   rejilla sale de la contigüidad y no hay marcas de cierre que se coman listas. Hace falta un migrador desde Idea Maker.
2. **Strip vs Grid por defecto**: hoy `n ≤ cols` → Strip y `n > cols` → Grid; la tira con scroll es opt-in (`rows: 1`).
   *Recomiendo* así en documento; en Inicio/escritorio, el preset puede invertirlo.
3. **¿Una línea vacía corta una lista?** Hoy sí (contigüidad literal). *Recomiendo* sí, y que el editor no deje líneas
   vacías dentro de una lista sin querer.
4. **Visibilidad por fila**: v0 solo `{{private}}…{{end}}` (también para una sola línea) + visibilidad por instancia.
   *Recomiendo* no añadir un marcador por línea hasta ver uso real (más superficie de error).
5. **Por defecto, todo privado**: una referencia a una instancia sin `visibility: public` no sale. *Recomiendo*
   mantenerlo y que el CMS ofrezca «hacer pública» al publicar.
6. **Ids de línea en lo publicado**: hoy se quedan (anclas `#ln01`, metadata pública). *Recomiendo* quedarse; son
   aleatorios y lo privado ya se va con su línea.
7. **Dónde vive el tipo de lista de un tramo**: el tipo de la instancia dueña, con override por tramo en metadata.
   *Recomiendo* eso; ¿o el tipo de lista debe ir en el texto (`{{list:shopping}}` como contenedor)?
8. **Umbrales de densidad**: absolutos (20 / 5). *Recomiendo* absolutos ajustables por el usuario y, más adelante,
   percentiles de su propio grafo.
9. **Sintaxis de referencia vs Muralink** (`[etiqueta](mural:kind/id)`): *recomiendo* `[[id|título]]` en el motor y un
   adaptador de conversión en el borde.
10. **Escape de líneas literales** (una línea que empiece por `{{` o acabe en ` ^abcd`): *recomiendo* prefijo `\` en v0.1.
11. **Espacio de nombres obligatorio** para kinds de paquete (`shopping.product`): hoy es convención; *recomiendo*
    hacerlo obligatorio en v0.1 (las colisiones ya fallan).
12. **Sangría dentro de una lista**: hoy la sangría no anida tramos (solo se pinta y sirve para promover). ¿Lo sangrado
    bajo un elemento debe verse como hijo en línea antes de promoverlo? *Recomiendo* sí, como `inline` desplegable.
13. **Dónde viven los componentes React de un kind**: en `kind.render[vista]` (opaco para el core). *Recomiendo*
    mantenerlo (una sola declaración por kind) frente a un registro React aparte.
14. **Nombre y casa del paquete**: `mural-engine` (repo propio) vs `@muralink/mural`. Lo decide el usuario.

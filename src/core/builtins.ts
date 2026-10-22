/*
 * El paquete del core: los kinds de los que todo mama. Se instala como cualquier otro paquete.
 *
 *   node (abstracto)
 *   ├─ line (abstracto) ─ text · blank · heading · image · ref ─ cell
 *   │                   └ listItem (abstracto) ─ check · bullet · number
 *   ├─ widget
 *   └─ container (abstracto) ─ stack · card · split (separador `col`) · col · private (no se publica)
 */
import { parseRef } from './refs.js';
import type { KindDef, ListTypeDef, MuralPackage } from './registry.js';
import type { ViewDef } from './views.js';

const CHECK = /^\[( |x|X)?\] /;
const BULLET = /^([-+*•]) /;
const NUMBER = /^(\d{1,3})([.)]) /;
const HEADING = /^(#{1,6}) /;
const IMAGE = /^!\[([^\]\n]*)\]\((\S+?)\)$/;
const CELL = /^!(\[\[[^\]\n]+\]\])$/;
const WIDGET = /^\{\{widget:([\w.:-]+)\}\}$/;

export const coreKinds: KindDef[] = [
  { name: 'node', abstract: true, node: 'atom' },
  { name: 'line', extends: 'node', abstract: true },
  { name: 'text', extends: 'line', priority: -1000, match: (body) => ({ content: body }), create: [{ via: 'type', label: 'Texto' }] },
  { name: 'blank', extends: 'line', priority: 1000, match: (body) => (body === '' ? { content: '' } : null) },
  {
    name: 'heading', extends: 'line', priority: 10,
    match: (b) => { const m = HEADING.exec(b); return m ? { content: b.slice(m[0].length), data: { level: m[1]!.length } } : null; },
    serialize: (a) => '#'.repeat(Number(a.data.level ?? 1)) + ' ' + a.content,
  },
  {
    name: 'image', extends: 'line', priority: 20,
    match: (b) => { const m = IMAGE.exec(b); return m ? { content: b, data: { alt: m[1], url: m[2] } } : null; },
  },
  {
    // Una instancia sola en su línea. Familia `instance`: varias seguidas son una lista de instancias.
    name: 'ref', extends: 'line', priority: 15, family: 'instance',
    match: (b) => (parseRef(b) ? { content: b } : null),
    verbs: [{ id: 'open', label: 'Abrir', contexts: ['self', 'item'] }],
  },
  {
    // `![[id|t]]`: la instancia como CUADRADO. Hereda de ref (abrir, hidratar) pero no es lista: es celda.
    name: 'cell', extends: 'ref', priority: 25, family: null, cell: true,
    match: (b) => { const m = CELL.exec(b); return m ? { content: m[1]! } : null; },
    serialize: (a) => '!' + a.content,
    create: [{ via: 'drag' }],
  },
  { name: 'listItem', extends: 'line', abstract: true, verbs: [{ id: 'promote', label: 'A instancia', contexts: ['item'] }] },
  {
    name: 'check', extends: 'listItem', priority: 30, family: 'check',
    match: (b) => { const m = CHECK.exec(b); return m ? { content: b.slice(m[0].length), data: { checked: /x/i.test(m[1] ?? ''), mark: m[0] } } : null; },
    serialize: (a) => {
      const checked = !!a.data.checked;
      const mark = typeof a.data.mark === 'string' && /x/i.test(a.data.mark) === checked ? a.data.mark : checked ? '[x] ' : '[] ';
      return mark + a.content;
    },
    verbs: [{ id: 'toggle', label: 'Marcar', contexts: ['item'], weight: 1 }],
    create: [{ via: 'menu', label: 'Casillas' }],
  },
  {
    name: 'bullet', extends: 'listItem', priority: 30, family: 'bullet',
    match: (b) => { const m = BULLET.exec(b); return m ? { content: b.slice(m[0].length), data: { sym: m[1] } } : null; },
    serialize: (a) => `${String(a.data.sym ?? '-')} ${a.content}`,
  },
  {
    name: 'number', extends: 'listItem', priority: 30, family: 'number',
    match: (b) => { const m = NUMBER.exec(b); return m ? { content: b.slice(m[0].length), data: { n: Number(m[1]), sep: m[2] } } : null; },
    serialize: (a) => `${String(a.data.n ?? 1)}${String(a.data.sep ?? '.')} ${a.content}`,
  },
  {
    // Un widget pinta datos VIVOS de la instancia (Inbox, cronómetro…): por eso no se publica salvo que su kind lo diga.
    name: 'widget', extends: 'node', priority: 40, publish: 'drop',
    match: (b) => { const m = WIDGET.exec(b); return m ? { content: '', data: { widget: m[1] } } : null; },
    serialize: (a) => `{{widget:${String(a.data.widget)}}}`,
    create: [{ via: 'widget' }],
  },
  { name: 'container', extends: 'node', abstract: true, node: 'container' },
  { name: 'stack', extends: 'container' },
  { name: 'card', extends: 'container' },
  { name: 'split', extends: 'container', separator: 'col' },
  { name: 'col', extends: 'container' },
  { name: 'private', extends: 'container', publish: 'drop' },
];

export const coreViews: ViewDef[] = [
  { id: 'document', base: 'document', label: 'Documento', needs: { '*': [] }, traverse: { strategy: 'self' } },
  { id: 'mural', base: 'mural', label: 'Mural', needs: { '*': [] }, traverse: { strategy: 'children' } },
  { id: 'planets', base: 'mural', label: 'Planetas', needs: { '*': [] }, traverse: { strategy: 'planets' } },
];

export const coreListTypes: ListTypeDef[] = [
  { id: 'list:todo', itemKind: 'check', presentations: ['block'], defaultPresentation: 'block', label: 'Tareas' },
  { id: 'list:ideas', itemKind: 'bullet', presentations: ['block', 'floating'], defaultPresentation: 'block', label: 'Ideas' },
];

export const corePackage: MuralPackage = { name: 'mural-engine/core', kinds: coreKinds, views: coreViews, listTypes: coreListTypes };

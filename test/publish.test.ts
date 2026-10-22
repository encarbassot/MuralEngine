import { describe, expect, it } from 'vitest';
import {
  createRegistry, createResolver, dehydrate, findLeaks, hydrate, memoryAdapter, parse, publish, PUBLIC_VIEWER,
  type Instance, type Viewer,
} from '../src/core/index.js';

const reg = createRegistry();
const OWNER = 'acct-eloi';
const AUTHOR: Viewer = { role: 'author', accountId: OWNER };

// Una landing pública que referencia cosas públicas y PRIVADAS (con títulos cacheados sensibles).
const world: Instance[] = [
  {
    id: 'landing', types: ['landing'], owner: OWNER, visibility: 'public',
    text: [
      'Mi estudio [[secret-1|Salario de Marta]]',
      'Bienvenidos. Trabajamos con [[client-x|Cliente Secreto SA]] y con [[pub-1|Proyecto Abierto]].',
      '[[secret-2|Despido de Juan]] ^ln01',
      '[] [[secret-3|Deuda con Hacienda]]',
      '![[pub-2|Galería]]',
      '![[secret-4|Contrato firmado]]',
      '{{widget:inbox}}',
      '{{private}}',
      'Nota interna: subir precios',
      '[[pub-3|Enlace dentro de lo privado]]',
      '{{end}}',
      '[[ghost|Instancia borrada]]',
      '[[ext:gh:repo|Repo privado de GitHub]]',
    ].join('\n'),
  },
  { id: 'secret-1', types: ['note'], owner: OWNER, text: 'Salario de Marta' },
  { id: 'secret-2', types: ['note'], owner: OWNER, visibility: 'private', text: 'Despido de Juan' },
  { id: 'secret-3', types: ['task'], owner: OWNER, text: 'Deuda con Hacienda' },
  { id: 'secret-4', types: ['file'], owner: OWNER, visibility: 'account', text: 'Contrato firmado' },
  { id: 'client-x', types: ['contact'], owner: OWNER, text: 'Cliente Secreto SA', fields: { phone: '+34 600 000 000' } },
  // Pública, pero su caché en la landing estaba vieja: debe salir el título VIVO.
  { id: 'pub-1', types: ['project'], owner: OWNER, visibility: 'public', text: 'Proyecto Abierto (v2)\n[[secret-1|Salario de Marta]]', fields: { budget: 9000, cover: 'c.png' } },
  { id: 'pub-2', types: ['gallery'], owner: OWNER, visibility: 'public', text: 'Galería' },
  { id: 'pub-3', types: ['note'], owner: OWNER, visibility: 'public', text: 'Pública pero dentro de una sección privada' },
];

// Fuente externa: solo se consulta con la capacidad, y su propia política nunca deja leer al público.
const github = {
  id: 'github',
  handles: (id: string) => id.startsWith('ext:gh:'),
  requires: 'read:ext:github',
  get: (id: string): Instance => ({ id, types: ['repo'], text: 'Repo privado de GitHub', visibility: 'public' }),
  policy: { canRead: (_i: Instance, v: Viewer) => v.role !== 'public' },
};

const resolver = createResolver({ adapters: [memoryAdapter(world), github] });

const FORBIDDEN = [
  'secret-1', 'Salario de Marta', 'secret-2', 'Despido de Juan', 'secret-3', 'Deuda con Hacienda', 'secret-4', 'Contrato firmado',
  'client-x', 'Cliente Secreto SA', '+34 600', 'ghost', 'Instancia borrada', 'ext:gh:repo', 'Repo privado', 'Nota interna',
  'pub-3', 'widget:inbox', 'budget',
];

describe('publicar = build con redacción', () => {
  it('una referencia privada no sale en lo publicado: ni id ni título cacheado (en bloque, en línea, en el título)', async () => {
    const bundle = await publish('landing', { resolver, registry: reg, depth: 1 });
    expect(findLeaks(bundle, FORBIDDEN)).toEqual([]);
    expect(Object.keys(bundle.instances).sort()).toEqual(['landing', 'pub-1', 'pub-2']);
    const text = bundle.instances.landing!.text;
    expect(text).toContain('[[pub-1|Proyecto Abierto (v2)]]'); // título vivo, no la caché
    expect(text).toContain('![[pub-2|Galería]]');
    expect(text.split('\n')[0]).toBe('Mi estudio');
    expect(bundle.report.droppedRefs).toBeGreaterThan(0);
  });

  it('la redacción es transitiva: lo privado dentro de una pública también se quita', async () => {
    const bundle = await publish('landing', { resolver, registry: reg, depth: 1 });
    expect(bundle.instances['pub-1']!.text).toBe('Proyecto Abierto (v2)');
  });

  it('más allá de depth: lo público sale como título sin id (no se enlaza a lo que no se publica)', async () => {
    const bundle = await publish('landing', { resolver, registry: reg, depth: 0 });
    expect(Object.keys(bundle.instances)).toEqual(['landing']);
    expect(bundle.instances.landing!.text).toContain('Proyecto Abierto (v2)');
    expect(bundle.instances.landing!.text).not.toContain('pub-1');
    expect(findLeaks(bundle, FORBIDDEN)).toEqual([]);
  });

  it('campos: solo la lista blanca; metadata: ninguna', async () => {
    const bundle = await publish('landing', { resolver, registry: reg, fields: (i) => (i.types.includes('project') ? ['cover'] : []) });
    expect(bundle.instances['pub-1']!.fields).toEqual({ cover: 'c.png' });
  });

  it('una raíz privada no se publica', async () => {
    await expect(publish('secret-1', { resolver, registry: reg })).rejects.toThrow(/no es publicable/);
  });

  it('stripLineIds quita los ^ids', async () => {
    const withIds = await publish('landing', { resolver, registry: reg, depth: 0 });
    const stripped = await publish('landing', { resolver, registry: reg, depth: 0, stripLineIds: true });
    expect(JSON.stringify(withIds)).not.toContain('^ln01'); // la línea de ln01 era privada: fuera con su id
    expect(stripped.instances.landing!.text).not.toMatch(/\^[a-z0-9]{4,}$/m);
  });
});

describe('hidratar con permisos', () => {
  const landing = parse(world[0]!.text, reg);

  it('el autor ve títulos vivos y por qué falta algo; puede deshidratar refrescando la caché', async () => {
    const h = await hydrate(landing, { resolver, viewer: AUTHOR, registry: reg });
    expect(h.lossy).toBe(false);
    expect(h.refs['pub-1']!.title).toBe('Proyecto Abierto (v2)');
    expect(h.refs.ghost).toEqual({ status: 'unavailable', title: null, types: [], reason: 'missing' });
    const text = dehydrate(h, reg);
    expect(text).toContain('[[pub-1|Proyecto Abierto (v2)]]');
    expect(text).toContain('[[ghost|Instancia borrada]]'); // lo roto se conserva para el autor
  });

  it('el público no recibe ni el título cacheado ni el id de lo privado; no hay oráculo missing/denied', async () => {
    const h = await hydrate(landing, { resolver, viewer: PUBLIC_VIEWER, registry: reg });
    const blob = JSON.stringify(h);
    for (const s of ['Nota interna', 'pub-3', 'widget', 'Salario de Marta', 'secret-2', 'Cliente Secreto SA', 'Instancia borrada', 'ghost', 'ext:gh:repo']) expect(blob).not.toContain(s);
    expect(h.lossy).toBe(true);
    expect(() => dehydrate(h, reg)).toThrow(/parcial/);
  });

  it('un adaptador externo exige su capacidad y su política; un adaptador que falla = no disponible', async () => {
    const withCap: Viewer = { role: 'account', accountId: 'acct-other', caps: ['read:ext:github'] };
    expect((await resolver.resolve('ext:gh:repo', withCap)).status).toBe('ok');
    expect((await resolver.resolve('ext:gh:repo', { role: 'account', accountId: 'acct-other' })).status).toBe('unavailable');
    const broken = createResolver({ adapters: [{ id: 'boom', handles: () => true, get: () => { throw new Error('red caída'); } }] });
    expect(await broken.resolve('x', AUTHOR)).toEqual({ status: 'unavailable', reason: 'error' });
  });

  it('visibilidad account: solo cuentas con la capacidad read:<owner>', async () => {
    expect((await resolver.resolve('secret-4', { role: 'account', accountId: 'b' })).status).toBe('unavailable');
    expect((await resolver.resolve('secret-4', { role: 'account', accountId: 'b', caps: [`read:${OWNER}`] })).status).toBe('ok');
    expect((await resolver.resolve('secret-4', { role: 'public', caps: [`read:${OWNER}`] })).status).toBe('unavailable');
  });
});

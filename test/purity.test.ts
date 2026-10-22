import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// El core es PURO: ni React, ni DOM, ni red. Lo que decide el motor corre igual en un build de publicación.
const dir = join(import.meta.dirname, '../src/core');
const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));

describe('src/core es puro', () => {
  it.each(files)('%s', (f) => {
    const src = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(src).not.toMatch(/from ['"]react/);
    expect(src).not.toMatch(/\b(window|document|localStorage|navigator)\./);
    expect(src).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket/);
    expect(src).not.toMatch(/from ['"]\.\.\//);
  });
});

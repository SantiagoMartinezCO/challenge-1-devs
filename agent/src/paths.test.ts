import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { normalizeAbs, toProjectRelative } from './paths';

describe('normalizeAbs', () => {
  it('convierte una ruta estilo MSYS a estilo Windows', () => {
    expect(normalizeAbs('/c/Users/x/proj/src/a.ts')).toBe('C:\\Users\\x\\proj\\src\\a.ts');
  });

  it('deja intacta una ruta que no es MSYS', () => {
    expect(normalizeAbs('C:\\already\\win')).toBe('C:\\already\\win');
  });
});

describe('toProjectRelative', () => {
  const projectDir = path.resolve('proj');

  it('devuelve la ruta relativa a projectDir con separadores /', () => {
    const abs = path.join(projectDir, 'src', 'domain', 'auth.ts');
    expect(toProjectRelative(projectDir, abs)).toBe('src/domain/auth.ts');
  });
});

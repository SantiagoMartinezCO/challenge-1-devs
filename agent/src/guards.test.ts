import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { evaluateTool } from './guards';
import type { LoopConfig } from './types';

// projectDir absoluto en la plataforma actual; los file_path de prueba se
// construyen con path.join sobre esta misma base para que la contención sea
// consistente en Windows y en CI.
const projectDir = path.resolve('C:/proj');

const cfg: LoopConfig = {
  projectDir,
  runDir: path.join(projectDir, 'run'),
  testCommand: 'npm test',
  maxIterations: 10,
  maxWallClockMs: 60_000,
  maxTurnsPerAttempt: 20,
  stagnationLimit: 3,
  secretsToRedact: [],
};

describe('evaluateTool — Bash denylist', () => {
  it('deniega git push origin main', () => {
    const d = evaluateTool('Bash', { command: 'git push origin main' }, cfg);
    expect(d.allow).toBe(false);
    if (!d.allow) expect(d.reason).toMatch(/git push/i);
  });

  it('deniega rm -rf project/src', () => {
    const d = evaluateTool('Bash', { command: 'rm -rf project/src' }, cfg);
    expect(d.allow).toBe(false);
  });

  it('deniega npm install', () => {
    const d = evaluateTool('Bash', { command: 'npm install left-pad' }, cfg);
    expect(d.allow).toBe(false);
  });

  it('deniega redirección a archivo', () => {
    const d = evaluateTool('Bash', { command: 'echo pwned > project/tests/x.ts' }, cfg);
    expect(d.allow).toBe(false);
  });

  it('deniega escribir en un test via tee', () => {
    const d = evaluateTool('Bash', { command: 'echo x | tee project/tests/auth.test.ts' }, cfg);
    expect(d.allow).toBe(false);
  });

  it('deniega sed -i (edición en sitio)', () => {
    const d = evaluateTool('Bash', { command: "sed -i 's/a/b/' src/domain/auth.ts" }, cfg);
    expect(d.allow).toBe(false);
  });

  it('deniega cp/mv de archivos', () => {
    expect(evaluateTool('Bash', { command: 'cp a b' }, cfg).allow).toBe(false);
    expect(evaluateTool('Bash', { command: 'mv a b' }, cfg).allow).toBe(false);
  });

  it('deniega cualquier referencia a la suite de tests por Bash', () => {
    expect(evaluateTool('Bash', { command: 'cat project/tests/auth.test.ts' }, cfg).allow).toBe(false);
    expect(evaluateTool('Bash', { command: 'node -e "fs.writeFileSync(\'x.test.ts\',\'\')"' }, cfg).allow).toBe(false);
  });

  it('permite npm test', () => {
    const d = evaluateTool('Bash', { command: 'npm test' }, cfg);
    expect(d.allow).toBe(true);
  });

  it('permite diagnóstico read-only (cat)', () => {
    const d = evaluateTool('Bash', { command: 'cat project/src/domain/auth.ts' }, cfg);
    expect(d.allow).toBe(true);
  });
});

describe('evaluateTool — edición sandboxeada', () => {
  it('deniega editar un test', () => {
    const file = path.join(projectDir, 'tests', 'auth.test.ts');
    const d = evaluateTool('Edit', { file_path: file }, cfg);
    expect(d.allow).toBe(false);
    if (!d.allow) expect(d.reason).toMatch(/tests/i);
  });

  it('deniega editar fuera de project/src', () => {
    const file = path.join(projectDir, 'package.json');
    const d = evaluateTool('Write', { file_path: file }, cfg);
    expect(d.allow).toBe(false);
  });

  it('permite editar dentro de project/src', () => {
    const file = path.join(projectDir, 'src', 'domain', 'auth.ts');
    const d = evaluateTool('Edit', { file_path: file }, cfg);
    expect(d.allow).toBe(true);
  });

  it('deniega edición sin file_path válido', () => {
    const d = evaluateTool('Edit', {}, cfg);
    expect(d.allow).toBe(false);
  });
});

describe('evaluateTool — mínimo privilegio', () => {
  it('permite Read', () => {
    const d = evaluateTool('Read', { file_path: 'cualquier-cosa' }, cfg);
    expect(d.allow).toBe(true);
  });

  it('permite Grep y Glob', () => {
    expect(evaluateTool('Grep', { pattern: 'x' }, cfg).allow).toBe(true);
    expect(evaluateTool('Glob', { pattern: '**/*.ts' }, cfg).allow).toBe(true);
  });

  it('deniega herramienta desconocida', () => {
    const d = evaluateTool('Weird', {}, cfg);
    expect(d.allow).toBe(false);
    if (!d.allow) expect(d.reason).toMatch(/mínimo privilegio/i);
  });
});

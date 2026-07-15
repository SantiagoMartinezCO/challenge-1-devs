import { spawn } from 'node:child_process';
import type { LoopConfig, TestResult } from './types';

/** Salvaguarda anti-cuelgue: máximo tiempo de vida de la suite. */
const TIMEOUT_MS = 120_000;

/**
 * Ejecuta `cfg.testCommand` dentro de `cfg.projectDir` y captura el resultado.
 *
 * Usa `spawn` con `shell:true` a propósito: en Windows `npm` es `npm.cmd` y sin
 * shell el spawn falla con ENOENT; con shell la resolución es multiplataforma.
 * Nunca lanza — todo fallo (spawn caído, timeout, exit≠0) se devuelve como un
 * TestResult en rojo para que el caller decida.
 */
export async function runTests(cfg: LoopConfig): Promise<TestResult> {
  const start = Date.now();

  return new Promise<TestResult>((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(cfg.testCommand, {
      cwd: cfg.projectDir,
      shell: true,
    });

    const finish = (exitCode: number, note?: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const base = stdout + '\n' + stderr;
      const combined = note ? base + '\n' + note : base;
      resolve({
        exitCode,
        passed: exitCode === 0,
        stdout,
        stderr,
        combined,
        durationMs: Date.now() - start,
      });
    };

    const timer = setTimeout(() => {
      child.kill();
      finish(1, '[testRunner] timeout tras 120s');
    }, TIMEOUT_MS);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    // Spawn no pudo arrancar (binario ausente, etc.): rojo, sin propagar.
    child.on('error', (err: Error) => {
      finish(1, `[testRunner] error de spawn: ${err.message}`);
    });

    child.on('close', (code: number | null) => {
      finish(code ?? 1);
    });
  });
}

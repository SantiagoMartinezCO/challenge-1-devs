import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import type { LoopConfig } from './types';

/**
 * Carga la configuración del bucle resolviendo rutas desde la raíz del paquete
 * `agent/` (no del cwd), de modo que funcione sin importar desde dónde se lance.
 */
export function loadConfig(): { cfg: LoopConfig; hasToken: boolean } {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  // config.ts vive en agent/src → la raíz del paquete es un nivel arriba.
  const agentRoot = path.resolve(__dirname, '..');

  // Carga .env explícita por ruta absoluta: no depende del cwd del proceso.
  // quiet: silencia el banner promocional de dotenv v17 (ruido en la transcripción).
  dotenv.config({ path: path.resolve(agentRoot, '.env'), quiet: true });

  const token =
    process.env.CLAUDE_CODE_OAUTH_TOKEN || process.env.ANTHROPIC_API_KEY || '';
  const hasToken = token.length > 0;

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

  const cfg: LoopConfig = {
    projectDir: path.resolve(agentRoot, '..', 'project'),
    runDir: path.resolve(agentRoot, 'runs', 'run-' + timestamp),
    testCommand: 'npm test',
    maxIterations: 6, // 4 bugs inyectados + margen para 1 intento fallido c/u, sin runaway
    maxWallClockMs: 10 * 60 * 1000,
    maxTurnsPerAttempt: 15,
    stagnationLimit: 2, // 2 iteraciones sin cambio de firma → parar con diagnóstico
    model: process.env.HEALER_MODEL || undefined,
    secretsToRedact: [token].filter(Boolean),
  };

  return { cfg, hasToken };
}

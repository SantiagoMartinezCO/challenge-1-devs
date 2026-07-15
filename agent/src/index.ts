import { loadConfig } from './config';
import { createLogbook } from './logbook';
import { runLoop } from './loop';

/**
 * Entrypoint headless: se invoca una vez (`npm start`) y trabaja hasta su
 * criterio de parada. Exit code: 0 verde, 1 no-verde por presupuesto/no-progreso,
 * 2 error fatal (p.ej. falta de token).
 */
const { cfg, hasToken } = loadConfig();

if (!hasToken) {
  process.stderr.write(
    '[agente] Falta el token de Anthropic.\n' +
      '  Copia agent/.env.example a agent/.env y define CLAUDE_CODE_OAUTH_TOKEN (o ANTHROPIC_API_KEY).\n' +
      '  OAuth: genera el token con `claude setup-token`.\n',
  );
  process.exit(2);
}

const logbook = createLogbook(cfg);

try {
  const result = await runLoop(cfg, logbook);
  logbook.close();
  process.stdout.write(
    `\n[agente] parada: ${result.stopReason} · intentos: ${result.iterations} · verde: ${result.finalPassed}\n` +
      `[agente] bitácora y transcripción en: ${cfg.runDir}\n`,
  );
  process.exit(result.finalPassed ? 0 : 1);
} catch (error) {
  logbook.append({ kind: 'stop', ts: new Date().toISOString(), reason: 'error', iterations: 0, passed: false });
  logbook.close();
  process.stderr.write(`[agente] error fatal: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
}

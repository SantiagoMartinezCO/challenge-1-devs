import { runTests } from './testRunner';
import { parseFailures } from './signature';
import { heal } from './healer';
import { renderMemory } from './memory';
import { toProjectRelative } from './paths';
import type { Attempt, FailureSignature, Logbook, LoopConfig, LoopResult, StopReason } from './types';

const GREEN: FailureSignature = 'green';

function now(): string {
  return new Date().toISOString();
}

/**
 * Bucle externo determinista: corre los tests, y mientras sigan en rojo y quede
 * presupuesto, invoca al agente sanador con la salida del fallo + memoria de
 * intentos. La convergencia y el presupuesto los controla el código, no el modelo.
 */
export async function runLoop(cfg: LoopConfig, logbook: Logbook): Promise<LoopResult> {
  const { secretsToRedact, ...safeConfig } = cfg;
  logbook.append({ kind: 'run-start', ts: now(), config: safeConfig });
  logbook.transcript(`# Corrida del agente self-healing\n\nProyecto: ${cfg.projectDir}\nPresupuesto: ${cfg.maxIterations} iteraciones · ${Math.round(cfg.maxWallClockMs / 1000)}s · ${cfg.maxTurnsPerAttempt} turnos/intento · stagnation=${cfg.stagnationLimit}`);

  const attempts: Attempt[] = [];
  let stagnation = 0;
  const startedAt = Date.now();

  const finish = (reason: StopReason, passed: boolean): LoopResult => {
    logbook.append({ kind: 'stop', ts: now(), reason, iterations: attempts.length, passed });
    logbook.transcript(`\n---\nParada: **${reason}** · intentos: ${attempts.length} · verde: ${passed}`);
    return { stopReason: reason, iterations: attempts.length, finalPassed: passed, attempts };
  };

  for (let iteration = 1; iteration <= cfg.maxIterations; iteration++) {
    const res = await runTests(cfg);
    const parse = res.passed ? { failingTests: [], hash: GREEN } : parseFailures(res.combined);
    const sig = res.passed ? GREEN : parse.hash;

    logbook.append({
      kind: 'test-result',
      ts: now(),
      iteration,
      passed: res.passed,
      exitCode: res.exitCode,
      signature: sig,
      failingTests: parse.failingTests,
    });
    logbook.transcript(`\n## Iteración ${iteration}\n- tests: ${res.passed ? 'VERDE ✅' : 'ROJO ✗'} (exit ${res.exitCode}) · fallando: ${parse.failingTests.length}\n- firma: \`${sig.slice(0, 12)}\``);

    // Reconcilia el intento anterior ahora que re-testeamos: ¿movió la aguja?
    if (attempts.length > 0) {
      const last = attempts[attempts.length - 1];
      last.sigAfter = sig;
      last.movedNeedle = last.sigBefore !== sig;
      if (last.movedNeedle) stagnation = 0;
      else stagnation += 1;
    }

    if (res.passed) return finish('green', true);

    // Detección de no-progreso: la firma no cambió tras N intentos → parar con diagnóstico.
    if (stagnation >= cfg.stagnationLimit) {
      logbook.transcript(`\n🛑 Sin progreso: la firma no cambió en ${stagnation} intento(s). Detengo con diagnóstico en vez de girar en vano.`);
      return finish('no-progress', false);
    }

    if (Date.now() - startedAt > cfg.maxWallClockMs) {
      logbook.transcript('\n⏳ Presupuesto de tiempo agotado.');
      return finish('budget-time', false);
    }

    // Invoca al sanador con la salida real del fallo + memoria de intentos previos.
    const memory = renderMemory(attempts);
    logbook.transcript('\n### Agente sanador\n');
    const outcome = await heal({ failure: res.combined, memory, iteration }, cfg, {
      onText: (text) => logbook.transcript(text),
      onToolUse: (tool, input) => {
        const target =
          typeof input.file_path === 'string'
            ? ' `' + toProjectRelative(cfg.projectDir, input.file_path) + '`'
            : '';
        logbook.transcript(`\n> 🔧 ${tool}${target}`);
      },
      onBlocked: (b) => {
        logbook.append({ kind: 'blocked', ts: now(), iteration, tool: b.tool, reason: b.reason });
        logbook.transcript(`\n> ⛔ bloqueado: ${b.tool} — ${b.reason}`);
      },
    });

    logbook.append({ kind: 'diagnosis', ts: now(), iteration, text: outcome.diagnosis });
    for (const file of outcome.filesEdited) {
      logbook.append({ kind: 'edit', ts: now(), iteration, file });
    }
    logbook.transcript(`\n- archivos editados: ${outcome.filesEdited.length ? outcome.filesEdited.join(', ') : '(ninguno)'} · turnos: ${outcome.turns} · bloqueos: ${outcome.blocked.length}`);

    attempts.push({
      iteration,
      sigBefore: sig,
      diagnosis: outcome.diagnosis,
      filesEdited: outcome.filesEdited,
      blocked: outcome.blocked,
    });
  }

  logbook.transcript('\n📉 Iteraciones agotadas sin recuperar el verde.');
  return finish('budget-iterations', false);
}

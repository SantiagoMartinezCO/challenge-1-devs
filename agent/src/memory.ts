import type { Attempt } from './types';

const DIAG_MAX = 300;

/**
 * Renderiza la memoria de intentos previos a texto plano para inyectar en el
 * prompt del sanador. El objetivo es evitar que el agente repita una corrección
 * que ya se probó y no movió la aguja.
 */
export function renderMemory(attempts: Attempt[]): string {
  if (attempts.length === 0) return '';

  const lines: string[] = ['Intentos previos (no repitas lo que no funcionó):'];

  for (const attempt of attempts) {
    const diagnosis = truncate(attempt.diagnosis, DIAG_MAX);
    const files =
      attempt.filesEdited.length > 0 ? attempt.filesEdited.join(', ') : '(ninguno)';
    const needle = describeNeedle(attempt.movedNeedle);
    const blocked =
      attempt.blocked.length > 0
        ? attempt.blocked.map((call) => `${call.tool} (${call.reason})`).join('; ')
        : '(ninguna)';

    lines.push(
      `\nIteración ${attempt.iteration}:`,
      `  Diagnóstico: ${diagnosis}`,
      `  Archivos editados: ${files}`,
      `  ¿Movió la aguja?: ${needle}`,
      `  Llamadas bloqueadas: ${blocked}`,
    );
  }

  return lines.join('\n');
}

// undefined = el intento aún no se re-evaluó contra una nueva firma.
function describeNeedle(movedNeedle: boolean | undefined): string {
  if (movedNeedle === undefined) return 'sin datos';
  return movedNeedle ? 'sí (la firma cambió)' : 'no (la firma no cambió)';
}

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return trimmed.slice(0, max) + '…';
}

import { createHash } from 'node:crypto';
import type { FailureParse } from './types';

/**
 * Secuencias de escape ANSI (CSI): ESC [ params intermedios final.
 * Cubre colores (`m`) y controles de cursor (`K`, `A`, `?25l`, …) que vitest
 * emite en modo TTY y que ensuciarían el parseo y la firma.
 */
const ANSI_PATTERN = /\x1b\[[0-?]*[ -\/]*[@-~]/g;

/**
 * Marca de test fallido en la salida de vitest: renglones con `×`/`✗` por test
 * o el banner `FAIL  ruta > describe > nombre` de la sección "Failed Tests".
 */
const FAILURE_LINE = /(?:^|\s)(?:×|✗|FAIL)\s+(.+)$/;

/** Duración al final del nombre ("nombre 5ms" / "nombre 1.2s"). */
const TRAILING_DURATION = /\s+\d+(?:\.\d+)?\s*m?s\s*$/;

export function stripAnsi(s: string): string {
  return s.replace(ANSI_PATTERN, '');
}

function sha1(input: string): string {
  return createHash('sha1').update(input).digest('hex');
}

function normalizeName(raw: string): string {
  // Los renglones "× nombre 5ms" traen la duración pegada al final; se quita
  // para que la firma no cambie sólo porque el test tardó distinto entre corridas.
  return raw.trim().replace(TRAILING_DURATION, '').replace(/\s+/g, ' ').trim();
}

/**
 * Normaliza el combined completo para el fallback: sin tiempos, timestamps ni
 * rutas absolutas variables, con espacios colapsados. Así el mismo fallo
 * produce el mismo hash aunque cambien las duraciones entre corridas.
 */
function normalizeForFallback(clean: string): string {
  return clean
    .replace(/\b\d+(?:\.\d+)?\s?ms\b/g, '')
    .replace(/\b\d+(?:\.\d+)?\s?s\b/g, '')
    .replace(/\b\d{1,2}:\d{2}:\d{2}\b/g, '')
    .replace(/[A-Za-z]:\\[^\s:]+/g, '')
    .replace(/\/(?:[^\s/:]+\/)+[^\s/:]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extrae los tests fallidos y deriva una firma estable.
 *
 * Invariante buscada: mismo conjunto de tests fallando ⇒ mismo `hash`; cambia
 * qué tests fallan ⇒ cambia el `hash`. La firma se apoya sólo en los nombres
 * (no en el texto de los asserts) para no depender de valores volátiles.
 */
export function parseFailures(combined: string): FailureParse {
  const clean = stripAnsi(combined);
  const found = new Set<string>();

  for (const line of clean.split(/\r?\n/)) {
    const match = FAILURE_LINE.exec(line);
    if (!match) continue;
    const name = normalizeName(match[1]);
    if (name.length > 0) found.add(name);
  }

  const failingTests = [...found].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (failingTests.length > 0) {
    return { failingTests, hash: sha1(failingTests.join('\n')) };
  }

  // No se reconocieron tests individuales, pero el caller sólo pide la firma
  // cuando exitCode≠0: firmamos sobre el combined normalizado.
  return { failingTests, hash: sha1(normalizeForFallback(clean)) };
}

import { createHash } from "node:crypto";

// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

function stripAnsi(input: string): string {
  return input.replace(ANSI_PATTERN, "");
}

/**
 * Extrae los identificadores de tests/archivos fallidos de la salida de
 * `vitest run` para poder comparar si dos corridas fallan "por lo mismo".
 * Vitest marca fallos con simbolos (x/✗) por test y "FAIL" por archivo.
 */
export function extractFailures(output: string): string[] {
  const lines = stripAnsi(output).split(/\r?\n/);
  const failures = new Set<string>();

  for (const line of lines) {
    const testMatch = line.match(/^\s*(?:×|✗|x)\s+(.+?)\s*(?:\d+ms)?\s*$/);
    if (testMatch) {
      failures.add(testMatch[1].trim());
      continue;
    }
    const fileMatch = line.match(/^\s*FAIL\s+(.+)$/);
    if (fileMatch) {
      failures.add(fileMatch[1].trim());
    }
  }

  return [...failures].sort();
}

export interface FailureSignature {
  hash: string;
  failures: string[];
}

export function computeSignature(output: string): FailureSignature {
  const failures = extractFailures(output);
  const hash = createHash("sha256").update(failures.join("\n")).digest("hex").slice(0, 12);
  return { hash, failures };
}

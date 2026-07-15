import fs from "node:fs";
import path from "node:path";

export interface Attempt {
  iteration: number;
  signatureHash: string;
  failingTests: string[];
  diagnosis: string;
  outcome: "sin-progreso" | "progreso-parcial" | "sigue-en-rojo" | "verde";
  timestamp: string;
}

export class AttemptMemory {
  private attempts: Attempt[] = [];
  private readonly memoryPath: string;

  constructor(memoryPath: string) {
    this.memoryPath = memoryPath;
    fs.mkdirSync(path.dirname(memoryPath), { recursive: true });
  }

  add(attempt: Attempt): void {
    this.attempts.push(attempt);
    this.persist();
  }

  /** Corrige retroactivamente el resultado del último intento, una vez conocido. */
  updateLastOutcome(outcome: Attempt["outcome"]): void {
    const last = this.attempts[this.attempts.length - 1];
    if (last) {
      last.outcome = outcome;
      this.persist();
    }
  }

  private persist(): void {
    fs.writeFileSync(this.memoryPath, JSON.stringify(this.attempts, null, 2), "utf-8");
  }

  all(): Attempt[] {
    return [...this.attempts];
  }

  /** Cuenta cuántos intentos consecutivos (los últimos) comparten la misma firma. */
  consecutiveSameSignature(signatureHash: string): number {
    let count = 0;
    for (let i = this.attempts.length - 1; i >= 0; i--) {
      if (this.attempts[i].signatureHash === signatureHash) count++;
      else break;
    }
    return count;
  }

  /**
   * Texto para inyectar en el prompt del siguiente intento: qué se probó
   * antes y qué resultado dio, para que el modelo no repita la misma
   * corrección fallida.
   */
  formatForPrompt(): string {
    if (this.attempts.length === 0) return "Este es el primer intento, no hay historial previo.";

    const lines = this.attempts.map((a) => {
      const tests = a.failingTests.slice(0, 5).join("; ") + (a.failingTests.length > 5 ? " ..." : "");
      return [
        `Intento ${a.iteration} (firma ${a.signatureHash}):`,
        `  - Tests que fallaban: ${tests}`,
        `  - Qué se hizo: ${a.diagnosis}`,
        `  - Resultado: ${a.outcome}`,
      ].join("\n");
    });

    return [
      "Historial de intentos previos en esta ejecución (NO repitas una corrección que ya se marcó como sin-progreso o sigue-en-rojo con la misma firma; cambia de estrategia):",
      ...lines,
    ].join("\n\n");
  }
}

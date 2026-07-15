import fs from "node:fs";
import path from "node:path";

export class RunLogger {
  private readonly logPath: string;

  constructor(logPath: string) {
    this.logPath = logPath;
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
  }

  private append(text: string): void {
    fs.appendFileSync(this.logPath, text + "\n", "utf-8");
  }

  header(config: { maxIterations: number; maxMinutes: number; noProgressLimit: number }): void {
    this.append(`# Bitácora de ejecución — agente autorreparable\n`);
    this.append(`Inicio: ${new Date().toISOString()}`);
    this.append(
      `Presupuesto: máx. ${config.maxIterations} iteraciones, máx. ${config.maxMinutes} minutos, corte por no-progreso tras ${config.noProgressLimit} repeticiones de la misma firma.\n`,
    );
  }

  iterationStart(iteration: number, elapsedMs: number): void {
    this.append(`## Iteración ${iteration} (t=${(elapsedMs / 1000).toFixed(1)}s)\n`);
  }

  testResult(passed: boolean, failingCount: number, totalOutputTail: string): void {
    this.append(`**Resultado de tests:** ${passed ? "VERDE ✓" : `ROJO ✗ (${failingCount} fallando)`}`);
    if (!passed) {
      this.append("```\n" + totalOutputTail.slice(-1500) + "\n```\n");
    }
  }

  signature(hash: string, failures: string[]): void {
    this.append(`**Firma del fallo:** \`${hash}\` (${failures.length} tests fallando)\n`);
  }

  noProgressStop(hash: string, times: number): void {
    this.append(
      `**Corte por no-progreso:** la firma \`${hash}\` se repitió ${times} veces seguidas sin cambiar. Deteniendo con diagnóstico en vez de seguir girando.\n`,
    );
  }

  budgetStop(reason: string): void {
    this.append(`**Corte por presupuesto agotado:** ${reason}\n`);
  }

  prompt(text: string): void {
    this.append(`**Prompt enviado al agente:**\n\n> ${text.replace(/\n/g, "\n> ")}\n`);
  }

  assistantText(text: string): void {
    this.append(`**Razonamiento del agente:**\n\n${text}\n`);
  }

  toolCall(name: string, input: unknown): void {
    this.append(`**Herramienta usada:** \`${name}\` — \`${JSON.stringify(input).slice(0, 300)}\`\n`);
  }

  toolBlocked(name: string, reason: string): void {
    this.append(`**⛔ Bloqueado por salvaguarda:** \`${name}\` — ${reason}\n`);
  }

  success(iteration: number): void {
    this.append(`## ✅ Verde alcanzado en la iteración ${iteration}\n`);
    this.append(`Fin: ${new Date().toISOString()}`);
  }

  finalDiagnosis(text: string): void {
    this.append(`## Parada final\n\n${text}\n`);
    this.append(`Fin: ${new Date().toISOString()}`);
  }
}

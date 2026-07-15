import fs from 'node:fs';
import path from 'node:path';
import type { Logbook, LogEvent, LoopConfig } from './types';

const REDACTED = '«REDACTED»';

/**
 * Censura toda ocurrencia de cada secreto. Usa split/join para tratar el
 * secreto como literal (sin escaparlo para regex) y reemplazar todas las
 * apariciones sin depender de flags.
 */
export function redact(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (!secret) continue; // ignora vacíos/undefined: split('') fragmentaría el texto
    out = out.split(secret).join(REDACTED);
  }
  return out;
}

export function createLogbook(cfg: LoopConfig): Logbook {
  fs.mkdirSync(cfg.runDir, { recursive: true });

  const jsonlPath = path.join(cfg.runDir, 'logbook.jsonl');
  const transcriptPath = path.join(cfg.runDir, 'transcript.md');
  const secrets = cfg.secretsToRedact;

  return {
    append(event: LogEvent): void {
      const line = redact(JSON.stringify(event), secrets);
      // Escritura incremental: cada evento se persiste al instante, sin buffer.
      fs.appendFileSync(jsonlPath, line + '\n');
    },

    transcript(line: string): void {
      fs.appendFileSync(transcriptPath, redact(line, secrets) + '\n');
    },

    close(): void {
      fs.appendFileSync(transcriptPath, '\n---\nfin de la corrida\n');
    },
  };
}

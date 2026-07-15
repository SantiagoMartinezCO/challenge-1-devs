/**
 * Contratos compartidos del agente self-healing.
 *
 * Todos los módulos codean contra estas firmas; es el punto de acople único
 * entre el controlador (loop) y las piezas (testRunner, signature, healer,
 * guards, memory, logbook, config). No importa nada del SDK: mantiene los
 * tipos de dominio libres de la superficie externa.
 */

// ── Ejecución de tests ──────────────────────────────────────────────────────

export interface TestResult {
  exitCode: number;
  passed: boolean;
  stdout: string;
  stderr: string;
  /** stdout + stderr concatenados, para diagnóstico y firma. */
  combined: string;
  durationMs: number;
}

// ── Firma del fallo (para detectar no-progreso) ─────────────────────────────

export type FailureSignature = string;

export interface FailureParse {
  /** Nombres normalizados de los tests que fallan, ordenados. */
  failingTests: string[];
  /** Hash estable derivado de failingTests (+ resumen de asserts). */
  hash: FailureSignature;
}

// ── Salvaguardas ────────────────────────────────────────────────────────────

export type GuardDecision = { allow: true } | { allow: false; reason: string };

export interface BlockedCall {
  tool: string;
  reason: string;
}

// ── Invocación del agente sanador ───────────────────────────────────────────

export interface HealInput {
  /** Salida real de la suite en rojo, tal cual, para que el agente diagnostique. */
  failure: string;
  /** Memoria de intentos previos ya renderizada a texto (vacía en la 1ª iteración). */
  memory: string;
  iteration: number;
}

export interface HealOutcome {
  /** Texto de razonamiento/diagnóstico que emitió el agente. */
  diagnosis: string;
  /** Rutas (relativas a projectDir) que el agente editó en esta iteración. */
  filesEdited: string[];
  /** Llamadas a herramienta que las salvaguardas bloquearon. */
  blocked: BlockedCall[];
  /** Turnos del modelo consumidos (para presupuesto/telemetría). */
  turns: number;
}

// ── Memoria de intentos ─────────────────────────────────────────────────────

export interface Attempt {
  iteration: number;
  sigBefore: FailureSignature;
  diagnosis: string;
  filesEdited: string[];
  blocked: BlockedCall[];
  sigAfter?: FailureSignature;
  /** true si la firma cambió tras el intento (el edit movió la aguja). */
  movedNeedle?: boolean;
}

// ── Configuración del bucle ─────────────────────────────────────────────────

export interface LoopConfig {
  /** Directorio del proyecto objetivo (donde corren los tests y edita el agente). */
  projectDir: string;
  /** Directorio de salida de la corrida (transcript + logbook). */
  runDir: string;
  /** Comando de verificación, p.ej. "npm test". */
  testCommand: string;
  maxIterations: number;
  maxWallClockMs: number;
  maxTurnsPerAttempt: number;
  /** Iteraciones consecutivas sin cambio de firma antes de parar. */
  stagnationLimit: number;
  model?: string;
  /** Valores de secretos a censurar en cualquier salida (token de auth). */
  secretsToRedact: string[];
}

// ── Resultado del bucle ─────────────────────────────────────────────────────

export type StopReason =
  | 'green'
  | 'budget-iterations'
  | 'budget-time'
  | 'no-progress'
  | 'error';

export interface LoopResult {
  stopReason: StopReason;
  iterations: number;
  finalPassed: boolean;
  attempts: Attempt[];
}

// ── Bitácora ────────────────────────────────────────────────────────────────

export type LogEvent =
  | { kind: 'run-start'; ts: string; config: Omit<LoopConfig, 'secretsToRedact'> }
  | {
      kind: 'test-result';
      ts: string;
      iteration: number;
      passed: boolean;
      exitCode: number;
      signature: FailureSignature;
      failingTests: string[];
    }
  | { kind: 'diagnosis'; ts: string; iteration: number; text: string }
  | { kind: 'edit'; ts: string; iteration: number; file: string }
  | { kind: 'blocked'; ts: string; iteration: number; tool: string; reason: string }
  | { kind: 'assistant'; ts: string; iteration: number; text: string }
  | { kind: 'stop'; ts: string; reason: StopReason; iterations: number; passed: boolean };

export interface Logbook {
  /** Registra un evento estructurado (JSONL) — escritura incremental. */
  append(event: LogEvent): void;
  /** Escribe una línea legible a la transcripción markdown. */
  transcript(line: string): void;
  close(): void;
}

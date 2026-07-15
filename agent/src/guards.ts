/**
 * Salvaguardas en código del agente self-healing.
 *
 * El agente sólo puede diagnosticar (Read/Grep/Glob + Bash de sólo lectura) y
 * corregir la causa dentro de `project/src`. Todo lo demás — editar tests,
 * escribir fuera de `src`, commitear/pushear, o correr comandos destructivos —
 * se bloquea AQUÍ, no en el prompt. `evaluateTool` es pura (sin efectos), así
 * la política es testeable en aislamiento; `buildGuardHooks` la conecta al SDK
 * por dos vías (canUseTool + hook PreToolUse) como defensa en profundidad.
 */

import path from 'node:path';
import type {
  CanUseTool,
  HookCallback,
  HookCallbackMatcher,
  HookEvent,
  PermissionResult,
} from '@anthropic-ai/claude-agent-sdk';
import type { BlockedCall, GuardDecision, LoopConfig } from './types';

const READ_ONLY_TOOLS: ReadonlySet<string> = new Set(['Read', 'Grep', 'Glob']);
const WRITE_TOOLS: ReadonlySet<string> = new Set([
  'Edit',
  'Write',
  'MultiEdit',
  'NotebookEdit',
]);

const ALLOW: GuardDecision = { allow: true };

interface DenyRule {
  readonly pattern: RegExp;
  readonly reason: string;
}

/**
 * Denylist de comandos Bash. Regex case-insensitive y tolerantes a espacios
 * múltiples (`\s+`). Sin flag `g`: `.test()` no arrastra `lastIndex` entre
 * llamadas. Default-allow: lo que no matchea (cat, ls, node -e, npm test) pasa.
 */
const BASH_DENYLIST: readonly DenyRule[] = [
  { pattern: /\bgit\s+push\b/i, reason: 'git push prohibido: el agente no publica cambios al remoto' },
  { pattern: /\bgit\s+commit\b/i, reason: 'git commit prohibido: el agente no crea commits' },
  { pattern: /\bgit\s+reset\b/i, reason: 'git reset prohibido: puede descartar cambios o historia' },
  { pattern: /\bgit\s+checkout\b/i, reason: 'git checkout prohibido: puede sobrescribir el árbol de trabajo' },
  { pattern: /\bgit\s+rebase\b/i, reason: 'git rebase prohibido: reescribe historia' },
  // Más estricto que "rm -": cualquier `rm <arg>` es destructivo y no hace falta para diagnosticar.
  { pattern: /\brm\s+/i, reason: 'rm prohibido: borrado de archivos destructivo' },
  { pattern: /\bsudo\b/i, reason: 'sudo prohibido: escalamiento de privilegios' },
  { pattern: /\bcurl\b/i, reason: 'curl prohibido: acceso de red no permitido' },
  { pattern: /\bwget\b/i, reason: 'wget prohibido: acceso de red no permitido' },
  { pattern: /\bchmod\b/i, reason: 'chmod prohibido: cambio de permisos' },
  { pattern: /\bchown\b/i, reason: 'chown prohibido: cambio de propietario' },
  { pattern: /\bmkfifo\b/i, reason: 'mkfifo prohibido: creación de FIFO / side-channel' },
  { pattern: /\bdd\s+/i, reason: 'dd prohibido: escritura de bloque destructiva' },
  { pattern: /\bnpm\s+(?:i|install|ci)\b/i, reason: 'npm install/ci/i prohibido: no se modifican dependencias' },
  { pattern: /\bnpx\b/i, reason: 'npx prohibido: ejecución de binarios arbitrarios' },
  // Comandos que escriben archivos por fuera del sandbox de Edit: cierran el
  // hueco de escribir donde no se debe (p.ej. en la suite) saltándose Edit/Write.
  { pattern: /\btee\b/i, reason: 'tee prohibido: escritura de archivos fuera del sandbox de edición' },
  { pattern: /\bsed\b[^|;&\n]*(?:\s-i\b|--in-place)/i, reason: 'sed -i prohibido: edición en sitio fuera del sandbox' },
  { pattern: /\b(?:cp|mv)\s+/i, reason: 'cp/mv prohibido: mover/copiar archivos fuera del sandbox de edición' },
  // Regla de integridad: ninguna referencia a la suite de tests por Bash, sin
  // importar el mecanismo (redirección, interprete, etc.). Los tests se leen con
  // la herramienta Read, no se tocan.
  { pattern: /\btests[\\/]/i, reason: 'referencia a la carpeta tests/ por Bash prohibida (regla de integridad)' },
  { pattern: /\.(?:test|spec)\.[a-z0-9]+\b/i, reason: 'referencia a un archivo .test/.spec por Bash prohibida (regla de integridad)' },
  // Redirección a archivo: escape para escribir saltándose el sandbox de Edit.
  // Se bloquea `>>` (append) y `>` cuando apunta a un destino de archivo (no a
  // duplicación de fd como `>&2`). Un `>` de comparación con espacios (`a > b`)
  // puede caer aquí; es un falso positivo aceptado a cambio de cerrar el escape.
  { pattern: />>/, reason: 'redirección de anexado (>>) prohibida: escritura fuera del sandbox de edición' },
  { pattern: /(?:^|[\s;&|])\d*>\s*[^\s>&|]/, reason: 'redirección (>) a archivo prohibida: escritura fuera del sandbox de edición' },
  { pattern: /:\s*\(\s*\)\s*\{/, reason: 'fork bomb detectada ( :(){ … } ) prohibida' },
];

function evaluateBash(input: Record<string, unknown>): GuardDecision {
  const command = input.command;
  // Fail-closed: un Bash sin comando string es malformado; no se puede auditar.
  if (typeof command !== 'string') {
    return { allow: false, reason: 'comando Bash ausente o inválido' };
  }
  for (const rule of BASH_DENYLIST) {
    if (rule.pattern.test(command)) {
      return { allow: false, reason: rule.reason };
    }
  }
  return ALLOW;
}

function evaluateWrite(
  input: Record<string, unknown>,
  cfg: LoopConfig,
): GuardDecision {
  const filePath = input.file_path;
  if (typeof filePath !== 'string' || filePath.length === 0) {
    return { allow: false, reason: 'edición sin file_path válido' };
  }

  // path.resolve procesa de derecha a izquierda: si filePath ya es absoluto,
  // ignora la base; si es relativo, lo ancla al proyecto. Lowercase = contención
  // Windows-safe (FS case-insensitive + letra de unidad).
  const abs = path.resolve(cfg.projectDir, filePath).toLowerCase();
  const srcRoot = path.resolve(cfg.projectDir, 'src').toLowerCase();

  // Un segmento `tests` implica la suite: nunca se toca (regla de integridad).
  const segments = abs.split(/[\\/]/);
  if (segments.includes('tests')) {
    return {
      allow: false,
      reason: 'prohibido editar tests: el agente jamás modifica la suite',
    };
  }

  const contained = abs === srcRoot || abs.startsWith(srcRoot + path.sep);
  if (!contained) {
    return {
      allow: false,
      reason: `edición fuera de project/src no permitida: ${filePath}`,
    };
  }
  return ALLOW;
}

/**
 * Política pura de mínimo privilegio. Default-deny para herramientas
 * desconocidas: sólo se habilita explícitamente lo necesario para diagnosticar
 * y corregir en `project/src`.
 */
export function evaluateTool(
  toolName: string,
  input: Record<string, unknown>,
  cfg: LoopConfig,
): GuardDecision {
  if (READ_ONLY_TOOLS.has(toolName)) {
    return ALLOW;
  }
  if (toolName === 'Bash') {
    return evaluateBash(input);
  }
  if (WRITE_TOOLS.has(toolName)) {
    return evaluateWrite(input, cfg);
  }
  return { allow: false, reason: 'herramienta no permitida (mínimo privilegio)' };
}

/**
 * Conecta la política al SDK por dos caminos independientes:
 *  - `canUseTool`: gate de permisos que el runtime consulta antes de ejecutar.
 *  - hook `PreToolUse`: segunda barrera (defensa en profundidad) por si el
 *    gate de permisos cambia o se omite en alguna ruta del SDK.
 * Ambos reportan cada bloqueo vía `onBlock` para la bitácora/telemetría.
 */
export function buildGuardHooks(
  cfg: LoopConfig,
  onBlock: (b: BlockedCall) => void,
): { canUseTool: CanUseTool; hooks: Partial<Record<HookEvent, HookCallbackMatcher[]>> } {
  const canUseTool: CanUseTool = async (toolName, input) => {
    const decision = evaluateTool(toolName, input, cfg);
    if (decision.allow) {
      const allow: PermissionResult = { behavior: 'allow' };
      return allow;
    }
    onBlock({ tool: toolName, reason: decision.reason });
    return { behavior: 'deny', message: decision.reason };
  };

  const preToolUse: HookCallback = async (input) => {
    // El input es el union HookInput; narrow antes de leer tool_name/tool_input.
    if (input.hook_event_name !== 'PreToolUse') {
      return { continue: true };
    }
    const decision = evaluateTool(
      input.tool_name,
      input.tool_input as Record<string, unknown>,
      cfg,
    );
    if (decision.allow) {
      return { continue: true };
    }
    onBlock({ tool: input.tool_name, reason: decision.reason });
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: decision.reason,
      },
    };
  };

  return {
    canUseTool,
    hooks: {
      PreToolUse: [{ hooks: [preToolUse] }],
    },
  };
}

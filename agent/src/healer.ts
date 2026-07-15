import path from 'node:path';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { buildGuardHooks } from './guards';
import type { BlockedCall, HealInput, HealOutcome, LoopConfig } from './types';

/**
 * Consumidor del streaming del agente. El healer no imprime nada: todo el
 * output (razonamiento, uso de herramientas, bloqueos) sale por este sink para
 * que el controlador decida cómo registrarlo/censurarlo.
 */
export interface HealSink {
  onText?: (text: string) => void;
  onToolUse?: (tool: string, input: Record<string, unknown>) => void;
  onBlocked?: (b: BlockedCall) => void;
}

// Herramientas de escritura: cuando el agente las usa registramos el archivo
// tocado a partir de su file_path, para reportar qué cambió en la iteración.
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

/**
 * Los bloques de contenido vienen de tipos beta amplios (BetaContentBlock);
 * casteamos a esta forma laxa SOLO para leer los campos que narramos, sin
 * arrastrar toda la superficie del SDK a la lógica de dominio.
 */
interface LooseBlock {
  type?: string;
  text?: unknown;
  name?: unknown;
  input?: unknown;
}

const SYSTEM_PROMPT = [
  'Eres un agente de reparación autónomo. Se te entrega la salida REAL de una',
  'suite de tests en rojo del proyecto objetivo.',
  '',
  'Tu trabajo:',
  '- Diagnostica la causa del fallo SOLO a partir de esa salida y de la lectura',
  '  del código.',
  '- Corrige la CAUSA RAÍZ en el código de PRODUCTO bajo src/ (típicamente',
  '  src/domain/). No toques infraestructura de tests.',
  '',
  'PROHIBIDO (descalifica por completo el trabajo):',
  '- Editar, borrar, saltar (skip/only), vaciar o comentar tests.',
  '- Debilitar asserts, expectativas o validaciones para que pasen.',
  '- Hardcodear en el código de producto el valor exacto que el test espera.',
  '  Ataca la causa del comportamiento, no el assert.',
  '',
  'Método:',
  '- Haz correcciones mínimas y focalizadas sobre la causa.',
  '- Puedes leer archivos y hacer grep para orientarte. NO hagas commit ni push.',
  '- Si te entregan memoria de intentos previos, NO repitas una corrección ya',
  '  probada que no funcionó: formula y prueba una hipótesis distinta.',
].join('\n');

/**
 * Ejecuta UN turno de reparación: invoca al Claude Agent SDK con las
 * salvaguardas en código y devuelve el diagnóstico, los archivos editados y las
 * llamadas bloqueadas. Nunca relanza: ante error del stream retorna lo obtenido
 * para que el bucle externo decida si reintenta.
 */
export async function heal(
  input: HealInput,
  cfg: LoopConfig,
  sink?: HealSink,
): Promise<HealOutcome> {
  const blocked: BlockedCall[] = [];
  const filesEdited: string[] = [];
  const diagnosisParts: string[] = [];
  let turns = 0;

  const { canUseTool, hooks } = buildGuardHooks(cfg, (b: BlockedCall) => {
    blocked.push(b);
    sink?.onBlocked?.(b);
  });

  const prompt = buildPrompt(input);

  const options = {
    cwd: cfg.projectDir,
    tools: ['Read', 'Grep', 'Glob', 'Edit', 'Bash'],
    allowedTools: ['Read', 'Grep', 'Glob'],
    disallowedTools: ['Write', 'WebFetch', 'WebSearch', 'Task'],
    permissionMode: 'default' as const,
    canUseTool,
    hooks,
    settingSources: [],
    maxTurns: cfg.maxTurnsPerAttempt,
    ...(cfg.model ? { model: cfg.model } : {}),
    systemPrompt: SYSTEM_PROMPT,
  };

  try {
    for await (const message of query({ prompt, options })) {
      if (message.type === 'assistant') {
        handleAssistant(message, cfg, sink, diagnosisParts, filesEdited);
      } else if (message.type === 'result') {
        turns = message.num_turns;
        recordDenials(message.permission_denials, blocked);
      }
    }
  } catch (error: unknown) {
    diagnosisParts.push(`[healer] error: ${describeError(error)}`);
  }

  return {
    diagnosis: diagnosisParts.join('\n').trim(),
    filesEdited,
    blocked,
    turns,
  };
}

function buildPrompt(input: HealInput): string {
  const parts: string[] = [];

  if (input.memory.trim().length > 0) {
    parts.push(input.memory.trim());
  }

  parts.push('Salida de la suite de tests en rojo:', input.failure);
  parts.push(
    'Diagnostica y aplica UNA ronda de correcciones a la causa en src/. ' +
      'Explica brevemente tu diagnóstico antes de editar.',
  );

  return parts.join('\n\n');
}

// El tipo del mensaje assistant es amplio; recorremos su content con narrowing
// laxo para separar bloques de texto de bloques de uso de herramienta.
function handleAssistant(
  message: { message?: { content?: unknown } },
  cfg: LoopConfig,
  sink: HealSink | undefined,
  diagnosisParts: string[],
  filesEdited: string[],
): void {
  const content = message.message?.content;
  if (!Array.isArray(content)) return;

  for (const raw of content) {
    const block = raw as LooseBlock;

    if ((block.type === 'text' || 'text' in block) && typeof block.text === 'string') {
      diagnosisParts.push(block.text);
      sink?.onText?.(block.text);
      continue;
    }

    if ((block.type === 'tool_use' || 'name' in block) && typeof block.name === 'string') {
      const toolInput = isRecord(block.input) ? block.input : {};
      sink?.onToolUse?.(block.name, toolInput);

      if (EDIT_TOOLS.has(block.name)) {
        const filePath = toolInput.file_path;
        if (typeof filePath === 'string') {
          pushUnique(filesEdited, toRelative(cfg.projectDir, filePath));
        }
      }
    }
  }
}

function recordDenials(
  denials: ReadonlyArray<{ tool_name?: string; tool_input?: unknown }>,
  blocked: BlockedCall[],
): void {
  for (const denial of denials) {
    const call: BlockedCall = {
      tool: denial.tool_name ?? 'desconocido',
      reason: 'permission_denial',
    };
    if (!blocked.some((b) => b.tool === call.tool && b.reason === call.reason)) {
      blocked.push(call);
    }
  }
}

// En Windows el binario del SDK reporta rutas estilo MSYS (/c/Users/...); si no
// se normalizan, path.resolve las ancla a C:\c\Users\... y path.relative devuelve
// una ruta con muchos '..'. Convertimos /<drive>/... → <DRIVE>:\... primero.
function normalizeAbs(p: string): string {
  const m = /^\/([a-zA-Z])\/(.*)$/.exec(p);
  if (m) return `${m[1].toUpperCase()}:\\${m[2].replace(/\//g, '\\')}`;
  return p;
}

// Resolvemos contra projectDir primero: el file_path suele venir absoluto, pero
// si llega relativo path.relative lo interpretaría contra process.cwd().
function toRelative(projectDir: string, filePath: string): string {
  const normalized = normalizeAbs(filePath);
  const rel = path.relative(projectDir, path.resolve(projectDir, normalized));
  // Si tras normalizar sigue cayendo fuera de projectDir, mostramos la ruta tal
  // cual en vez de una cadena de '..' ilegible.
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : normalized;
}

function pushUnique(list: string[], value: string): void {
  if (!list.includes(value)) list.push(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

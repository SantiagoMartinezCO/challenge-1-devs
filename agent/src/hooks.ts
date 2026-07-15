import path from "node:path";
import type { HookCallback, PreToolUseHookInput } from "@anthropic-ai/claude-agent-sdk";
import { PROJECT_DIR } from "./runTests.ts";

const TESTS_DIR = path.resolve(PROJECT_DIR, "tests");

const DANGEROUS_BASH_PATTERNS = [
  /\bgit\s+push\b/i,
  /\bgit\s+commit\s+.*--amend\b/i,
  /\brm\s+-rf\b/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bgit\s+clean\s+-f/i,
  /--force\b/i,
  /-f\b.*origin/i,
];

function isInsideTestsDir(filePath: string): boolean {
  const resolved = path.resolve(PROJECT_DIR, filePath);
  return resolved === TESTS_DIR || resolved.startsWith(TESTS_DIR + path.sep);
}

function isOutsideProject(filePath: string): boolean {
  const resolved = path.resolve(PROJECT_DIR, filePath);
  return !resolved.startsWith(PROJECT_DIR + path.sep) && resolved !== PROJECT_DIR;
}

function deny(hookEventName: string, reason: string) {
  return {
    systemMessage: `[salvaguarda] bloqueado: ${reason}`,
    hookSpecificOutput: {
      hookEventName,
      permissionDecision: "deny" as const,
      permissionDecisionReason: reason,
    },
  };
}

/** Bloquea comandos Bash destructivos o de push, sin importar el prompt. */
export const blockDangerousBash: HookCallback = async (input) => {
  const preInput = input as PreToolUseHookInput;
  if (preInput.tool_name !== "Bash") return {};

  const toolInput = preInput.tool_input as Record<string, unknown>;
  const command = String(toolInput?.command ?? "");

  const match = DANGEROUS_BASH_PATTERNS.find((pattern) => pattern.test(command));
  if (match) {
    return deny(
      preInput.hook_event_name,
      `comando Bash bloqueado por salvaguarda (patrón: ${match}): "${command}"`,
    );
  }
  return {};
};

/** Bloquea ediciones dentro de project/tests/** y cualquier ruta fuera de project/. */
export const blockTestAndOutOfScopeEdits: HookCallback = async (input) => {
  const preInput = input as PreToolUseHookInput;
  if (preInput.tool_name !== "Edit" && preInput.tool_name !== "Write") return {};

  const toolInput = preInput.tool_input as Record<string, unknown>;
  const filePath = String(toolInput?.file_path ?? "");
  if (!filePath) return {};

  if (isInsideTestsDir(filePath)) {
    return deny(
      preInput.hook_event_name,
      `no se permite editar archivos de test (${filePath}). Corrige la causa en el código de producto.`,
    );
  }
  if (isOutsideProject(filePath)) {
    return deny(
      preInput.hook_event_name,
      `ruta fuera del proyecto objetivo (${filePath}). El agente solo puede editar dentro de project/.`,
    );
  }
  return {};
};

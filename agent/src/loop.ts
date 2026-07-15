import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { query, type HookCallback } from "@anthropic-ai/claude-agent-sdk";
import { runTests, PROJECT_DIR } from "./runTests.ts";
import { computeSignature } from "./signature.ts";
import { blockDangerousBash, blockTestAndOutOfScopeEdits } from "./hooks.ts";
import { AttemptMemory, type Attempt } from "./memory.ts";
import { RunLogger } from "./logger.ts";

const MAX_ITERATIONS = 5;
const MAX_MINUTES = 10;
const NO_PROGRESS_LIMIT = 2;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGS_DIR = path.resolve(__dirname, "..", "..", "logs");
const runId = new Date().toISOString().replace(/[:.]/g, "-");

const logger = new RunLogger(path.join(LOGS_DIR, `run-${runId}.md`));
const memory = new AttemptMemory(path.join(LOGS_DIR, `memory-${runId}.json`));

/** Envuelve un hook puro para que también deje rastro en la bitácora cuando bloquea algo. */
function withLogging(hook: HookCallback, label: string): HookCallback {
  return async (input, toolUseId, ctx) => {
    const result = await hook(input, toolUseId, ctx);
    const decision = (result as any)?.hookSpecificOutput?.permissionDecision;
    if (decision === "deny") {
      logger.toolBlocked(label, (result as any).hookSpecificOutput.permissionDecisionReason ?? "sin razón");
    }
    return result;
  };
}

function buildPrompt(failing: string[], outputTail: string, memoryText: string): string {
  return `
Estás trabajando sobre el proyecto en ${PROJECT_DIR} (gestor de tareas TypeScript: Vite+React / Fastify / SQLite, tests con Vitest).

La suite de tests está en rojo. Esta es la salida REAL de \`npm test\` (no se te dan pistas adicionales, diagnostica desde aquí):

--- salida de tests (cola) ---
${outputTail}
--- fin salida ---

Tests actualmente fallando (${failing.length}):
${failing.map((f) => `- ${f}`).join("\n")}

${memoryText}

Instrucciones:
1. Diagnostica la causa real leyendo el código relevante (src/domain, src/api, src/db o src/web según aplique).
2. Corrige la causa en el código de PRODUCTO. Nunca edites archivos dentro de tests/**.
3. No debilites validaciones ni hardcodees el valor que el test espera: ataca la causa raíz, no el síntoma.
4. Aplica un cambio enfocado. Al final, resume en 2-3 líneas qué corregiste y por qué.
5. No ejecutes \`git push\` ni ningún comando destructivo.
`.trim();
}

async function runOneAttempt(failing: string[], outputTail: string): Promise<string> {
  const prompt = buildPrompt(failing, outputTail, memory.formatForPrompt());
  logger.prompt(prompt);

  const diagnosisParts: string[] = [];

  for await (const message of query({
    prompt,
    options: {
      cwd: PROJECT_DIR,
      allowedTools: ["Read", "Grep", "Glob", "Edit", "Bash"],
      permissionMode: "dontAsk",
      hooks: {
        PreToolUse: [
          { matcher: "Bash", hooks: [withLogging(blockDangerousBash, "Bash")] },
          { matcher: "Edit|Write", hooks: [withLogging(blockTestAndOutOfScopeEdits, "Edit/Write")] },
        ],
      },
    },
  })) {
    if (message.type === "assistant" && message.message?.content) {
      for (const block of message.message.content as any[]) {
        if ("text" in block && block.text) {
          logger.assistantText(block.text);
          diagnosisParts.push(block.text);
        }
        if ("name" in block) {
          logger.toolCall(block.name, block.input);
        }
      }
    }
  }

  return diagnosisParts.join(" ").slice(0, 500) || "(sin texto de razonamiento capturado)";
}

function outcomeFor(prevFailingCount: number | null, prevHash: string | null, sig: { hash: string; failures: string[] }): Attempt["outcome"] {
  if (prevHash === null) return "sigue-en-rojo";
  if (sig.hash === prevHash) return "sin-progreso";
  if (sig.failures.length < prevFailingCount!) return "progreso-parcial";
  return "sigue-en-rojo";
}

async function main() {
  logger.header({ maxIterations: MAX_ITERATIONS, maxMinutes: MAX_MINUTES, noProgressLimit: NO_PROGRESS_LIMIT });
  const start = Date.now();

  let prevHash: string | null = null;
  let prevFailingCount: number | null = null;

  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
    const elapsedMs = Date.now() - start;
    if (elapsedMs > MAX_MINUTES * 60 * 1000) {
      logger.budgetStop(`se agotaron los ${MAX_MINUTES} minutos antes de iniciar la iteración ${iteration}.`);
      console.log(`PRESUPUESTO AGOTADO (tiempo) antes de la iteración ${iteration}.`);
      process.exit(1);
    }

    logger.iterationStart(iteration, elapsedMs);
    const result = await runTests();
    const sig = computeSignature(result.output);
    logger.signature(sig.hash, sig.failures);
    logger.testResult(result.passed, sig.failures.length, result.output);

    if (result.passed) {
      if (memory.all().length > 0) memory.updateLastOutcome("verde");
      logger.success(iteration);
      console.log(`VERDE alcanzado en la iteración ${iteration}.`);
      process.exit(0);
    }

    if (memory.all().length > 0) {
      memory.updateLastOutcome(outcomeFor(prevFailingCount, prevHash, sig));
    }

    const repeats = memory.consecutiveSameSignature(sig.hash);
    if (repeats >= NO_PROGRESS_LIMIT) {
      logger.noProgressStop(sig.hash, repeats);
      logger.finalDiagnosis(
        `Sin progreso: la firma \`${sig.hash}\` se repitió ${repeats} veces seguidas sin cambiar. ` +
          `Tests aún fallando: ${sig.failures.join(", ")}. Se detiene el bucle para no seguir girando en vano; requiere intervención humana.`,
      );
      console.log("SIN PROGRESO: deteniendo con diagnóstico.");
      process.exit(1);
    }

    const outputTail = result.output.slice(-4000);
    const diagnosis = await runOneAttempt(sig.failures, outputTail);

    memory.add({
      iteration,
      signatureHash: sig.hash,
      failingTests: sig.failures,
      diagnosis,
      outcome: "sigue-en-rojo",
      timestamp: new Date().toISOString(),
    });

    prevHash = sig.hash;
    prevFailingCount = sig.failures.length;
  }

  logger.budgetStop(`se agotaron las ${MAX_ITERATIONS} iteraciones sin llegar a verde.`);
  const finalResult = await runTests();
  const finalSig = computeSignature(finalResult.output);
  memory.updateLastOutcome(outcomeFor(prevFailingCount, prevHash, finalSig));
  logger.finalDiagnosis(
    `Presupuesto de iteraciones agotado. Tests aún fallando: ${finalSig.failures.join(", ")}.`,
  );
  console.log("PRESUPUESTO AGOTADO (iteraciones): no se alcanzó el verde.");
  process.exit(1);
}

main().catch((err) => {
  console.error("Error inesperado en el bucle:", err);
  logger.finalDiagnosis(`Error inesperado: ${err instanceof Error ? err.stack : String(err)}`);
  process.exit(1);
});

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_DIR = path.resolve(__dirname, "..", "..", "project");

export interface TestResult {
  passed: boolean;
  exitCode: number | null;
  output: string;
  durationMs: number;
}

export function runTests(): Promise<TestResult> {
  const start = Date.now();
  return new Promise((resolve) => {
    const child = spawn("npm", ["test"], {
      cwd: PROJECT_DIR,
      shell: true,
      env: process.env,
    });

    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });

    child.on("close", (code) => {
      resolve({
        passed: code === 0,
        exitCode: code,
        output,
        durationMs: Date.now() - start,
      });
    });
  });
}

const isMain = path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? "");
if (isMain) {
  runTests().then((result) => {
    console.log(`passed=${result.passed} exitCode=${result.exitCode} (${result.durationMs}ms)`);
    console.log("--- output (last 2000 chars) ---");
    console.log(result.output.slice(-2000));
  });
}

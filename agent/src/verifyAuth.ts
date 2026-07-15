import "dotenv/config";
import { query } from "@anthropic-ai/claude-agent-sdk";

const hasOAuth = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN);
const hasApiKey = Boolean(process.env.ANTHROPIC_API_KEY);

if (!hasOAuth && !hasApiKey) {
  console.error(
    "Falta CLAUDE_CODE_OAUTH_TOKEN o ANTHROPIC_API_KEY en agent/.env",
  );
  process.exit(1);
}

console.log(`Auth detectada: ${hasOAuth ? "OAuth token" : "API key"}`);
console.log("Probando con una consulta minima...\n");

for await (const message of query({
  prompt: "Responde solo con la palabra: ok",
  options: { allowedTools: [] },
})) {
  if (message.type === "assistant" && message.message?.content) {
    for (const block of message.message.content) {
      if ("text" in block) console.log("Claude:", block.text);
    }
  } else if (message.type === "result") {
    console.log(`\nResultado: ${message.subtype}`);
  }
}

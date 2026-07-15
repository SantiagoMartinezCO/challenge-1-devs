# Agente self-healing

Agente autorreparable que mantiene en verde la suite del proyecto objetivo
(`../project`) **sin intervención humana**. Se invoca una vez, headless; mientras
los tests estén en rojo y quede presupuesto, **diagnostica → corrige la causa en el
código de producto → verifica → repite**, recuperándose de intentos fallidos y
dejando bitácora.

Construido sobre el **Claude Agent SDK** (`@anthropic-ai/claude-agent-sdk`), en
TypeScript, con arquitectura de **bucle externo**: el controlador (código
determinista) corre los tests y decide; el agente SDK sólo diagnostica y edita.

## Cómo funciona

```
┌── runLoop (código, determinista) ──────────────────────────────┐
│  1. npm test en ../project        → TestResult (exit + salida)  │
│  2. ¿verde? → corta con éxito (exit 0)                          │
│  3. firma del fallo (hash)        → detecta no-progreso         │
│  4. ¿presupuesto agotado / sin progreso? → corta con diagnóstico│
│  5. heal(salida, memoria)  ──►  Agent SDK  (diagnostica + Edit) │
│  6. vuelve a 1                                                  │
└────────────────────────────────────────────────────────────────┘
```

- **Presupuesto explícito:** 6 iteraciones · 10 min · 15 turnos/intento.
- **Detección de no-progreso:** si la *firma* del fallo (hash de los tests que
  fallan) no cambia en 2 intentos, se detiene con diagnóstico en vez de girar.
- **Memoria de intentos:** cada iteración recibe qué se probó antes y su resultado,
  para no repetir una corrección que ya falló.
- **Salvaguardas en código** (no en el prompt): mínimo privilegio vía `allowedTools`
  + `canUseTool` + hooks `PreToolUse` que **bloquean** `git push`/`git commit`,
  `rm -rf` y comandos destructivos, y **editar tests o cualquier cosa fuera de
  `project/src/`** (regla de integridad).
- **Bitácora incremental:** se escribe mientras corre en `runs/run-<timestamp>/`
  (`logbook.jsonl` estructurado + `transcript.md` legible). El token nunca se
  escribe: se censura.

## Requisitos

- Node LTS (ver `../project/.nvmrc`: versión 24).
- El proyecto objetivo instalado: `cd ../project && npm install`.

## Configuración del token

Elige **una** vía y ponla en `agent/.env` (ignorado por git; el secreto nunca al repo):

```bash
cp .env.example .env
# edita .env:
#   CLAUDE_CODE_OAUTH_TOKEN=...   (recomendado; genéralo con `claude setup-token`)
#   # o ANTHROPIC_API_KEY=...
```

## Ejecutar (headless, comando único)

```bash
cd agent
npm install
npm start
```

El agente corre solo hasta el verde o hasta agotar el presupuesto. Exit code:
`0` verde · `1` no-verde por presupuesto/no-progreso · `2` error/falta de token.

La corrida deja su evidencia en `agent/runs/run-<timestamp>/`.

> Para volver a probar desde el rojo inicial, revierte los cambios que el agente
> aplicó al target: `git checkout -- ../project/src`.

## Comandos

```bash
npm start        # corre el agente headless
npm test         # tests unitarios del agente (guards, signature, logbook)
npm run typecheck
```

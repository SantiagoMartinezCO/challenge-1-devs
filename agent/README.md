# Agente autorreparable

Agente headless construido con el **Claude Agent SDK** (TypeScript) que mantiene sana la
suite de tests de [`../project/`](../project/) sin intervención humana: corre los tests,
si fallan invoca al modelo con la salida real del fallo, verifica de nuevo y repite hasta
llegar a verde o agotar el presupuesto.

## Qué hace

1. Corre `npm test` dentro de `project/` y captura stdout/exit code real.
2. Si falla, calcula una **firma** del fallo (tests/archivos fallando) para detectar
   no-progreso entre iteraciones.
3. Invoca `query()` del Agent SDK con la salida real del test (sin pistas adicionales) más
   la **memoria de intentos previos**, para que no repita una corrección que ya falló.
4. El modelo diagnostica y edita únicamente **código de producto** dentro de `project/src/`
   — nunca los tests. Salvaguardas en código (`PreToolUse` hooks) bloquean `git push`,
   comandos destructivos y cualquier edición dentro de `project/tests/**` o fuera de
   `project/`.
5. Vuelve a correr los tests. Repite hasta verde o hasta agotar presupuesto.
6. Escribe una bitácora incremental (`../logs/run-*.md`) mientras corre, no al final.

## Presupuesto y parada

- Máximo **5 iteraciones** o **10 minutos**, lo que ocurra primero.
- **Corte por no-progreso:** si la firma del fallo se repite **2 veces seguidas**, se
  detiene con diagnóstico en vez de seguir intentando a ciegas.
- Al agotar cualquiera de los dos presupuestos sin llegar a verde, el proceso termina con
  código de salida `1` y deja el diagnóstico final en la bitácora.

## Configuración

1. Copia `.env.example` a `.env` dentro de esta carpeta y pega tu token:
   ```bash
   cp .env.example .env
   ```
   Completa **una** de las dos variables en `agent/.env`:
   ```
   CLAUDE_CODE_OAUTH_TOKEN=...   # generado con `claude setup-token`
   # o
   ANTHROPIC_API_KEY=...
   ```
   `agent/.env` está en `.gitignore`: el secreto nunca se commitea.

2. Instala dependencias (una sola vez):
   ```bash
   cd agent
   npm install
   ```

## Ejecutarlo (comando único, headless)

Desde Git Bash / la terminal integrada de VS Code:

```bash
cd agent
npm run heal
```

Al terminar imprime una de estas líneas:

- `VERDE alcanzado en la iteración N.` (exit code 0)
- `SIN PROGRESO: deteniendo con diagnóstico.` (exit code 1)
- `PRESUPUESTO AGOTADO (iteraciones|tiempo): no se alcanzó el verde.` (exit code 1)

La transcripción completa (razonamiento, herramientas usadas, resultado de tests por
iteración) queda en `../logs/run-<timestamp>.md`, y el historial estructurado de intentos
en `../logs/memory-<timestamp>.json`.

## Verificar la autenticación por separado

```bash
cd agent
npm run verify-auth
```

## Salvaguardas (en código, no en el prompt)

- `allowedTools`: solo `Read`, `Grep`, `Glob`, `Edit`, `Bash`.
- `permissionMode: "dontAsk"`: deniega automáticamente cualquier herramienta fuera de esa
  lista (mínimo privilegio, sin prompts interactivos).
- Hooks `PreToolUse` ([src/hooks.ts](src/hooks.ts)):
  - Bloquean `Bash` con `git push`, `--force`, `rm -rf`, `git reset --hard`, `git clean -f`.
  - Bloquean `Edit`/`Write` dentro de `project/tests/**` o fuera de `project/`.

# Nota — decisiones del agente

## Alcance

Agente autorreparable de **un** proyecto: mantiene en verde la suite de
`../project`. Arquitectura de **bucle externo** (recomendada): un controlador en
código corre los tests y decide; el agente SDK sólo diagnostica y edita el código
de producto. La verificación es del controlador (camino real: `npm test`), no del
modelo, así el "verde" no se puede fingir.

## Criterio de parada (presupuesto)

Explícito y justificado:

- **6 iteraciones máx.** — el target trae 4 fallas inyectadas; 6 da margen para un
  intento fallido sin caer en runaway.
- **10 minutos máx.** de reloj.
- **15 turnos por intento** (tope del SDK por `query`).

Se corta al primer verde (exit 0 del `npm test` real).

## Cómo evita el bucle infinito

Dos cortes independientes además del tope de iteraciones/tiempo:

1. **Firma del fallo:** cada rojo se reduce a un hash del conjunto de tests que
   fallan (normalizado, sin tiempos/colores). Es la "firma".
2. **No-progreso:** si tras un intento la firma **no cambia**, se cuenta como
   estancamiento; a las 2 iteraciones sin cambio, **se detiene con diagnóstico**
   en vez de reintentar lo mismo.

La **memoria de intentos** se reinyecta al prompt (diagnóstico previo + archivos
tocados + si movió la aguja) para que no repita una corrección que ya falló.

## Qué hace cuando no puede arreglar algo

No finge progreso: agota el presupuesto o detecta no-progreso y **para**, dejando
en la bitácora el último diagnóstico, la firma del fallo y los intentos hechos. El
exit code refleja el no-verde (`1`). Prefiere parar honesto a debilitar el test.

## Salvaguardas (en código, no en el prompt)

- **Mínimo privilegio:** el agente sólo dispone de `Read`/`Grep`/`Glob`/`Edit`/`Bash`;
  lo read-only se auto-aprueba, `Edit`/`Bash` pasan por `canUseTool`.
- **Bloqueos duros** (`canUseTool` + hook `PreToolUse`): `git push`/`git commit`,
  `rm -rf` y destructivos; y **editar tests o fuera de `project/src/`**. El agente
  no commitea ni pushea: eso es del humano.
- **Integridad reforzada en Bash:** el sandbox de rutas cubre `Edit/Write`, pero
  por Bash se cierran además los escapes de escritura (`>`/`>>`, `tee`, `sed -i`,
  `cp`/`mv`) y cualquier referencia a la suite (`tests/`, `*.test.*`). Limitación
  residual honesta: un intérprete con acceso a disco (`node -e`/`python -c`) puede
  escribir en teoría; se mitiga con el prompt de integridad y la regla de rutas de
  test, pero el cierre total sería quitarle Bash al agente (el controlador ya
  verifica; el agente no lo necesita para diagnosticar).
- **Hermético:** `settingSources: []` — no hereda config local del dev.
- **Secreto:** se inyecta por `.env` (git-ignored) y se **censura** en toda la
  bitácora.

## Qué faltó / próximos pasos

- La corrida real headless (Ola 3) requiere el token del operador en `agent/.env`;
  la transcripción se captura en esa corrida.
- Posible mejora: escalar de estrategia ante no-progreso (p.ej. subir turnos o dar
  una pista de alcance) antes de rendirse, en vez de sólo detenerse.
- El parser de firma es heurístico sobre la salida de vitest; si cambiara el
  reporter, conviene endurecerlo.

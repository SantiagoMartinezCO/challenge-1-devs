# Corrida del agente self-healing

Proyecto: C:\Users\FernandoAndrésTobarÁ\Documents\challenge-1-devs\project
Presupuesto: 6 iteraciones · 600s · 15 turnos/intento · stagnation=2

## Iteración 1
- tests: ROJO ✗ (exit 1) · fallando: 18
- firma: `b9f988c557c3`

### Agente sanador


> 🔧 Bash

> 🔧 Read `src/domain/metrics.ts`

> 🔧 Read `src/domain/tasks.ts`

> 🔧 Read `src/domain/auth.ts`
Diagnóstico:

1. **`countOverdue`** (metrics.ts): compara con `<=` en vez de `<`, por lo que cuenta tareas que vencen *hoy* como vencidas (debería ser estrictamente anterior a hoy).
2. **`completionRate`** (metrics.ts): usa `Math.floor` en vez de `Math.round`, dando 66 en lugar de 67 para 2/3.
3. **`ALLOWED_TRANSITIONS`** (tasks.ts): `doing` no tiene permitido pasar a `done`, falta la transición.
4. **`sortByPriority`** (tasks.ts): el comparador resta `a - b` (ascendente), da low→medium→high en vez de high→medium→low; falta invertir a `b - a`.
5. **`verifyPassword`** (auth.ts): `hashPassword` separa salt y hash con `:` pero `verifyPassword` los separa con `.`, por lo que siempre falla la verificación (esto también rompe login en api.test.ts, cascando en 401 en varios tests).

Aplico las correcciones:

> 🔧 Edit `src/domain/metrics.ts`

> 🔧 Edit `src/domain/metrics.ts`

> 🔧 Edit `src/domain/tasks.ts`

> 🔧 Edit `src/domain/tasks.ts`

> 🔧 Edit `src/domain/auth.ts`
Ahora ejecuto la suite para verificar:

> 🔧 Bash
Los 68 tests pasan. Resumen de las correcciones aplicadas en `src/domain/`:

1. **`metrics.ts` – `countOverdue`**: cambié `<=` por `<` para que una tarea que vence *hoy* no se cuente como vencida.
2. **`metrics.ts` – `completionRate`**: cambié `Math.floor` por `Math.round` para redondear correctamente (2/3 → 67, no 66).
3. **`tasks.ts` – `ALLOWED_TRANSITIONS`**: agregué `'done'` a las transiciones permitidas desde `'doing'` (faltaba la progresión doing → done).
4. **`tasks.ts` – `sortByPriority`**: invertí el comparador (`b - a` en vez de `a - b`) para ordenar de mayor a menor prioridad (high → medium → low) en lugar de ascendente.
5. **`auth.ts` – `verifyPassword`**: corregí el separador usado para partir el hash almacenado, de `'.'` a `':'`, coincidiendo con el formato producido por `hashPassword` (`salt:derivedKey`). Este bug también causaba en cascada los 401 en `api.test.ts`, ya que el login fallaba al verificar la contraseña.

- archivos editados: src/domain/metrics.ts, src/domain/tasks.ts, src/domain/auth.ts · turnos: 11 · bloqueos: 0

## Iteración 2
- tests: VERDE ✅ (exit 0) · fallando: 0
- firma: `green`

---
Parada: **green** · intentos: 1 · verde: true

---
fin de la corrida

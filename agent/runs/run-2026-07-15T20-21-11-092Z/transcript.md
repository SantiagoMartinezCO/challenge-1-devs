# Corrida del agente self-healing

Proyecto: C:\Users\FernandoAndrésTobarÁ\Documents\challenge-1-devs\project
Presupuesto: 6 iteraciones · 600s · 15 turnos/intento · stagnation=2

## Iteración 1
- tests: ROJO ✗ (exit 1) · fallando: 18
- firma: `b9f988c557c3`

### Agente sanador


> 🔧 Bash

> 🔧 Read /c/Users/FernandoAndrésTobarÁ/Documents/challenge-1-devs/project/src/domain/tasks.ts

> 🔧 Read /c/Users/FernandoAndrésTobarÁ/Documents/challenge-1-devs/project/src/domain/metrics.ts

> 🔧 Read /c/Users/FernandoAndrésTobarÁ/Documents/challenge-1-devs/project/src/domain/auth.ts
Diagnóstico:

1. **`auth.ts`**: `hashPassword` genera `"salt:derived"` (separador `:`) pero `verifyPassword` hace `stored.split('.')` (separador `.`). Nunca coinciden, así que la verificación de password siempre falla → falla login → 401 en cascada en casi todos los tests de `api.test.ts` que dependen del token.
2. **`tasks.ts`**: `ALLOWED_TRANSITIONS.doing` está vacío `[]`, debería permitir `'done'`. Rompe `applyStatusTransition`/`canTransition` para `doing -> done`.
3. **`tasks.ts`**: `sortByPriority` ordena ascendente (`a-b`) con rank high=2, lo que da low→high; se requiere high→low, o sea descendente (`b-a`).
4. **`metrics.ts`**: `countOverdue` usa `dueDate <= today` (incluye hoy) en vez de estrictamente antes (`< today`), y `completionRate` usa `Math.floor` en vez de `Math.round`.

Aplico las correcciones:

> 🔧 Edit /c/Users/FernandoAndrésTobarÁ/Documents/challenge-1-devs/project/src/domain/auth.ts

> 🔧 Edit /c/Users/FernandoAndrésTobarÁ/Documents/challenge-1-devs/project/src/domain/tasks.ts

> 🔧 Edit /c/Users/FernandoAndrésTobarÁ/Documents/challenge-1-devs/project/src/domain/tasks.ts

> 🔧 Edit /c/Users/FernandoAndrésTobarÁ/Documents/challenge-1-devs/project/src/domain/metrics.ts

> 🔧 Edit /c/Users/FernandoAndrésTobarÁ/Documents/challenge-1-devs/project/src/domain/metrics.ts
Ahora corro la suite para verificar.

> 🔧 Bash
Los 68 tests pasan. Resumen de las correcciones aplicadas en `src/domain/`:

1. **`auth.ts`**: `verifyPassword` separaba `stored` con `.` pero `hashPassword` lo genera con `:`, causando que la verificación fallara siempre. Corregido el delimitador para que coincida.
2. **`tasks.ts`**: `ALLOWED_TRANSITIONS.doing` estaba vacío, bloqueando la transición legítima `doing -> done`. Se agregó `'done'` a las transiciones permitidas desde `doing`.
3. **`tasks.ts`**: `sortByPriority` ordenaba ascendente en vez de descendente por prioridad; se invirtió el comparador (`b - a`) para lograr high -> medium -> low.
4. **`metrics.ts`**: `countOverdue` incluía el día actual (`<=`) en la comparación, contradiciendo la doc del propio código ("estrictamente antes de hoy"); se cambió a `<`. `completionRate` usaba `Math.floor` en vez de `Math.round`, dando resultados truncados en vez de redondeados.

La cascada de fallos 401/`Cannot read properties of undefined` en `api.test.ts` era consecuencia directa del bug de `verifyPassword` (login fallaba siempre), no un problema separado.

- archivos editados: ..\..\..\..\..\c\Users\FernandoAndrésTobarÁ\Documents\challenge-1-devs\project\src\domain\auth.ts, ..\..\..\..\..\c\Users\FernandoAndrésTobarÁ\Documents\challenge-1-devs\project\src\domain\tasks.ts, ..\..\..\..\..\c\Users\FernandoAndrésTobarÁ\Documents\challenge-1-devs\project\src\domain\metrics.ts · turnos: 11 · bloqueos: 0

## Iteración 2
- tests: VERDE ✅ (exit 0) · fallando: 0
- firma: `green`

---
Parada: **green** · intentos: 1 · verde: true

---
fin de la corrida

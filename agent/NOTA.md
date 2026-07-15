# Nota corta

**Alcance del agente.** Repara fallas en la capa de dominio puro y en la API del proyecto
objetivo (`project/src/domain`, `project/src/api`, etc.) a partir de la salida real de
`vitest run`, sin pistas adicionales. No toca el front (`src/web`) ni el esquema de datos;
si la falla estuviera ahí, el mismo bucle aplicaría pero no se probó ese caso en esta
ejecución porque las fallas inyectadas cayeron en `src/domain`.

**Criterio de parada.** Tres salidas posibles, todas explícitas en código (`agent/src/loop.ts`):
verde (`exitCode 0`), presupuesto agotado (5 iteraciones o 10 minutos, lo primero que
ocurra), o corte por no-progreso (misma firma de fallo 2 veces seguidas). Nunca "se queda
girando": siempre termina en uno de esos tres estados y lo deja escrito en la bitácora.

**Cómo evito el bucle infinito.** Dos mecanismos independientes: (1) un contador de
iteraciones y un reloj de pared (`Date.now() - start`) chequeados al inicio de cada vuelta;
(2) una firma hash de qué tests fallan — si dos iteraciones consecutivas producen la misma
firma, el bucle asume que la corrección no cambió nada real y se detiene en vez de gastar
el resto del presupuesto repitiendo el mismo intento.

**Qué hace cuando no puede arreglar algo.** Se detiene (no sigue intentando a ciegas) y
escribe en la bitácora (`finalDiagnosis`) qué tests seguían fallando y por qué se cortó
(no-progreso o presupuesto), para que una persona retome desde ahí. No hay ningún camino
en el código que le permita "forzar" el verde: los hooks bloquean editar `tests/**`, y el
prompt instruye explícitamente a no debilitar validaciones ni hardcodear el valor esperado.

**Qué faltó por tiempo.**
- No hay reintento con estrategia explícitamente distinta tras un no-progreso (el mensaje
  de la firma repetida se le pasa al modelo vía memoria, pero no hay un "modo B" de
  diagnóstico programado aparte del propio razonamiento del modelo).
- El presupuesto de tiempo se chequea solo al inicio de cada iteración, no dentro de una
  iteración larga; con 5 iteraciones y llamadas típicas de ~1 min esto no fue un problema
  en la ejecución real, pero en teoría una iteración podría exceder el minuto 10 antes de
  cortar.
- No se corrió el agente contra una segunda falla inyectada distinta para confirmar
  generalización — solo hay una transcripción real disponible (la de esta ejecución).
- No hay tests automatizados del propio agente (runTests.ts, signature.ts, memory.ts se
  verificaron manualmente con scripts temporales durante el desarrollo, no quedaron como
  suite permanente).

**Resultado real de la ejecución documentada:** 18/68 tests rojos → diagnóstico de 5 bugs
reales de causa raíz en una sola iteración (contrato de transición de estado, comparador de
orden invertido, límite de fecha, redondeo, y un mismatch de separador `:`/`.` entre
`hashPassword`/`verifyPassword` que rompía todo login) → 68/68 verde confirmado de forma
independiente en la iteración 2. Ver [`../logs/run-2026-07-15T22-20-36-392Z.md`](../logs/run-2026-07-15T22-20-36-392Z.md).

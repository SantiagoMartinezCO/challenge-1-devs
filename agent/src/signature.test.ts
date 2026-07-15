import { describe, it, expect } from 'vitest';
import { parseFailures, stripAnsi } from './signature';

// Sample realista de vitest (run/verbose) con `math > subtracts` y
// `math > multiplies` fallando. Las duraciones (12ms/3ms/2ms/120ms) son las
// que varían entre corridas.
const runVariantA = `
 RUN  v4.1.10

 ❯ tests/math.test.ts (3 tests | 2 failed) 12ms
   ✓ math > adds 1ms
   × math > subtracts 3ms
   × math > multiplies 2ms

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/math.test.ts > math > subtracts
AssertionError: expected 4 to be 5
 FAIL  tests/math.test.ts > math > multiplies
AssertionError: expected 6 to be 8

 Test Files  1 failed (1)
      Tests  2 failed | 1 passed (3)
   Duration  120ms
`;

// Mismo conjunto de fallos, sólo cambian los tiempos.
const runVariantB = `
 RUN  v4.1.10

 ❯ tests/math.test.ts (3 tests | 2 failed) 47ms
   ✓ math > adds 5ms
   × math > subtracts 9ms
   × math > multiplies 8ms

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/math.test.ts > math > subtracts
AssertionError: expected 4 to be 5
 FAIL  tests/math.test.ts > math > multiplies
AssertionError: expected 6 to be 8

 Test Files  1 failed (1)
      Tests  2 failed | 1 passed (3)
   Duration  389ms
`;

// Conjunto DISTINTO: falla `math > divides` en vez de las anteriores.
const runDifferentSet = `
 RUN  v4.1.10

 ❯ tests/math.test.ts (3 tests | 1 failed) 15ms
   ✓ math > adds 1ms
   ✓ math > subtracts 2ms
   × math > divides 4ms

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/math.test.ts > math > divides
AssertionError: expected Infinity to be 0

 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
   Duration  95ms
`;

describe('parseFailures', () => {
  it('Caso A: mismo conjunto de fallos con tiempos distintos ⇒ mismo hash', () => {
    // Arrange / Act
    const a = parseFailures(runVariantA);
    const b = parseFailures(runVariantB);

    // Assert
    expect(a.failingTests).toEqual(b.failingTests);
    expect(a.hash).toBe(b.hash);
    expect(a.failingTests).toContain('math > subtracts');
    expect(a.failingTests).toContain('math > multiplies');
  });

  it('Caso B: conjuntos de fallos distintos ⇒ hash distinto', () => {
    // Arrange / Act
    const same = parseFailures(runVariantA);
    const different = parseFailures(runDifferentSet);

    // Assert
    expect(different.failingTests).toContain('math > divides');
    expect(different.hash).not.toBe(same.hash);
  });

  it('el hash es determinista para la misma entrada', () => {
    expect(parseFailures(runVariantA).hash).toBe(parseFailures(runVariantA).hash);
  });

  it('fallback: sin tests reconocibles firma estable pese a tiempos distintos', () => {
    const withTime = 'Error: boom\n   Duration  120ms\n';
    const otherTime = 'Error: boom\n   Duration  873ms\n';

    expect(parseFailures(withTime).failingTests).toEqual([]);
    expect(parseFailures(withTime).hash).toBe(parseFailures(otherTime).hash);
  });
});

describe('stripAnsi', () => {
  it('Caso C: remueve códigos de color ANSI', () => {
    // Arrange
    const colored = '\x1b[31m× math > subtracts\x1b[0m 3ms';

    // Act
    const plain = stripAnsi(colored);

    // Assert
    expect(plain).toBe('× math > subtracts 3ms');
    expect(plain).not.toContain('\x1b');
  });

  it('un conjunto coloreado firma igual que su equivalente sin color', () => {
    const coloured = runVariantA.replace(/×/g, '\x1b[31m×\x1b[0m');

    expect(parseFailures(coloured).hash).toBe(parseFailures(runVariantA).hash);
  });
});

import { describe, it, expect } from 'vitest';
import { redact } from './logbook';

describe('redact', () => {
  it('reemplaza el secreto por el marcador «REDACTED»', () => {
    const out = redact('token abc123 fin', ['abc123']);
    expect(out).not.toContain('abc123');
    expect(out).toContain('«REDACTED»');
  });

  it('no rompe con secretos vacíos', () => {
    const out = redact('texto sin cambios', ['']);
    expect(out).toBe('texto sin cambios');
  });

  it('reemplaza todas las ocurrencias del secreto', () => {
    const out = redact('abc123 y de nuevo abc123', ['abc123']);
    expect(out).not.toContain('abc123');
    expect(out.match(/«REDACTED»/g)?.length).toBe(2);
  });

  it('censura múltiples secretos distintos', () => {
    const out = redact('user tok-1 pass tok-2', ['tok-1', 'tok-2']);
    expect(out).not.toContain('tok-1');
    expect(out).not.toContain('tok-2');
    expect(out.match(/«REDACTED»/g)?.length).toBe(2);
  });
});

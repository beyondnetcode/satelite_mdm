import { describe, expect, it } from 'vitest';
import { civilDateIn } from './regional.ts';

describe('civilDateIn: el «hoy» de las vigencias (G-731)', () => {
  // 03:30 UTC: en Lima y en Santiago de invierno aún es el día anterior; en Madrid, no.
  const JUNE = Date.parse('2026-06-15T03:30:00Z');

  it.each([
    ['America/Lima', '2026-06-14'],
    ['America/Santiago', '2026-06-14'],
    ['Europe/Madrid', '2026-06-15'],
  ])('en %s es el %s', (zone, day) => {
    expect(civilDateIn(zone, JUNE)).toBe(day);
  });

  it('sigue el horario de verano de la zona', () => {
    expect(civilDateIn('America/Santiago', Date.parse('2026-01-15T03:30:00Z'))).toBe('2026-01-15');
  });

  it('sin zona, o con una que no existe, es el día de Lima, como en `mdm-api`', () => {
    expect(civilDateIn(null, JUNE)).toBe('2026-06-14');
    expect(civilDateIn('America/Atlantida', JUNE)).toBe('2026-06-14');
  });
});

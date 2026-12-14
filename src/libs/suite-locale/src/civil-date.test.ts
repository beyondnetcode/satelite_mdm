import { describe, expect, it } from 'vitest';
import { displayDate, readIsoDate, toIsoDate } from './civil-date.ts';

describe('fechas civiles AAAA-MM-DD', () => {
  it('lee solo fechas que existen y las escribe con ceros', () => {
    expect(readIsoDate('2026-02-28')).toEqual({ year: 2026, month: 2, day: 28 });
    expect(readIsoDate('2026-02-30')).toBeNull();
    expect(readIsoDate('28/02/2026')).toBeNull();
    expect(toIsoDate({ year: 2026, month: 3, day: 5 })).toBe('2026-03-05');
  });

  it('muestra dd/mm/aaaa y deja tal cual lo que no es una fecha', () => {
    expect(displayDate('2026-10-18')).toBe('18/10/2026');
    expect(displayDate('18/10')).toBe('18/10');
  });
});

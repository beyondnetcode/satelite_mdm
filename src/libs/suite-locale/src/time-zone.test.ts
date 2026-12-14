import { describe, expect, it } from 'vitest';
import { LIMA, limaInstant, nowInLima } from './time-zone.ts';

describe('limaInstant: una fecha y hora de Lima como instante', () => {
  it('lleva el desfase de Lima calculado con su zona IANA, no un literal', () => {
    expect(LIMA).toBe('America/Lima');
    expect(limaInstant('2026-10-24', '14:00')).toBe('2026-10-24T14:00:00-05:00');
  });

  it('el instante es la misma hora de pared en Lima, también a medianoche y en el cambio de año', () => {
    for (const [date, time] of [
      ['2026-11-19', '00:00'],
      ['2026-12-31', '23:59'],
      ['2027-01-01', '00:30'],
    ] as const) {
      const instant = limaInstant(date, time);
      const shown = new Intl.DateTimeFormat('sv-SE', { timeZone: LIMA, dateStyle: 'short', timeStyle: 'short' }).format(new Date(instant));
      expect(shown).toBe(`${date} ${time}`);
    }
  });

  it('en 1994 Lima tuvo horario de verano (UTC-4): el desfase sale de la regla de ESA fecha', () => {
    expect(limaInstant('1994-02-15', '12:00')).toBe('1994-02-15T12:00:00-04:00');
    expect(limaInstant('1994-06-15', '12:00')).toBe('1994-06-15T12:00:00-05:00');
  });
});

describe('nowInLima: la fecha y la hora de pared de Lima', () => {
  it('a las 03:30 UTC en Lima aún es el día anterior', () => {
    expect(nowInLima(new Date('2026-11-19T03:30:00Z'))).toEqual({ date: '2026-11-18', time: '22:30' });
  });

  it('la medianoche de Lima es 00:00, no 24:00', () => {
    expect(nowInLima(new Date('2026-11-19T05:00:00Z'))).toEqual({ date: '2026-11-19', time: '00:00' });
  });
});

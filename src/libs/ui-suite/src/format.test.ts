import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Un instante se guarda en UTC y se pinta en la zona del navegador (D-061 de `satelite_ssm`). Aquí el equipo está en Madrid y no en Lima:
 * si algún formateador vuelve a fijar un país, estas pruebas caen.
 */
const NORMAL_ZONE = process.env.TZ;

describe('un navegador en Madrid', () => {
  beforeEach(() => {
    process.env.TZ = 'Europe/Madrid';
    vi.resetModules();
  });
  afterEach(() => {
    process.env.TZ = NORMAL_ZONE;
  });

  it('muestra la hora de Madrid y agrupa por el día de Madrid', async () => {
    const { formatDate, formatRelativeDateTime, formatTime, localDay } = await import('./format.ts');
    // 23:30 UTC del 14 ya es la 1:30 del 15 en Madrid.
    const instant = '2026-10-14T23:30:00Z';
    expect(localDay(instant)).toBe('2026-10-15');
    expect(formatDate(instant)).toMatch(/^15 oct/);
    expect(formatTime(instant)).toMatch(/^1:30/);
    expect(formatRelativeDateTime(instant, new Date('2026-10-15T10:00:00Z'))).toMatch(/^hoy 1:30/);
  });

  it('«ayer» es el día anterior del calendario, también cuando el cambio de hora hace un día de 25 horas', async () => {
    const { formatRelativeDateTime } = await import('./format.ts');
    // El 25/10/2026 Madrid retrasa el reloj: a las 23:30 del 25, 24 horas antes son las 0:30 del mismo 25.
    expect(formatRelativeDateTime('2026-10-24T10:00:00Z', new Date('2026-10-25T22:30:00Z'))).toMatch(/^ayer 12:00/);
  });

  it('una fecha civil no se mueve de día', async () => {
    const { formatCivilDate } = await import('./format.ts');
    expect(formatCivilDate('2026-10-18')).toBe('18/10/2026');
  });

  it('un instante ilegible se dice con un guion, no con el texto que llegó', async () => {
    const { formatDate, INVALID_INSTANT_TEXT } = await import('./format.ts');
    expect(formatDate('no-es-fecha')).toBe(INVALID_INSTANT_TEXT);
  });
});

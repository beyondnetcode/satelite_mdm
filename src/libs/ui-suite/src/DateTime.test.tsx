import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DateTime } from './DateTime.tsx';
import { INVALID_INSTANT_TEXT, formatInstant } from './format.ts';

/** 25/11/2026 19:26:05 en Lima (UTC-5): el instante de la captura del propietario, con segundos. */
const INSTANT = '2026-11-26T00:26:05Z';
const LIMA = 'America/Lima';

describe('formatInstant (D-1072): fecha y hora con segundos en la región del navegador', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('en es-PE pinta la fecha y la hora con segundos de esa región', () => {
    const text = formatInstant(INSTANT, { locales: 'es-PE', timeZone: LIMA });
    expect(text).toMatch(/25 nov\.? 2026/);
    expect(text).toMatch(/7:26:05/);
    expect(text).not.toContain('2026-11-26T');
  });

  it('en en-US pinta el orden y el reloj de esa región, también con segundos', () => {
    const text = formatInstant(INSTANT, { locales: 'en-US', timeZone: LIMA });
    expect(text).toMatch(/Nov 25, 2026/);
    expect(text).toMatch(/7:26:05\sPM/);
  });

  it('la región por omisión es la del navegador (navigator.languages), no una fija', () => {
    vi.stubGlobal('navigator', { languages: ['en-US'] });
    expect(formatInstant(INSTANT, { timeZone: LIMA })).toBe(formatInstant(INSTANT, { locales: 'en-US', timeZone: LIMA }));
    vi.stubGlobal('navigator', { languages: ['es-PE', 'es'] });
    expect(formatInstant(INSTANT, { timeZone: LIMA })).toBe(formatInstant(INSTANT, { locales: 'es-PE', timeZone: LIMA }));
  });

  it('la zona es la que se indica: el mismo instante en Madrid es otra hora', () => {
    expect(formatInstant(INSTANT, { locales: 'es-PE', timeZone: 'Europe/Madrid' })).toMatch(/26 nov\.? 2026.*1:26:05/);
  });

  it('en una columna de listado baja al minuto (D-1084): sin segundos, misma fecha y zona', () => {
    const text = formatInstant(INSTANT, { locales: 'es-PE', timeZone: LIMA, precision: 'minutes' });
    expect(text).toMatch(/25 nov\.? 2026/);
    expect(text).toMatch(/7:26/);
    expect(text).not.toMatch(/7:26:05/);
  });

  it('`DateTime` con precision="minutes" conserva el instante exacto en `dateTime`', () => {
    render(<DateTime instant={INSTANT} locales="es-PE" timeZone={LIMA} precision="minutes" />);
    const time = screen.getByText(/7:26/);
    expect(time).toHaveAttribute('dateTime', INSTANT);
    expect(time.textContent).not.toMatch(/:05/);
  });

  it('un instante inválido no se pinta crudo', () => {
    expect(formatInstant('no-es-una-fecha', { locales: 'es-PE' })).toBe(INVALID_INSTANT_TEXT);
  });
});

describe('<DateTime> (D-1072)', () => {
  it('pinta el texto formateado y deja el ISO solo en el atributo dateTime de <time>', () => {
    const { container } = render(<DateTime instant={INSTANT} locales="es-PE" timeZone={LIMA} />);
    const time = container.querySelector('time');
    expect(time).not.toBeNull();
    expect(time?.getAttribute('datetime')).toBe(INSTANT);
    expect(time?.textContent).toMatch(/7:26:05/);
    expect(screen.queryByText(INSTANT)).toBeNull();
  });

  it('en en-US el mismo instante sale con el reloj de 12 horas y segundos', () => {
    render(<DateTime instant={INSTANT} locales="en-US" timeZone={LIMA} />);
    expect(screen.getByText(/Nov 25, 2026, 7:26:05\sPM/)).toBeInTheDocument();
  });
});

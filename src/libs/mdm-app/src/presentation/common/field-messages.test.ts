import { describe, expect, it } from 'vitest';
import { describeSchemePattern, schemeFailureText, schemeFormatHelp, schemeFormatSummary, schemeFormatText, schemeHint } from './field-messages.ts';

describe('formato de un esquema, generado desde su patrón (U9)', () => {
  it.each([
    ['^[0-9]{11}$', '11 dígitos'],
    ['^[0-9]{8}$', '8 dígitos'],
    ['^[0-9]{13}$', '13 dígitos'],
    ['^[0-9]{6,8}$', 'de 6 a 8 dígitos'],
    ['^[0-9]{7,8}[0-9K]$', 'de 8 a 9 caracteres, con dígitos y letras'],
    ['^\\d{9}$', '9 dígitos'],
    ['^[A-Z]{2}[0-9]{4}$', '6 caracteres, con dígitos y letras'],
  ])('%s → %s', (pattern, expected) => {
    expect(describeSchemePattern(pattern)).toBe(expected);
  });

  it('un patrón que no sabe describir no inventa: cae al nombre del esquema y no ofrece ayuda', () => {
    expect(describeSchemePattern('^(?:A|B)+$')).toBeNull();
    expect(describeSchemePattern('[0-9]{11}')).toBeNull();
    expect(schemeFormatHelp('^(?:A|B)+$')).toBeUndefined();
    expect(schemeHint('^(?:A|B)+$', 'Documento X')).toBe('Revisa el formato de Documento X.');
  });

  it('la ayuda previa y el mensaje de error salen del mismo patrón', () => {
    expect(schemeFormatHelp('^[0-9]{11}$')).toBe('Formato: 11 dígitos.');
    expect(schemeHint('^[0-9]{11}$', 'RUC')).toBe('El formato no es válido: se esperan 11 dígitos, sin puntos ni guiones.');
  });
});

describe('formato de un esquema administrable: pista, patrón o longitud', () => {
  const base = { name: 'CUIT', pattern: null, minLength: 3, maxLength: 5, formatHint: null, example: null } as const;

  it('la pista del esquema y su ejemplo mandan sobre lo que sale del patrón', () => {
    const scheme = { ...base, pattern: '^[0-9]{3,5}$', formatHint: 'Entre 3 y 5 dígitos.', example: '1234' };
    expect(schemeFormatText(scheme)).toBe('Formato: Entre 3 y 5 dígitos. Ejemplo: 1234.');
    expect(schemeFailureText(scheme)).toBe('El formato no es válido. Entre 3 y 5 dígitos. Ejemplo: 1234.');
    expect(schemeFormatSummary(scheme)).toBe('Entre 3 y 5 dígitos');
  });

  it('sin pista, el patrón que se sabe describir; sin patrón, la longitud', () => {
    expect(schemeFormatText({ ...base, pattern: '^[0-9]{11}$', minLength: 11, maxLength: 11 })).toBe('Formato: 11 dígitos.');
    expect(schemeFormatText(base)).toBe('Formato: de 3 a 5 caracteres.');
    expect(schemeFailureText(base)).toBe('El formato no es válido: se esperan de 3 a 5 caracteres, sin puntos ni guiones.');
    expect(schemeFormatSummary({ ...base, minLength: 4, maxLength: 4 })).toBe('4 caracteres');
  });

  it('un patrón complejo sin pista no se describe: el mensaje remite al nombre y la ayuda cae a la longitud', () => {
    const scheme = { ...base, pattern: '^(?:A|B)+$' };
    expect(schemeFailureText(scheme)).toBe('Revisa el formato de CUIT.');
    expect(schemeFormatText(scheme)).toBe('Formato: de 3 a 5 caracteres.');
  });
});

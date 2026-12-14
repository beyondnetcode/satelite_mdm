import { describe, expect, it } from 'vitest';
import { PORT_FUNCTION_CHOICES, toggleFunction, unLocodeOf, validateNewPort, validatePortAttributes, willBeUsable, type NewPortDraft } from './port-form.ts';

const VALID: NewPortDraft = {
  countryCode: 'PE',
  locationPart: 'xyz',
  officialName: 'Puerto de prueba',
  parentId: '00000000-0000-4000-8000-000000000001',
  functions: ['SEAPORT'],
  uneceStatus: 'RQ',
  uneceStatusDate: '2026-11-03',
  iataCode: '',
  reason: 'Aún no figura en UNECE',
};

describe('formulario de puerto (D-CEX-10; US-CEX-022 y 023)', () => {
  it('el UN/LOCODE es el país fijo y tres letras o dígitos del 2 al 9', () => {
    expect(unLocodeOf('PE', ' xy z')).toBe('PEXYZ');
    expect(validateNewPort(VALID)).toEqual({});
    expect(validateNewPort({ ...VALID, locationPart: '1AB' }).locationPart).toBe('format');
    expect(validateNewPort({ ...VALID, locationPart: '' }).locationPart).toBe('required');
  });

  it('exige país, nombre, división, una función, estado con su fecha y motivo', () => {
    expect(validateNewPort({ ...VALID, countryCode: null, officialName: ' ', parentId: null, functions: [], uneceStatus: null, uneceStatusDate: '', reason: '' })).toEqual({
      countryCode: 'required',
      officialName: 'required',
      parentId: 'required',
      functions: 'required',
      uneceStatus: 'required',
      uneceStatusDate: 'required',
      reason: 'required',
    });
    expect(validateNewPort({ ...VALID, iataCode: 'LI' }).iataCode).toBe('format');
  });

  it('la corrección no exige la fecha, pero sí funciones y motivo', () => {
    expect(validatePortAttributes({ functions: ['SEAPORT'], uneceStatus: 'AI', uneceStatusDate: '', iataCode: 'pio', reason: 'x' })).toEqual({});
    expect(validatePortAttributes({ functions: [], uneceStatus: 'AI', uneceStatusDate: '', iataCode: '', reason: '' })).toEqual({ functions: 'required', reason: 'required' });
  });

  it('la frontera heredada no se ofrece y la ayuda anticipa la validez para documentos', () => {
    expect(PORT_FUNCTION_CHOICES).not.toContain('BORDER_CROSSING');
    expect(willBeUsable('AI', ['SEAPORT'])).toBe(true);
    expect(willBeUsable('RQ', ['SEAPORT'])).toBe(false);
    expect(willBeUsable('AI', ['NOT_OFFICIAL'])).toBe(false);
    expect(toggleFunction(toggleFunction([], 'AIRPORT'), 'SEAPORT')).toEqual(['SEAPORT', 'AIRPORT']);
    expect(toggleFunction(['SEAPORT', 'AIRPORT'], 'SEAPORT')).toEqual(['AIRPORT']);
  });
});

import type { IdentifierScheme } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import {
  draftFromIdentifierScheme,
  emptyIdentifierSchemeDraft,
  isIdentifierSchemeDraftDirty,
  toCreateIdentifierSchemeRequest,
  toIdentifierSchemeInput,
  validateIdentifierSchemeDraft,
  type IdentifierSchemeDraft,
} from './identifier-scheme-form.ts';

const CREATING = { creating: true, takenCodes: ['PE-RUC', 'CL-RUT'] } as const;
const EDITING = { creating: false, takenCodes: [] } as const;

function draft(overrides: Partial<IdentifierSchemeDraft> = {}): IdentifierSchemeDraft {
  return { ...emptyIdentifierSchemeDraft('AR'), code: 'ar-cuit', name: 'CUIT', minLength: '11', maxLength: '11', ...overrides };
}

describe('formulario del tipo de documento: validación local', () => {
  it('un borrador mínimo es válido: país, código, nombre y longitud', () => {
    expect(validateIdentifierSchemeDraft(draft(), CREATING)).toEqual({});
  });

  it('en el alta exige país, código y nombre; al editar el código no se valida', () => {
    const empty = validateIdentifierSchemeDraft(emptyIdentifierSchemeDraft(), CREATING);
    expect(empty).toMatchObject({
      countryCode: { kind: 'required' },
      code: { kind: 'required' },
      name: { kind: 'required' },
      minLength: { kind: 'required' },
      maxLength: { kind: 'required' },
    });
    expect(validateIdentifierSchemeDraft(draft({ code: '' }), EDITING)).toEqual({});
  });

  it('el código lleva el país y un guion; no se reutiliza ni siquiera el de uno desactivado', () => {
    expect(validateIdentifierSchemeDraft(draft({ code: 'cuit' }), CREATING).code).toEqual({ kind: 'code_format' });
    expect(validateIdentifierSchemeDraft(draft({ code: 'pe-cuit' }), CREATING).code).toEqual({ kind: 'country_mismatch' });
    expect(validateIdentifierSchemeDraft(draft({ countryCode: 'PE', code: ' pe ruc ' }), CREATING).code).toEqual({ kind: 'code_format' });
    expect(validateIdentifierSchemeDraft(draft({ countryCode: 'PE', code: 'pe-ruc' }), CREATING).code).toEqual({ kind: 'taken' });
  });

  it('la longitud va de 1 a 50 y la mínima no supera a la máxima', () => {
    expect(validateIdentifierSchemeDraft(draft({ minLength: '0' }), CREATING).minLength).toEqual({ kind: 'length_invalid' });
    expect(validateIdentifierSchemeDraft(draft({ maxLength: '51' }), CREATING).maxLength).toEqual({ kind: 'length_invalid' });
    expect(validateIdentifierSchemeDraft(draft({ minLength: '12' }), CREATING).maxLength).toEqual({ kind: 'length_invalid' });
    expect(validateIdentifierSchemeDraft(draft({ minLength: 'x' }), CREATING).minLength).toEqual({ kind: 'length_invalid' });
  });

  it('el patrón es opcional, pero si viene debe estar anclado y ser portable', () => {
    expect(validateIdentifierSchemeDraft(draft({ pattern: '' }), CREATING).pattern).toBeUndefined();
    expect(validateIdentifierSchemeDraft(draft({ pattern: '^[0-9]{11}$' }), CREATING).pattern).toBeUndefined();
    expect(validateIdentifierSchemeDraft(draft({ pattern: '[0-9]{11}' }), CREATING).pattern).toEqual({ kind: 'pattern_invalid', reason: 'not_anchored' });
    expect(validateIdentifierSchemeDraft(draft({ pattern: '^(?=1)[0-9]+$' }), CREATING).pattern).toEqual({ kind: 'pattern_invalid', reason: 'unsupported' });
    expect(validateIdentifierSchemeDraft(draft({ pattern: '^\\d{11}$' }), CREATING).pattern).toEqual({ kind: 'pattern_invalid', reason: 'unsupported' });
    expect(validateIdentifierSchemeDraft(draft({ pattern: '^[0-9$' }), CREATING).pattern).toEqual({ kind: 'pattern_invalid', reason: 'invalid_syntax' });
  });

  it('el ejemplo debe cumplir el propio esquema, normalizado (sin guiones ni espacios)', () => {
    const base = { pattern: '^[0-9]{11}$' };
    expect(validateIdentifierSchemeDraft(draft({ ...base, example: '30-12345678-9' }), CREATING).example).toBeUndefined();
    expect(validateIdentifierSchemeDraft(draft({ ...base, example: '123' }), CREATING).example).toEqual({ kind: 'example_invalid' });
    // Con el patrón roto no se juzga el ejemplo: ya hay un error más útil.
    expect(validateIdentifierSchemeDraft(draft({ pattern: '^[0-9$', example: '123' }), CREATING).example).toBeUndefined();
  });

  it('exige al menos un tipo de parte y valida el código ICD', () => {
    expect(validateIdentifierSchemeDraft(draft({ organization: false, person: false }), CREATING).allowedPartyTypes).toEqual({ kind: 'required' });
    expect(validateIdentifierSchemeDraft(draft({ iso6523Icd: '12' }), CREATING).iso6523Icd).toEqual({ kind: 'icd_format' });
    expect(validateIdentifierSchemeDraft(draft({ iso6523Icd: '0060' }), CREATING).iso6523Icd).toBeUndefined();
  });
});

describe('formulario del tipo de documento: cuerpos', () => {
  it('C-14: normaliza el código, recorta, convierte vacíos en null y normaliza el ejemplo', () => {
    const request = toCreateIdentifierSchemeRequest(
      draft({ code: ' ar-cuit ', name: ' CUIT ', issuingAuthority: ' ', pattern: ' ^[0-9]{11}$ ', example: '30-12345678-9', isFiscal: true, person: true }),
    );
    expect(request).toEqual({
      code: 'AR-CUIT',
      countryCode: 'AR',
      name: 'CUIT',
      issuingAuthority: null,
      pattern: '^[0-9]{11}$',
      minLength: 11,
      maxLength: 11,
      isFiscal: true,
      allowedPartyTypes: ['ORGANIZATION', 'PERSON'],
      formatHint: null,
      example: '30123456789',
      iso6523Icd: null,
    });
  });

  it('C-15: sin código ni país', () => {
    expect(Object.keys(toIdentifierSchemeInput(draft()))).not.toContain('code');
    expect(Object.keys(toIdentifierSchemeInput(draft()))).not.toContain('countryCode');
  });

  it('ida y vuelta desde un esquema leído, y «sucio» solo si cambió algo', () => {
    const scheme: IdentifierScheme = {
      createdAt: '2026-10-26T00:00:00.000+00:00',
      createdBy: 'carga-inicial',
      updatedAt: null,
      updatedBy: null,
      code: 'CL-RUT',
      countryCode: 'CL',
      name: 'Rol Único Tributario',
      issuingAuthority: 'SII',
      pattern: '^[0-9]{7,8}[0-9K]$',
      minLength: 8,
      maxLength: 9,
      isFiscal: true,
      iso6523Icd: null,
      allowedPartyTypes: ['ORGANIZATION', 'PERSON'],
      formatHint: null,
      example: null,
      isActive: true,
      version: 1,
    };
    const initial = draftFromIdentifierScheme(scheme);
    expect(initial).toMatchObject({ minLength: '8', maxLength: '9', organization: true, person: true, pattern: '^[0-9]{7,8}[0-9K]$' });
    expect(toIdentifierSchemeInput(initial)).toMatchObject({ name: 'Rol Único Tributario', minLength: 8, maxLength: 9, allowedPartyTypes: ['ORGANIZATION', 'PERSON'] });
    expect(isIdentifierSchemeDraftDirty(initial, initial)).toBe(false);
    expect(isIdentifierSchemeDraftDirty(initial, { ...initial, formatHint: 'x' })).toBe(true);
  });
});

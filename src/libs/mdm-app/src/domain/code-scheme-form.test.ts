import { describe, expect, it } from 'vitest';
import { draftFromCodeScheme, emptyCodeSchemeDraft, isCodeSchemeDraftDirty, toRegisterCodeSchemeRequest, validateCodeSchemeDraft, type CodeSchemeDraft } from './code-scheme-form.ts';

const RULES = { creating: true, takenCodes: ['UBIGEO-INEI'], minMaxLength: null };

function draft(overrides: Partial<CodeSchemeDraft> = {}): CodeSchemeDraft {
  return {
    ...emptyCodeSchemeDraft(),
    code: 'ar indec',
    name: 'Código INDEC',
    authority: 'INDEC',
    countryCode: 'AR',
    appliesTo: ['AdministrativeDivision'],
    valuePattern: '^[0-9]{2,5}$',
    maxLength: '5',
    defaultSourceCode: 'ISO',
    ...overrides,
  };
}

describe('formulario de esquema de código (D-GEO-15)', () => {
  it('un borrador completo no tiene problemas y su cuerpo normaliza el código y ordena «Aplica a» como el contrato', () => {
    expect(validateCodeSchemeDraft(draft(), RULES)).toEqual({});
    expect(toRegisterCodeSchemeRequest(draft({ appliesTo: ['Locality', 'AdministrativeDivision'], countryCode: '' }))).toEqual({
      code: 'AR-INDEC',
      name: 'Código INDEC',
      authority: 'INDEC',
      countryCode: null,
      appliesTo: ['AdministrativeDivision', 'Locality'],
      valuePattern: '^[0-9]{2,5}$',
      maxLength: 5,
      prefixRule: 'None',
      isCanonical: false,
      defaultSourceCode: 'ISO',
    });
  });

  it('obligatorios, formato y repetición del código, patrón que no compila y longitud fuera de rango', () => {
    expect(validateCodeSchemeDraft(emptyCodeSchemeDraft(), RULES)).toEqual({
      code: { kind: 'required' },
      name: { kind: 'required' },
      authority: { kind: 'required' },
      appliesTo: { kind: 'required' },
      valuePattern: { kind: 'required' },
      maxLength: { kind: 'required' },
      defaultSourceCode: { kind: 'required' },
    });
    expect(validateCodeSchemeDraft(draft({ code: '9X' }), RULES)).toEqual({ code: { kind: 'code_format' } });
    expect(validateCodeSchemeDraft(draft({ code: 'ubigeo-inei' }), RULES)).toEqual({ code: { kind: 'taken' } });
    expect(validateCodeSchemeDraft(draft({ valuePattern: '([' }), RULES)).toEqual({ valuePattern: { kind: 'pattern_invalid' } });
    expect(validateCodeSchemeDraft(draft({ maxLength: '36' }), RULES)).toEqual({ maxLength: { kind: 'length_range' } });
    expect(validateCodeSchemeDraft(draft({ maxLength: '2.5' }), RULES)).toEqual({ maxLength: { kind: 'length_range' } });
  });

  it('en la edición el código no se valida y, con códigos, la longitud máxima no baja', () => {
    const editing = { creating: false, takenCodes: ['AR-INDEC'], minMaxLength: 5 };
    expect(validateCodeSchemeDraft(draft({ code: 'AR-INDEC', maxLength: '4' }), editing)).toEqual({ maxLength: { kind: 'length_shrinks', min: 5 } });
    expect(validateCodeSchemeDraft(draft({ code: 'AR-INDEC', maxLength: '8' }), editing)).toEqual({});
  });

  it('sucio solo si cambia algo, también en «Aplica a» sin importar el orden', () => {
    const scheme = draftFromCodeScheme({
      code: 'X-1', name: 'X', authority: 'Y', description: null, countryCode: null, appliesTo: ['Country', 'Locality'], valuePattern: '^.$', maxLength: 1,
      prefixRule: 'None', isCanonical: false, defaultSourceCode: 'ISO', isActive: true, codeCount: 0, version: 1,
    });
    expect(isCodeSchemeDraftDirty(scheme, { ...scheme, appliesTo: ['Locality', 'Country'] })).toBe(false);
    expect(isCodeSchemeDraftDirty(scheme, { ...scheme, appliesTo: ['Country'] })).toBe(true);
    expect(isCodeSchemeDraftDirty(scheme, { ...scheme, name: 'Z' })).toBe(true);
  });
});

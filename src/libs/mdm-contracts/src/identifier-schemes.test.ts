import { describe, expect, it } from 'vitest';
import { parseIdentifierScheme, type IdentifierScheme } from './catalogs.ts';
import {
  checkSchemePattern,
  checkSchemeValue,
  isValidSchemeCode,
  normalizeSchemeCode,
  parseIdentifierSchemeCreatedResponse,
} from './identifier-schemes.ts';
import { parseOrNull } from './parse.ts';

const SCHEME: IdentifierScheme = {
  createdAt: '2026-10-28T15:00:00.000+00:00',
  createdBy: 'carga-inicial',
  updatedAt: null,
  updatedBy: null,
  code: 'AR-CUIT',
  countryCode: 'AR',
  name: 'CUIT',
  issuingAuthority: null,
  pattern: '^[0-9]{11}$',
  minLength: 11,
  maxLength: 11,
  isFiscal: true,
  iso6523Icd: null,
  allowedPartyTypes: ['ORGANIZATION'],
  formatHint: '11 dígitos, sin guiones',
  example: '30123456789',
  isActive: true,
  version: 1,
};

describe('esquemas de identificador: lectura validada', () => {
  it('acepta la forma del contrato, con y sin patrón', () => {
    expect(parseOrNull(parseIdentifierScheme, SCHEME)).toEqual(SCHEME);
    expect(parseOrNull(parseIdentifierScheme, { ...SCHEME, pattern: null })).not.toBeNull();
  });

  it('rechaza una longitud fuera de rango o un patrón que no compila', () => {
    expect(parseOrNull(parseIdentifierScheme, { ...SCHEME, maxLength: 51 })).toBeNull();
    expect(parseOrNull(parseIdentifierScheme, { ...SCHEME, minLength: 0 })).toBeNull();
    expect(parseOrNull(parseIdentifierScheme, { ...SCHEME, pattern: '^[0-9$' })).toBeNull();
  });

  it('valida la respuesta de C-14', () => {
    expect(parseOrNull(parseIdentifierSchemeCreatedResponse, { code: 'AR-CUIT', version: 1 })).not.toBeNull();
    expect(parseOrNull(parseIdentifierSchemeCreatedResponse, { code: 'ar-cuit', version: 1 })).toBeNull();
  });
});

describe('código del esquema', () => {
  it('normaliza sin tocar el guion', () => {
    expect(normalizeSchemeCode(' ar-cuit  x ')).toBe('AR-CUIT_X');
  });

  it('exige el país y el guion como prefijo', () => {
    expect(isValidSchemeCode('AR-CUIT', 'AR')).toBe(true);
    expect(isValidSchemeCode('AR-CUIT', 'PE')).toBe(false);
    expect(isValidSchemeCode('CUIT', 'AR')).toBe(false);
    expect(isValidSchemeCode('AR-', 'AR')).toBe(false);
  });
});

describe('patrón del esquema', () => {
  it('admite el subconjunto portable', () => {
    expect(checkSchemePattern('^[0-9]{7,8}[0-9K]$')).toBeNull();
    expect(checkSchemePattern('^(?:AB|CD)[0-9]+$')).toBeNull();
  });

  it('rechaza lo que no está anclado, lo que no es portable y lo que no compila', () => {
    expect(checkSchemePattern('[0-9]{8}')).toBe('not_anchored');
    expect(checkSchemePattern('^(?=[0-9])[0-9]+$')).toBe('unsupported');
    expect(checkSchemePattern('^(?<n>a)\\k<n>$')).toBe('unsupported');
    expect(checkSchemePattern('^(a)\\1$')).toBe('unsupported');
    expect(checkSchemePattern('^\\d{8}$')).toBe('unsupported');
    expect(checkSchemePattern('^[0-9]+\\.[0-9]{2}$')).toBeNull();
    expect(checkSchemePattern('^[0-9$')).toBe('invalid_syntax');
    expect(checkSchemePattern(`^${'a'.repeat(200)}$`)).toBe('too_long');
  });

  it('rechaza la repetición anidada (ReDoS) pero admite el grupo repetido de contenido fijo', () => {
    for (const pattern of ['^(?:a+)+$', '^(a*)*$', '^(?:a|aa)+$', '^(?:[0-9]+-)*$', '^(?:a?){1,30}$', '^((a+))+$']) {
      expect(checkSchemePattern(pattern), pattern).toBe('unsupported');
    }
    for (const pattern of ['^(?:[0-9]{3}-){2}[0-9]{3}$', '^(?:AB|CD)[0-9]+$', '^(?:[0-9]+)?$', '^[0-9]+(?:-[0-9]{1})?$']) {
      expect(checkSchemePattern(pattern), pattern).toBeNull();
    }
  });
});

describe('valor frente al esquema', () => {
  it('aplica patrón y longitud', () => {
    expect(checkSchemeValue(SCHEME, '30123456789')).toBeNull();
    expect(checkSchemeValue(SCHEME, '3012345678')).toBe('invalid_format');
    expect(checkSchemeValue({ ...SCHEME, pattern: null, minLength: 3, maxLength: 5 }, 'AB')).toBe('invalid_format');
    expect(checkSchemeValue({ ...SCHEME, pattern: null, minLength: 3, maxLength: 5 }, 'ABCD')).toBeNull();
  });
});

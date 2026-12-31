import { describe, expect, it } from 'vitest';
import {
  LOGISTICS_CODE_PATTERN,
  isKnownRegimeAxis,
  isLogisticsSelectable,
  normalizeLogisticsCode,
  parseOperationRegime,
  parseOperationRegimeList,
  parseOperationType,
  parseOperationTypeList,
  parseContainerSizeList,
  parseContainerTypeList,
  parseContainerTechnologyList,
  teuOf,
} from './logistics.ts';
import { parseOrNull } from './parse.ts';
import { parseProblemDetails } from './problem.ts';

/** Catálogos de operación logística (API-MDM-005 0.2.0 §3.1, §3.2 y §5). */

const EXPO = {
  code: 'EXPO',
  name: 'Exportación',
  regimeCode: 'EXPORT',
  customsCode: null,
  validFrom: '2026-11-01',
  validTo: null,
  status: 'Inactive',
  seeded: true,
  firstActivatedAt: null,
  firstActivatedBy: null,
  version: 1,
};

const CABOTAGE = {
  code: 'CABOTAGE',
  name: 'Cabotaje',
  countryCode: 'PE',
  axis: 'COMMERCIAL',
  validFrom: '2026-11-01',
  validTo: null,
  status: 'Inactive',
  seeded: true,
  firstActivatedAt: null,
  firstActivatedBy: null,
  version: 1,
};

describe('tipo de operación (OT-01, OT-03)', () => {
  it('lee la fila completa y el régimen por decidir como null', () => {
    expect(parseOrNull(parseOperationTypeList, { items: [EXPO] })?.items[0]).toEqual(EXPO);
    expect(parseOrNull(parseOperationType, { ...EXPO, code: 'TRANSPORTE', regimeCode: null })?.regimeCode).toBeNull();
  });

  it('tolera lo que el servidor aún no emite y exige lo esencial', () => {
    const minimal = { code: 'IMPO', name: 'Importación', status: 'Active', version: 2 };
    expect(parseOrNull(parseOperationType, minimal)).toMatchObject({ regimeCode: null, customsCode: null, seeded: false, firstActivatedAt: null, validFrom: null });
    expect(parseOperationType({ ...minimal, status: 'Activo' }, '$')).toMatchObject({ ok: false, path: '$.status' });
    expect(parseOperationType({ ...minimal, version: 0 }, '$')).toMatchObject({ ok: false, path: '$.version' });
  });
});

describe('régimen (RG-01, RG-03)', () => {
  it('lee la fila; el eje es una enumeración abierta', () => {
    expect(parseOrNull(parseOperationRegimeList, { items: [CABOTAGE] })?.items[0]).toEqual(CABOTAGE);
    expect(parseOrNull(parseOperationRegime, { ...CABOTAGE, axis: 'FISCAL' })?.axis).toBe('FISCAL');
    expect(isKnownRegimeAxis('CUSTOMS')).toBe(true);
    expect(isKnownRegimeAxis('FISCAL')).toBe(false);
    expect(parseOperationRegime({ ...CABOTAGE, countryCode: 'per' }, '$')).toMatchObject({ ok: false, path: '$.countryCode' });
  });
});

describe('reglas comunes (§2) y errores (§5)', () => {
  it('normaliza con recorte y mayúsculas, y el patrón admite guion pero no espacios ni tildes', () => {
    expect(normalizeLogisticsCode('  bl-directo ')).toBe('BL-DIRECTO');
    expect(LOGISTICS_CODE_PATTERN.test('BL-DIRECTO')).toBe(true);
    expect(LOGISTICS_CODE_PATTERN.test('-EXPO')).toBe(false);
    expect(LOGISTICS_CODE_PATTERN.test('EXPO FRIO')).toBe(false);
    expect(LOGISTICS_CODE_PATTERN.test('A'.repeat(21))).toBe(false);
  });

  it('solo se ofrece lo activo y vigente', () => {
    expect(isLogisticsSelectable({ status: 'Active', validFrom: '2026-11-01', validTo: null }, '2026-11-03')).toBe(true);
    expect(isLogisticsSelectable({ status: 'Inactive', validFrom: '2026-11-01', validTo: null }, '2026-11-03')).toBe(false);
    expect(isLogisticsSelectable({ status: 'Active', validFrom: '2026-12-01', validTo: null }, '2026-11-03')).toBe(false);
  });

  it('conoce los códigos de negocio con su estado HTTP', () => {
    for (const code of ['logistics.code_not_unique', 'logistics.regime_inactive', 'logistics.regime_has_active_types', 'logistics.already_active', 'logistics.already_inactive']) {
      expect(parseProblemDetails({ status: 409, code, title: 'x' }), code).not.toBeNull();
    }
    for (const code of ['logistics.code_invalid', 'logistics.code_immutable', 'logistics.regime_unknown', 'logistics.country_unknown']) {
      expect(parseProblemDetails({ status: 422, code, title: 'x' }), code).not.toBeNull();
    }
    expect(parseProblemDetails({ status: 422, code: 'logistics.regime_inactive', title: 'x' })).toBeNull();
    expect(parseProblemDetails({ status: 409, code: 'logistics.regime_in_use', title: 'x' }), 'sustituido por regime_has_active_types (D-1062)').toBeNull();
  });

  it('RG-06 (D-1062): logistics.regime_has_active_types trae los tipos activos en activeTypes', () => {
    expect(parseProblemDetails({ status: 409, code: 'logistics.regime_has_active_types', title: 'x', activeTypes: ['IMPO', 'BL-DIRECTO'] })?.activeTypes).toEqual(['IMPO', 'BL-DIRECTO']);
    expect(parseProblemDetails({ status: 409, code: 'logistics.regime_has_active_types', title: 'x' })?.activeTypes).toEqual([]);
    expect(parseProblemDetails({ status: 409, code: 'logistics.already_active', title: 'x', activeTypes: ['X'] })?.activeTypes).toBeUndefined();
  });
});

describe('catálogos de contenedor (CT-01, CZ-01 y CX-01, API-MDM-005 0.3.0)', () => {
  const row = { name: 'X', validFrom: null, validTo: null, status: 'Inactive', seeded: true, firstActivatedAt: null, firstActivatedBy: null, version: 1 };

  it('lee el tipo con «Refrigerado», el tamaño con pies y TEU y la tecnología', () => {
    expect(parseOrNull(parseContainerTypeList, { items: [{ ...row, code: 'RF', isReefer: true }] })?.items[0]?.isReefer).toBe(true);
    expect(parseOrNull(parseContainerSizeList, { items: [{ ...row, code: '45', feet: 45, teu: 2 }] })?.items[0]).toMatchObject({ feet: 45, teu: 2 });
    expect(parseOrNull(parseContainerTechnologyList, { items: [{ ...row, code: 'CA' }] })?.items[0]?.code).toBe('CA');
  });

  it('rechaza un TEU fuera de 1 y 2, unos pies fuera de 10 a 60 y un tipo sin «Refrigerado»', () => {
    expect(parseOrNull(parseContainerSizeList, { items: [{ ...row, code: '45', feet: 45, teu: 3 }] })).toBeNull();
    expect(parseOrNull(parseContainerSizeList, { items: [{ ...row, code: '70', feet: 70, teu: 2 }] })).toBeNull();
    expect(parseOrNull(parseContainerTypeList, { items: [{ ...row, code: 'RF' }] })).toBeNull();
  });

  it('el TEU es 1 hasta 20 pies y 2 por encima (§3.4)', () => {
    expect([teuOf(10), teuOf(20), teuOf(21), teuOf(40), teuOf(45)]).toEqual([1, 1, 2, 2, 2]);
  });

  it('los códigos de §5 de contenedor son problemas del contrato con su estado', () => {
    const problem = (status: number, code: string) => parseProblemDetails({ status, code, title: 'X' });
    expect(problem(409, 'logistics.container_type.reefer_locked')?.code).toBe('logistics.container_type.reefer_locked');
    expect(problem(409, 'logistics.container_size.feet_locked')?.code).toBe('logistics.container_size.feet_locked');
    expect(problem(422, 'validation.out_of_range')?.code).toBe('validation.out_of_range');
  });
});

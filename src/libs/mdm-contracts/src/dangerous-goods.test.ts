import { describe, expect, it } from 'vitest';
import {
  DANGEROUS_GOODS_CLASS_CODE_PATTERN,
  DANGEROUS_GOODS_DIVISION_CODE_PATTERN,
  isDangerousGoodsSelectable,
  normalizeDangerousGoodsCode,
  parseDangerousGoodsCatalog,
  parseDangerousGoodsClassList,
  parseDangerousGoodsCreatedResponse,
  parseDangerousGoodsDivision,
} from './dangerous-goods.ts';
import { parseDangerousGoodsImportResult, parseXlsxBlob } from './dangerous-goods-imports.ts';
import { parseFillingSite } from './filling-sites.ts';
import { parseOrNull } from './parse.ts';
import { parseProblemDetails } from './problem.ts';

/** Clases IMO (API-MDM-005 0.6.0 §3.7 a §3.9, IC-07 y §5). */

const GASES = {
  code: '2',
  name: 'Gases',
  description: 'Gases comprimidos, licuados, disueltos a presión o refrigerados.',
  hasDivisions: true,
  status: 'Active',
  version: 3,
  divisionCount: 3,
  activeDivisionCount: 2,
  validFrom: null,
  validTo: null,
  seeded: true,
  firstActivatedAt: '2026-11-10T15:04:05-05:00',
  firstActivatedBy: 'aarroyo',
  deactivationReason: null,
  createdAt: '2026-11-10T10:00:00-05:00',
  createdBy: 'mdm-migrator',
  updatedAt: null,
  updatedBy: null,
};

describe('fichas de §3.7 y §3.8', () => {
  it('lee el ejemplo de la categoría del contrato tal cual', () => {
    expect(parseOrNull(parseDangerousGoodsClassList, { items: [GASES] })?.items[0]).toEqual(GASES);
  });

  it('el IMO admite el punto y la clase sin divisiones; lee con tolerancia la auditoría ausente', () => {
    const minimal = { code: '2.1', classCode: '2', name: 'Gases inflamables', status: 'Inactive', version: 1 };
    expect(parseOrNull(parseDangerousGoodsDivision, minimal)).toMatchObject({ description: null, deactivationReason: null, createdAt: null, seeded: false });
    expect(parseOrNull(parseDangerousGoodsDivision, { ...minimal, code: '3', classCode: '3' })?.code).toBe('3');
    expect(parseDangerousGoodsDivision({ ...minimal, code: '2.7' }, '$')).toMatchObject({ ok: false, path: '$.code' });
    expect(parseDangerousGoodsDivision({ ...minimal, classCode: '10' }, '$')).toMatchObject({ ok: false, path: '$.classCode' });
    expect(parseOrNull(parseDangerousGoodsCreatedResponse, { code: '2.1', version: 1 })).toEqual({ code: '2.1', version: 1 });
  });

  it('los patrones de la excepción de §2: solo se recorta', () => {
    expect(normalizeDangerousGoodsCode(' 2.1 ')).toBe('2.1');
    expect(['1', '9'].every((code) => DANGEROUS_GOODS_CLASS_CODE_PATTERN.test(code))).toBe(true);
    expect(['0', '10', 'A'].some((code) => DANGEROUS_GOODS_CLASS_CODE_PATTERN.test(code))).toBe(false);
    expect(['1.1', '6.2', '3', '1.6'].every((code) => DANGEROUS_GOODS_DIVISION_CODE_PATTERN.test(code))).toBe(true);
    expect(['1.7', '1.0', '2.', '.1', '21', '1,1'].some((code) => DANGEROUS_GOODS_DIVISION_CODE_PATTERN.test(code))).toBe(false);
  });
});

describe('IC-07 e isDangerousGoodsSelectable', () => {
  const active = { status: 'Active' as const, validFrom: null, validTo: null };

  it('se ofrece solo si el IMO y su categoría están activos y vigentes hoy', () => {
    const today = '2026-11-10';
    expect(isDangerousGoodsSelectable({ ...active, class: active }, today)).toBe(true);
    expect(isDangerousGoodsSelectable({ ...active, class: { ...active, status: 'Inactive' } }, today)).toBe(false);
    expect(isDangerousGoodsSelectable({ ...active, validTo: '2026-10-31', class: active }, today)).toBe(false);
    expect(isDangerousGoodsSelectable({ ...active, class: { ...active, validFrom: '2026-12-01' } }, today)).toBe(false);
  });

  it('lee el catálogo de consumidores con la categoría incrustada', () => {
    const item = { code: '2.1', classCode: '2', name: 'Gases inflamables', description: null, status: 'Active', validFrom: null, validTo: null, class: { code: '2', name: 'Gases', status: 'Active', validFrom: null, validTo: null } };
    expect(parseOrNull(parseDangerousGoodsCatalog, { catalogVersion: 7, items: [item] })?.items[0]?.class.code).toBe('2');
  });
});

describe('importación (§3.9) y errores (§5)', () => {
  it('lee la respuesta del ejemplo del contrato; `errorCode` es abierto', () => {
    const example = {
      applied: false,
      sha256: 'a'.repeat(64),
      catalogVersion: 7,
      summary: { processed: 29, created: 1, updated: 2, unchanged: 25, rejected: 1, skipped: 0 },
      rows: [
        { line: 3, kind: 'CLASS', code: '2', outcome: 'UPDATE', changes: ['description'] },
        { line: 12, kind: 'DIVISION', code: '2.4', outcome: 'REJECTED', errorCode: 'logistics.code_invalid', field: 'code', detail: 'El IMO debe ser…' },
        { line: 13, kind: 'X', code: '', outcome: 'REJECTED', errorCode: 'logistics.algo_nuevo', field: 'kind', detail: null },
      ],
    };
    const parsed = parseOrNull(parseDangerousGoodsImportResult, example);
    expect(parsed?.rows[0]).toMatchObject({ changes: ['description'], errorCode: null, field: null });
    expect(parsed?.rows[2]?.errorCode).toBe('logistics.algo_nuevo');
    expect(parseOrNull(parseDangerousGoodsImportResult, { ...example, sha256: '9f2c…' })).toBeNull();
    expect(parseXlsxBlob(new Blob(['x']), '$').ok).toBe(true);
    expect(parseXlsxBlob('x', '$').ok).toBe(false);
  });

  it('los códigos de §5 de las clases IMO son problemas del contrato con su estado', () => {
    const problem = (status: number, code: string) => parseProblemDetails({ status, code, title: 'X' })?.code ?? null;
    for (const code of ['logistics.dangerous_goods_class_inactive', 'logistics.dangerous_goods_class_in_use', 'logistics.dangerous_goods_import.preview_stale']) expect(problem(409, code), code).toBe(code);
    for (const code of ['logistics.dangerous_goods_class_unknown', 'logistics.dangerous_goods_division.class_mismatch', 'logistics.dangerous_goods_division.shape_mismatch', 'logistics.dangerous_goods_import.file_invalid']) expect(problem(422, code), code).toBe(code);
    expect(problem(422, 'logistics.dangerous_goods_class_in_use')).toBeNull();
  });
});

describe('IMO admitidos del lugar de llenado (API-MDM-002 0.26.0 §5.10)', () => {
  const site = {
    id: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11',
    partyId: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c12',
    establishmentId: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c13',
    code: 'PACKING-1',
    name: 'Packing 1',
    kindCode: 'PACKING_PLANT',
    status: 'Active',
    validFrom: '2026-11-04',
    isCurrent: true,
    acceptsReefer: true,
    acceptsDangerousGoods: true,
    acceptedDangerousGoodsCodes: ['3', '8'],
    zones: [],
    createdAt: '2026-11-04T15:00:00.000+00:00',
    createdBy: 'prueba',
    updatedAt: null,
    updatedBy: null,
  };

  it('lee la lista con códigos de IMO; ausente (servidor anterior) es «sin precisar»; un código mal formado falla cerrado', () => {
    expect(parseOrNull(parseFillingSite, site)?.acceptedDangerousGoodsCodes).toEqual(['3', '8']);
    const { acceptedDangerousGoodsCodes: _codes, ...older } = site;
    expect(_codes).toHaveLength(2);
    expect(parseOrNull(parseFillingSite, older)?.acceptedDangerousGoodsCodes).toEqual([]);
    expect(parseFillingSite({ ...site, acceptedDangerousGoodsCodes: ['2.7'] }, '$')).toMatchObject({ ok: false, path: '$.acceptedDangerousGoodsCodes[0]' });
  });

  it('los 422 de §5.10 son problemas del contrato', () => {
    for (const code of ['filling_site.dangerous_goods_not_accepted', 'filling_site.dangerous_goods_unknown', 'filling_site.dangerous_goods_inactive']) {
      expect(parseProblemDetails({ status: 422, code, title: 'X', errors: { acceptedDangerousGoodsCodes: [code] } })?.code, code).toBe(code);
    }
  });
});

describe('422 import_invalid de DI-03 (D-1070)', () => {
  it('lleva el informe por fila en report y, roto o ausente, cae al texto genérico', () => {
    const report = { applied: false, sha256: 'ab'.repeat(32), catalogVersion: 7, summary: { processed: 2, created: 0, updated: 0, unchanged: 0, rejected: 1, skipped: 1 }, rows: [{ line: 3, kind: 'DIVISION', code: '9.9', outcome: 'REJECTED', changes: [], errorCode: 'logistics.dangerous_goods_division.class_mismatch', field: 'code', detail: 'x' }] };
    const parsed = parseProblemDetails({ status: 422, code: 'logistics.dangerous_goods_import.import_invalid', title: 'x', report });
    expect(parsed?.dangerousGoodsImportReport?.rows[0]?.outcome).toBe('REJECTED');
    expect(parseProblemDetails({ status: 422, code: 'logistics.dangerous_goods_import.import_invalid', title: 'x' })?.dangerousGoodsImportReport).toBeUndefined();
  });
});

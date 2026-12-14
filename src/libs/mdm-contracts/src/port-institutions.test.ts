import { describe, expect, it } from 'vitest';
import type { MdmGateway } from './gateway.ts';
import { parseOrNull } from './parse.ts';
import {
  FORMULA_PREFIX,
  GISIS_NUMBER_PATTERN,
  PORT_INSTITUTION_CODE_PATTERN,
  composePortInstitutionCode,
  defaultPortInstitutionDescription,
  normalizePortInstitutionSearch,
  parsePortInstitution,
  parsePortInstitutionCreated,
  parsePortInstitutionDetail,
  parsePortInstitutionImportReport,
  parsePortInstitutionPage,
  proposePortInstitutionSuffix,
  startsWithPort,
} from './port-institutions.ts';
import { MdmContractError, parseProblemDetails } from './problem.ts';
import { withResponseValidation } from './validating-gateway.ts';

/** Asociaciones puerto ↔ institución portuaria (PROP-MDM-008 0.2.0 §3.3 y §4). */

const DPWORLD = {
  code: 'PECLL-DPWORLD',
  description: 'Callao – DP World Callao',
  port: { placeId: '90000000-0000-4000-8000-000000000006', unLocode: 'PECLL', name: 'Callao', isActive: true },
  institution: { partyId: 'b0000000-0000-4000-8000-000000000401', code: 'DPWORLD', name: 'DP World Callao S.R.L.', isEligible: true },
  gisisNumber: 'PECLL-0046',
  status: 'Active',
  version: 3,
};

describe('sufijo propuesto desde Party.Code (§3.3)', () => {
  it.each([
    ['DPWORLD', 'DPWORLD'],
    ['apm', 'APM'],
    ['TERMINAL_NORTE', 'TERMINAL-NORTE'],
    ['Peña Cía 2', 'PENA-CIA-2'],
    ['A.B&C', 'ABC'],
    // Recorte a 14 sin dejar guion al final.
    ['OPERADORA-PORTUARIA-ANDINA', 'OPERADORA-PORT'],
    ['ABCDEFGHIJKLM-NOP', 'ABCDEFGHIJKLM'],
    ['ABC___', 'ABC'],
  ])('%s → %s', (partyCode, suffix) => {
    expect(proposePortInstitutionSuffix(partyCode)).toBe(suffix);
  });

  it('el código compuesto cumple el patrón y empieza por el UN/LOCODE', () => {
    const code = composePortInstitutionCode('PECLL', proposePortInstitutionSuffix('DPWORLD'));
    expect(code).toBe('PECLL-DPWORLD');
    expect(PORT_INSTITUTION_CODE_PATTERN.test(code)).toBe(true);
    expect(startsWithPort(code, 'PECLL')).toBe(true);
    expect(startsWithPort(code, 'PEPAI')).toBe(false);
    expect(PORT_INSTITUTION_CODE_PATTERN.test('PECLL-')).toBe(false);
    expect(PORT_INSTITUTION_CODE_PATTERN.test('PECLL--X')).toBe(false);
    expect(PORT_INSTITUTION_CODE_PATTERN.test('PECLL-ABCDEFGHIJKLMNO')).toBe(false);
  });

  it('GISIS: UN/LOCODE, guion y cuatro dígitos', () => {
    expect(GISIS_NUMBER_PATTERN.test('PECLL-0046')).toBe(true);
    expect(GISIS_NUMBER_PATTERN.test('PECLL-46')).toBe(false);
    expect(GISIS_NUMBER_PATTERN.test('PECL1-0046')).toBe(false);
  });

  it('descripción por omisión y búsqueda normalizada; las celdas con fórmula se reconocen', () => {
    expect(defaultPortInstitutionDescription('Callao', 'DP World Callao')).toBe('Callao – DP World Callao');
    expect(defaultPortInstitutionDescription('X', 'Y'.repeat(300))).toHaveLength(200);
    expect(normalizePortInstitutionSearch('  dp   world ')).toBe('dp world');
    for (const cell of ['=1+1', '+A', '-2', '@SUM', '\tX', '\rX']) expect(FORMULA_PREFIX.test(cell)).toBe(true);
    expect(FORMULA_PREFIX.test('Callao – APM')).toBe(false);
  });
});

describe('lectores de PI-01 a PI-03', () => {
  it('lee el elemento de la lista y la ficha con su auditoría (ausente, nula)', () => {
    expect(parseOrNull(parsePortInstitution, DPWORLD)).toEqual(DPWORLD);
    expect(parseOrNull(parsePortInstitutionDetail, DPWORLD)).toEqual({ ...DPWORLD, createdAt: null, createdBy: null, updatedAt: null, updatedBy: null });
    expect(parseOrNull(parsePortInstitution, { ...DPWORLD, gisisNumber: undefined })).toEqual({ ...DPWORLD, gisisNumber: null });
  });

  it('rechaza un código fuera de patrón, un GISIS mal formado o un estado desconocido', () => {
    expect(parseOrNull(parsePortInstitution, { ...DPWORLD, code: 'pecll-dpworld' })).toBeNull();
    expect(parseOrNull(parsePortInstitution, { ...DPWORLD, gisisNumber: 'PECLL-46' })).toBeNull();
    expect(parseOrNull(parsePortInstitution, { ...DPWORLD, status: 'Draft' })).toBeNull();
    expect(parseOrNull(parsePortInstitution, { ...DPWORLD, port: { ...DPWORLD.port, placeId: 'x' } })).toBeNull();
  });

  it('la página exige cursor si y solo si hay más', () => {
    expect(parseOrNull(parsePortInstitutionPage, { items: [DPWORLD], nextCursor: null, hasMore: false })).not.toBeNull();
    expect(parseOrNull(parsePortInstitutionPage, { items: [DPWORLD], nextCursor: 'abc', hasMore: true })).not.toBeNull();
    expect(parseOrNull(parsePortInstitutionPage, { items: [], nextCursor: null, hasMore: true })).toBeNull();
    expect(parseOrNull(parsePortInstitutionPage, { items: [], nextCursor: 'abc', hasMore: false })).toBeNull();
  });

  it('el 201 de PI-02 trae el código compuesto y la versión 1', () => {
    expect(parseOrNull(parsePortInstitutionCreated, { code: 'PECLL-APM', version: 1 })).toEqual({ code: 'PECLL-APM', version: 1 });
    expect(parseOrNull(parsePortInstitutionCreated, { code: 'APM', version: 1 })).toBeNull();
  });
});

describe('informe de la carga masiva (PI-07, §4.3)', () => {
  const ERROR = { line: 7, field: 'gisisNumber', code: 'logistics.port_institution.gisis_port_mismatch', message: 'El número GISIS PEPAI-0012 no es del puerto PECLL.' };

  it('lee el informe de §4.3 y los conteos deben cuadrar', () => {
    const report = { dryRun: true, rows: 12, valid: 11, created: 0, errors: [ERROR] };
    expect(parseOrNull(parsePortInstitutionImportReport, report)).toEqual(report);
    expect(parseOrNull(parsePortInstitutionImportReport, { ...report, valid: 13 })).toBeNull();
    expect(parseOrNull(parsePortInstitutionImportReport, { ...report, created: 12 })).toBeNull();
    expect(parseOrNull(parsePortInstitutionImportReport, { dryRun: false, rows: 2, valid: 2, created: 2, errors: [] })).not.toBeNull();
    expect(parseOrNull(parsePortInstitutionImportReport, { dryRun: false, rows: 2, valid: 2, created: 1, errors: [] })).toBeNull();
    expect(parseOrNull(parsePortInstitutionImportReport, { ...report, errors: [{ ...ERROR, field: undefined }] })).toEqual({ ...report, errors: [{ ...ERROR, field: null }] });
  });

  it('el 422 import_invalid trae el informe, en la raíz o anidado en `report`', () => {
    const report = { dryRun: false, rows: 3, valid: 2, created: 0, errors: [ERROR] };
    const atRoot = parseProblemDetails({ status: 422, code: 'logistics.port_institution.import_invalid', title: 'x', ...report });
    expect(atRoot?.importReport).toEqual(report);
    expect(atRoot?.errors).toEqual({});
    const nested = parseProblemDetails({ status: 422, code: 'logistics.port_institution.import_invalid', title: 'x', report });
    expect(nested?.importReport).toEqual(report);
    expect(parseProblemDetails({ status: 422, code: 'logistics.port_institution.import_invalid', title: 'x' })?.importReport).toBeUndefined();
  });

  it('los códigos nuevos van ligados a su estado', () => {
    expect(parseProblemDetails({ status: 409, code: 'logistics.port_institution.duplicate', title: 'x' })).not.toBeNull();
    expect(parseProblemDetails({ status: 422, code: 'logistics.port_institution.duplicate', title: 'x' })).toBeNull();
    expect(parseProblemDetails({ status: 422, code: 'logistics.port_institution.gisis_port_mismatch', title: 'x' })).not.toBeNull();
    expect(parseProblemDetails({ status: 400, code: 'validation.too_many_rows', title: 'x' })).not.toBeNull();
  });
});

describe('frontera validada de PI-01 a PI-07', () => {
  const notUsed = (): never => {
    throw new Error('No se usa en esta prueba');
  };

  function answering(overrides: Partial<Record<keyof MdmGateway, () => Promise<unknown>>>): MdmGateway {
    // Aserción justificada: la prueba entrega a propósito respuestas fuera de contrato que el tipo no admite.
    return new Proxy({} as MdmGateway, { get: (_target, property) => (overrides as Record<string | symbol, unknown>)[property] ?? notUsed });
  }

  const QUERY = { search: 'dp world', unLocode: null, institutionPartyId: null, status: null, limit: 50, cursor: null };

  it('deja pasar una página válida y falla cerrado ante una fila rota', async () => {
    const ok = withResponseValidation(answering({ listPortInstitutions: () => Promise.resolve({ items: [DPWORLD], nextCursor: null, hasMore: false }) }));
    await expect(ok.listPortInstitutions(QUERY)).resolves.toMatchObject({ items: [{ code: 'PECLL-DPWORLD' }] });
    const broken = withResponseValidation(answering({ listPortInstitutions: () => Promise.resolve({ items: [{ ...DPWORLD, version: 0 }], nextCursor: null, hasMore: false }) }));
    await expect(broken.listPortInstitutions(QUERY)).rejects.toBeInstanceOf(MdmContractError);
  });

  it('valida el informe de la carga', async () => {
    const gateway = withResponseValidation(answering({ importPortInstitutions: () => Promise.resolve({ dryRun: true, rows: 1, valid: 1, created: 1, errors: [] }) }));
    await expect(gateway.importPortInstitutions({ file: new Blob(['x']), dryRun: true })).rejects.toMatchObject({ violation: expect.stringContaining('$.created') as unknown });
  });
});

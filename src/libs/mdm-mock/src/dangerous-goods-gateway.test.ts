import {
  DANGEROUS_GOODS_IMPORT_COLUMNS,
  DANGEROUS_GOODS_IMPORT_SHEET,
  MdmProblemError,
  withResponseValidation,
  type DangerousGoodsDivisionInput,
  type MdmErrorCode,
  type MdmGateway,
  type MdmRole,
} from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { DANGEROUS_GOODS_DEMO, OFFICIAL_DANGEROUS_GOODS_CLASSES, OFFICIAL_DANGEROUS_GOODS_DIVISIONS } from './dangerous-goods-catalogs.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';
import { readBytes, readXlsx, writeXlsx, xlsxParts } from './xlsx-lite.ts';

/** Clases IMO en el mock (API-MDM-005 0.6.0 §3.7 a §3.9, §5 y §6). */

const TODAY = '2026-11-10';

function setup({ role = null }: { role?: MdmRole | null } = {}): { readonly api: MdmGateway; readonly store: MdmMockStore } {
  const store = new MdmMockStore();
  return { api: withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(TODAY), actor: 'prueba', role })), store };
}

interface Failure {
  readonly status: number;
  readonly code: MdmErrorCode;
  readonly detail: string | null;
  readonly errors: Readonly<Record<string, readonly string[]>>;
}

async function failure(promise: Promise<unknown>): Promise<Failure> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof MdmProblemError) return { status: error.problem.status, code: error.problem.code, detail: error.problem.detail, errors: error.problem.errors };
    throw error;
  }
  throw new Error('Se esperaba un error del contrato');
}

const division = (code: string, classCode: string, more: Partial<DangerousGoodsDivisionInput> = {}): DangerousGoodsDivisionInput => ({
  code,
  classCode,
  name: 'Prueba',
  description: null,
  validFrom: null,
  validTo: null,
  ...more,
});

describe('siembra oficial con la historia de demostración (§3.9)', () => {
  it('9 categorías y 20 IMO, con los nombres del CSV oficial, todos sembrados', async () => {
    const { api } = setup();
    const classes = (await api.listDangerousGoodsClasses({ includeInactive: true })).items;
    const divisions = (await api.listDangerousGoodsDivisions({ classCode: null, includeInactive: true })).items;
    expect(classes.map((item) => item.code)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    expect(divisions).toHaveLength(20);
    expect(classes.map((item) => item.name)).toEqual(OFFICIAL_DANGEROUS_GOODS_CLASSES.map((item) => item.name));
    expect(divisions.map((item) => item.name)).toEqual(OFFICIAL_DANGEROUS_GOODS_DIVISIONS.map((item) => item.name));
    expect([...classes, ...divisions].every((item) => item.seeded)).toBe(true);
    expect(classes.filter((item) => item.hasDivisions).map((item) => item.code)).toEqual(['1', '2', '4', '5', '6']);
  });

  it('la categoría 1 está pendiente de validar; la 7, desactivada con motivo tras estar activa; la 9, editada', async () => {
    const { api } = setup();
    expect(await api.getDangerousGoodsClass('1')).toMatchObject({ status: 'Inactive', firstActivatedAt: null, version: 1, updatedAt: null });
    expect(await api.getDangerousGoodsClass('2')).toMatchObject({ status: 'Active', firstActivatedBy: 'carmen.rios', firstActivatedAt: '2026-11-05T15:00:00.000+00:00', version: 2, divisionCount: 3, activeDivisionCount: 2 });
    expect(await api.getDangerousGoodsClass('7')).toMatchObject({ status: 'Inactive', firstActivatedBy: 'carmen.rios', deactivationReason: 'Organización no opera material radiactivo', version: 3 });
    const nine = await api.getDangerousGoodsClass('9');
    expect(nine).toMatchObject({ status: 'Active', version: 3, updatedBy: 'carmen.rios', updatedAt: '2026-11-06T15:00:00.000+00:00' });
    expect(nine.description).toContain('baterías de litio');
  });

  it('los IMO: 4.3 activo y vencido, 5.2 y 7 desactivados con motivo, 2.3 y 6.2 pendientes', async () => {
    const { api } = setup();
    expect(await api.getDangerousGoodsDivision('4.3')).toMatchObject({ status: 'Active', validTo: '2026-10-31' });
    expect(await api.getDangerousGoodsDivision('5.2')).toMatchObject({ status: 'Inactive', deactivationReason: 'Sin operaciones con peróxidos orgánicos' });
    expect(await api.getDangerousGoodsDivision('7')).toMatchObject({ status: 'Inactive', deactivationReason: 'Organización no opera material radiactivo' });
    for (const code of ['1.1', '1.6', '2.3', '6.2']) expect(await api.getDangerousGoodsDivision(code), code).toMatchObject({ status: 'Inactive', firstActivatedAt: null });
    const active = (await api.listDangerousGoodsDivisions({ classCode: null, includeInactive: false })).items.map((item) => item.code);
    expect(active).toEqual(['2.1', '2.2', '3', '4.1', '4.2', '4.3', '5.1', '6.1', '8', '9']);
  });

  it('el estado de demostración para el migrador solo trae la descripción de lo editado', () => {
    expect(DANGEROUS_GOODS_DEMO.classes.filter((item) => item.description !== undefined).map((item) => item.code)).toEqual(['9']);
    expect(DANGEROUS_GOODS_DEMO.divisions.find((item) => item.code === '4.3')).toEqual({ code: '4.3', isActive: true, firstActivatedAt: '2026-11-05T15:00:00.000+00:00', firstActivatedBy: 'carmen.rios', validTo: '2026-10-31' });
  });
});

describe('categoría IMO (DG-01 a DG-05)', () => {
  it('DD-01 filtra por categoría; una categoría mal escrita es 400', async () => {
    const { api } = setup();
    expect((await api.listDangerousGoodsDivisions({ classCode: '2', includeInactive: true })).items.map((item) => item.code)).toEqual(['2.1', '2.2', '2.3']);
    expect(await failure(api.listDangerousGoodsDivisions({ classCode: 'X', includeInactive: true }))).toMatchObject({ status: 400 });
  });

  it('DG-03 cambia nombre, descripción y vigencia; el código no cambia y `hasDivisions` no viaja', async () => {
    const { api } = setup();
    const request = { code: '3', name: 'Líquidos inflamables', description: 'Otra', validFrom: '2026-11-01', validTo: null };
    await expect(api.changeDangerousGoodsClass('3', request, 2)).resolves.toEqual({ version: 3 });
    expect(await api.getDangerousGoodsClass('3')).toMatchObject({ description: 'Otra', validFrom: '2026-11-01', updatedBy: 'prueba' });
    expect(await failure(api.changeDangerousGoodsClass('3', { ...request, code: '4' }, 3))).toMatchObject({ status: 422, code: 'logistics.code_immutable' });
    expect(await failure(api.changeDangerousGoodsClass('3', request, 1))).toMatchObject({ status: 412, code: 'precondition.failed' });
    expect(await failure(api.changeDangerousGoodsClass('0', request, 1))).toMatchObject({ status: 404 });
    // Aserción justificada: la prueba envía a propósito un campo que el tipo no declara.
    const extra = { ...request, hasDivisions: false } as typeof request;
    expect(await failure(api.changeDangerousGoodsClass('3', extra, 3))).toMatchObject({ status: 400, errors: { hasDivisions: ['validation.field_not_allowed'] } });
    expect(await failure(api.changeDangerousGoodsClass('3', { ...request, description: 'x'.repeat(501) }, 3))).toMatchObject({ status: 400 });
  });

  it('DG-04 valida un sembrado; activo ya activo es 409', async () => {
    const { api } = setup();
    await api.activateDangerousGoodsClass('1', 1);
    expect(await api.getDangerousGoodsClass('1')).toMatchObject({ status: 'Active', firstActivatedBy: 'prueba', firstActivatedAt: `${TODAY}T15:00:00.000+00:00` });
    expect(await failure(api.activateDangerousGoodsClass('1', 2))).toMatchObject({ status: 409, code: 'logistics.already_active' });
  });

  it('DG-05 con IMO activos es 409 in_use; sin ellos desactiva y guarda el motivo (sin cascada)', async () => {
    const { api } = setup();
    expect(await failure(api.deactivateDangerousGoodsClass('5', { reason: null }, 2))).toMatchObject({ status: 409, code: 'logistics.dangerous_goods_class_in_use' });
    await api.deactivateDangerousGoodsDivision('5.1', { reason: null }, 2);
    await api.deactivateDangerousGoodsClass('5', { reason: '  Sin comburentes  ' }, 2);
    expect(await api.getDangerousGoodsClass('5')).toMatchObject({ status: 'Inactive', deactivationReason: 'Sin comburentes', activeDivisionCount: 0 });
    expect(await failure(api.deactivateDangerousGoodsClass('5', { reason: null }, 3))).toMatchObject({ status: 409, code: 'logistics.already_inactive' });
  });
});

describe('IMO (DD-02 a DD-06): reglas de §3.8 en su orden', () => {
  it('alta en Inactive y sin sembrar, también con la categoría inactiva', async () => {
    const { api, store } = setup();
    store.dangerousGoodsDivisions.delete('1.4');
    await expect(api.createDangerousGoodsDivision(division(' 1.4 ', '1'))).resolves.toEqual({ code: '1.4', version: 1 });
    expect(await api.getDangerousGoodsDivision('1.4')).toMatchObject({ status: 'Inactive', seeded: false, classCode: '1', createdBy: 'prueba', validFrom: null });
  });

  it('1 patrón, 2 categoría desconocida, 3 prefijo, 4 forma, 5 duplicado', async () => {
    const { api } = setup();
    expect(await failure(api.createDangerousGoodsDivision(division('2.7', '2')))).toMatchObject({ status: 422, code: 'logistics.code_invalid' });
    expect(await failure(api.createDangerousGoodsDivision(division('2.4', '')))).toMatchObject({ status: 422, code: 'logistics.dangerous_goods_class_unknown' });
    expect(await failure(api.createDangerousGoodsDivision(division('2.4', '3')))).toMatchObject({ status: 422, code: 'logistics.dangerous_goods_division.class_mismatch' });
    expect(await failure(api.createDangerousGoodsDivision(division('2', '2')))).toMatchObject({ status: 422, code: 'logistics.dangerous_goods_division.shape_mismatch' });
    expect(await failure(api.createDangerousGoodsDivision(division('3.1', '3')))).toMatchObject({ status: 422, code: 'logistics.dangerous_goods_division.shape_mismatch' });
    expect(await failure(api.createDangerousGoodsDivision(division('2.1', '2')))).toMatchObject({ status: 409, code: 'logistics.code_not_unique' });
    expect(await failure(api.createDangerousGoodsDivision(division('2.4', '2', { name: ' ' })))).toMatchObject({ status: 400 });
    expect(await failure(api.createDangerousGoodsDivision(division('2.4', '2', { validFrom: '2026-12-01', validTo: '2026-11-01' })))).toMatchObject({ status: 400, code: 'validation.valid_to_before_valid_from' });
  });

  it('DD-04: code y classCode inmutables; cambia nombre, descripción y vigencia', async () => {
    const { api } = setup();
    await expect(api.changeDangerousGoodsDivision('2.1', division('2.1', '2', { name: 'Gases inflamables', description: 'Nueva' }), 2)).resolves.toEqual({ version: 3 });
    expect(await failure(api.changeDangerousGoodsDivision('2.1', division('2.1', '3'), 3))).toMatchObject({ status: 422, code: 'logistics.code_immutable' });
    expect(await failure(api.changeDangerousGoodsDivision('2.1', division('2.2', '2'), 3))).toMatchObject({ status: 422, code: 'logistics.code_immutable' });
  });

  it('DD-05 exige su categoría activa; DD-06 guarda el motivo', async () => {
    const { api } = setup();
    expect(await failure(api.activateDangerousGoodsDivision('1.1', 1))).toMatchObject({ status: 409, code: 'logistics.dangerous_goods_class_inactive' });
    await api.activateDangerousGoodsDivision('2.3', 1);
    await api.deactivateDangerousGoodsDivision('2.3', { reason: 'Sin tóxicos' }, 2);
    expect(await api.getDangerousGoodsDivision('2.3')).toMatchObject({ status: 'Inactive', deactivationReason: 'Sin tóxicos', firstActivatedBy: 'prueba' });
    await api.activateDangerousGoodsDivision('2.3', 3);
    expect(await api.getDangerousGoodsDivision('2.3')).toMatchObject({ status: 'Active', deactivationReason: null });
  });

  it('el consultor no escribe (403); el analista sí (supuesto G-1019)', async () => {
    expect(await failure(setup({ role: 'CONSULTOR' }).api.activateDangerousGoodsDivision('2.3', 1))).toMatchObject({ status: 403 });
    // D-1062: 2.3 es un sembrado pendiente; activarlo es validarlo, del responsable.
    expect(await failure(setup({ role: 'ANALISTA_DATOS_MAESTROS' }).api.activateDangerousGoodsDivision('2.3', 1))).toMatchObject({ status: 403 });
    await expect(setup({ role: 'RESPONSABLE_MDM' }).api.activateDangerousGoodsDivision('2.3', 1)).resolves.toEqual({ version: 2 });
  });
});

// --- Importación (DI-01 a DI-03) ---

type Row = readonly string[];
const HEADER: Row = DANGEROUS_GOODS_IMPORT_COLUMNS;

function workbook(rows: readonly Row[], sheet = DANGEROUS_GOODS_IMPORT_SHEET): File {
  return new File([new Uint8Array(writeXlsx({ sheet, rows: [HEADER, ...rows], lists: [], maxRows: 10 }))], 'clases-imo.xlsx');
}

const CLASS_3: Row = ['CLASS', '3', '', 'false', 'Líquidos inflamables', OFFICIAL_DANGEROUS_GOODS_CLASSES[2]?.description ?? '', '', ''];

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Response(new TextEncoder().encode(text)).body!.pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Un libro como lo guarda Excel: entradas comprimidas (método 8). El lector no comprueba el CRC, así que va a 0. */
async function deflatedWorkbook(rows: readonly Row[]): Promise<File> {
  const parts = xlsxParts({ sheet: DANGEROUS_GOODS_IMPORT_SHEET, rows: [HEADER, ...rows], lists: [], maxRows: 10 });
  const local: number[] = [];
  const central: number[] = [];
  const le = (value: number, size: 2 | 4) => Array.from({ length: size }, (_, index) => (value >>> (8 * index)) & 0xff);
  for (const [name, content] of parts) {
    const data = await deflate(content);
    const nameBytes = [...new TextEncoder().encode(name)];
    const common = [...le(20, 2), ...le(0, 2), ...le(8, 2), ...le(0, 4), ...le(0, 4), ...le(data.length, 4), ...le(new TextEncoder().encode(content).length, 4), ...le(nameBytes.length, 2), ...le(0, 2)];
    central.push(...le(0x02014b50, 4), ...le(20, 2), ...common, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(local.length, 4), ...nameBytes);
    local.push(...le(0x04034b50, 4), ...common, ...nameBytes, ...data);
  }
  const end = [...le(0x06054b50, 4), ...le(0, 4), ...le(parts.length, 2), ...le(parts.length, 2), ...le(central.length, 4), ...le(local.length, 4), ...le(0, 2)];
  return new File([new Uint8Array([...local, ...central, ...end])], 'excel.xlsx');
}

describe('importación en Excel (DI-01 a DI-03, §3.9)', () => {
  it('DI-01: la plantilla es un .xlsx con la hoja, la cabecera y cada categoría seguida de sus IMO', async () => {
    const { api } = setup();
    const blob = await api.downloadDangerousGoodsTemplate();
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const sheets = await readXlsx(await readBytes(blob));
    const rows = [...(sheets?.[0]?.rows.values() ?? [])].map((row) => row.map((cell) => cell?.text ?? ''));
    expect(sheets?.[0]?.name).toBe('Clases IMO');
    expect(rows[0]).toEqual([...HEADER]);
    expect(rows).toHaveLength(30);
    expect(rows.slice(1, 3).map((row) => row.slice(0, 4))).toEqual([
      ['CLASS', '1', '', 'true'],
      ['DIVISION', '1.1', '1', ''],
    ]);
    expect(rows.find((row) => row[1] === '4.3')?.[7]).toBe('2026-10-31');
  });

  it('DI-02 previsualiza sin escribir: la plantilla tal cual no cambia nada', async () => {
    const { api, store } = setup();
    const template = await api.downloadDangerousGoodsTemplate();
    const before = store.dangerousGoodsCatalogVersion;
    const preview = await api.previewDangerousGoodsImport(new File([template], 'plantilla.xlsx'));
    expect(preview).toMatchObject({ applied: false, catalogVersion: before, summary: { processed: 29, created: 0, updated: 0, unchanged: 29, rejected: 0, skipped: 0 }, rows: [] });
    expect(preview.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rechaza los errores de forma de una fila con el mismo código validation.* que la API', async () => {
    const { api } = setup();
    const file = workbook([
      ['CLASS', '1', '', '', 'Explosivos', '', '', ''],
      ['CLASS', '2', '', 'quizá', 'Gases', '', '', ''],
      ['CLASS', '5', '5', 'true', 'Comburentes', '', '', ''],
      ['DIVISION', '2.1', '2', 'true', 'Gases inflamables', '', '', ''],
      ['DIVISION', '2.2', '2', '', '', '', '', ''],
      ['DIVISION', '2.3', '2', '', 'x'.repeat(201), '', '', ''],
      ['DIVISION', '6.1', '6', '', 'Sustancias tóxicas', 'x'.repeat(501), '', ''],
      ['DIVISION', '9', '7', '', 'Desconocida', '', '', ''],
    ]);
    const preview = await api.previewDangerousGoodsImport(file);
    const outcome = (line: number) => preview.rows.find((row) => row.line === line);
    expect(outcome(2)).toMatchObject({ errorCode: 'validation.required', field: 'hasDivisions' });
    expect(outcome(3)).toMatchObject({ errorCode: 'validation.value_invalid', field: 'hasDivisions' });
    expect(outcome(4)).toMatchObject({ errorCode: 'validation.field_not_allowed', field: 'classCode' });
    expect(outcome(5)).toMatchObject({ errorCode: 'validation.field_not_allowed', field: 'hasDivisions' });
    expect(outcome(6)).toMatchObject({ errorCode: 'validation.name_required', field: 'name' });
    expect(outcome(7)).toMatchObject({ errorCode: 'validation.too_long', field: 'name' });
    expect(outcome(8)).toMatchObject({ errorCode: 'validation.too_long', field: 'description' });
    expect(outcome(9)).toMatchObject({ errorCode: 'logistics.dangerous_goods_division.class_mismatch' });
  });

  it('clasifica cada fila: nuevo, cambio con sus campos y cada causa de rechazo', async () => {
    const { api, store } = setup();
    store.dangerousGoodsDivisions.delete('6.2');
    const file = workbook([
      ['CLASS', '3', '', 'false', 'Líquidos inflamables', 'Nueva descripción', '', '2027-12-31'],
      ['DIVISION', '6.2', '6', '', 'Sustancias infecciosas', '', '', ''],
      ['CLASE', '2', '', 'true', 'Gases', '', '', ''],
      CLASS_3,
      ['CLASS', '2', '', 'false', 'Gases', '', '', ''],
      ['DIVISION', '2.7', '2', '', 'Otro gas', '', '', ''],
      ['DIVISION', '3.1', '3', '', 'Otro', '', '', ''],
      ['DIVISION', '4.4', '5', '', 'Otro', '', '', ''],
      ['DIVISION', '4', '', '', 'Sin categoría', '', '', ''],
      ['DIVISION', '8', '8', '', 'Sustancias corrosivas', '', 'mañana', ''],
    ]);
    const preview = await api.previewDangerousGoodsImport(file);
    const outcome = (line: number) => preview.rows.find((row) => row.line === line);
    expect(outcome(2)).toMatchObject({ code: '3', outcome: 'UPDATE', changes: ['description', 'validTo'] });
    expect(outcome(3)).toMatchObject({ code: '6.2', outcome: 'CREATE' });
    expect(outcome(4)).toMatchObject({ outcome: 'REJECTED', errorCode: 'logistics.dangerous_goods_import.kind_invalid', field: 'kind' });
    expect(outcome(5)).toMatchObject({ outcome: 'REJECTED', errorCode: 'logistics.dangerous_goods_import.duplicate_row' });
    expect(outcome(6)).toMatchObject({ outcome: 'REJECTED', errorCode: 'logistics.dangerous_goods_class.has_divisions_immutable' });
    expect(outcome(7)).toMatchObject({ outcome: 'REJECTED', errorCode: 'logistics.code_invalid', field: 'code' });
    expect(outcome(8)).toMatchObject({ outcome: 'REJECTED', errorCode: 'logistics.dangerous_goods_division.shape_mismatch' });
    expect(outcome(9)).toMatchObject({ outcome: 'REJECTED', errorCode: 'logistics.dangerous_goods_division.class_mismatch' });
    expect(outcome(10)).toMatchObject({ outcome: 'REJECTED', errorCode: 'validation.required', field: 'classCode' });
    expect(outcome(11)).toMatchObject({ outcome: 'REJECTED', errorCode: 'validation.date_invalid', field: 'validFrom' });
    expect(preview.summary).toEqual({ processed: 10, created: 1, updated: 1, unchanged: 0, rejected: 8, skipped: 0 });
  });

  it('DI-03 aplica con la misma huella y versión: crea Inactive sin sembrar, no activa nada y sube la versión', async () => {
    const { api, store } = setup();
    store.dangerousGoodsDivisions.delete('6.2');
    const file = workbook([
      ['CLASS', '3', '', 'false', 'Líquidos inflamables', 'Nueva descripción', '', ''],
      ['DIVISION', '6.2', '6', '', 'Sustancias infecciosas', 'Patógenos', '', ''],
    ]);
    const preview = await api.previewDangerousGoodsImport(file);
    const result = await api.executeDangerousGoodsImport({ file, expectedSha256: preview.sha256, expectedCatalogVersion: preview.catalogVersion });
    expect(result).toMatchObject({ applied: true, catalogVersion: preview.catalogVersion + 2, summary: { created: 1, updated: 1 } });
    expect(await api.getDangerousGoodsDivision('6.2')).toMatchObject({ status: 'Inactive', seeded: false, description: 'Patógenos', createdBy: 'prueba' });
    expect(await api.getDangerousGoodsClass('3')).toMatchObject({ status: 'Active', description: 'Nueva descripción', version: 3 });
  });

  it('D-1070 DI-03 con una fila rechazada es 422 import_invalid con el informe y no escribe nada', async () => {
    const { api, store } = setup();
    store.dangerousGoodsDivisions.delete('6.2');
    const file = workbook([
      ['DIVISION', '6.2', '6', '', 'Sustancias infecciosas', 'Patógenos', '', ''],
      ['DIVISION', '9.9', '6', '', 'Fuera de su categoría', '', '', ''],
    ]);
    const preview = await api.previewDangerousGoodsImport(file);
    const version = store.dangerousGoodsCatalogVersion;
    const error = await api.executeDangerousGoodsImport({ file, expectedSha256: preview.sha256, expectedCatalogVersion: preview.catalogVersion }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(MdmProblemError);
    const problem = (error as MdmProblemError).problem;
    expect(problem).toMatchObject({ status: 422, code: 'logistics.dangerous_goods_import.import_invalid', dangerousGoodsImportReport: { applied: false, summary: { created: 0, skipped: 1, rejected: 1 } } });
    expect(problem.dangerousGoodsImportReport?.rows.map((row) => row.outcome)).toEqual(['SKIPPED', 'REJECTED']);
    expect(store.dangerousGoodsDivisions.has('6.2')).toBe(false);
    expect(store.dangerousGoodsCatalogVersion).toBe(version);
  });

  it('409 preview_stale si cambió el catálogo o el libro; 400 sin la huella', async () => {
    const { api } = setup();
    const file = workbook([['CLASS', '3', '', 'false', 'Líquidos', '', '', '']]);
    const preview = await api.previewDangerousGoodsImport(file);
    await api.activateDangerousGoodsDivision('2.3', 1);
    expect(await failure(api.executeDangerousGoodsImport({ file, expectedSha256: preview.sha256, expectedCatalogVersion: preview.catalogVersion }))).toMatchObject({ status: 409, code: 'logistics.dangerous_goods_import.preview_stale' });
    const other = workbook([['CLASS', '3', '', 'false', 'Otro nombre', '', '', '']]);
    expect(await failure(api.executeDangerousGoodsImport({ file: other, expectedSha256: preview.sha256, expectedCatalogVersion: preview.catalogVersion + 1 }))).toMatchObject({ status: 409 });
    expect(await api.getDangerousGoodsClass('3')).toMatchObject({ name: 'Líquidos inflamables' });
    expect(await failure(api.executeDangerousGoodsImport({ file, expectedSha256: '', expectedCatalogVersion: 1 }))).toMatchObject({ status: 400, code: 'validation.failed' });
  });

  it('422 file_invalid: no es .xlsx, sin la hoja, otra cabecera o vacío', async () => {
    const { api } = setup();
    const invalid = async (file: File) => failure(api.previewDangerousGoodsImport(file));
    expect(await invalid(new File(['kind;code'], 'clases.csv'))).toMatchObject({ status: 422, code: 'logistics.dangerous_goods_import.file_invalid', detail: 'El archivo no es un libro de Excel (.xlsx).' });
    expect(await invalid(workbook([CLASS_3], 'Hoja1'))).toMatchObject({ status: 422, detail: 'El libro no tiene la hoja «Clases IMO».' });
    const header = new File([new Uint8Array(writeXlsx({ sheet: DANGEROUS_GOODS_IMPORT_SHEET, rows: [['kind', 'code']], lists: [], maxRows: 1 }))], 'x.xlsx');
    expect(await invalid(header)).toMatchObject({ status: 422, detail: expect.stringContaining('cabecera') as unknown });
    expect(await invalid(new File([], 'vacio.xlsx'))).toMatchObject({ status: 422 });
  });

  it('lee un libro comprimido como lo guarda Excel', async () => {
    const { api } = setup();
    const preview = await api.previewDangerousGoodsImport(await deflatedWorkbook([['CLASS', '3', '', 'false', 'Líquidos', '', '', '']]));
    expect(preview.rows).toEqual([expect.objectContaining({ code: '3', outcome: 'UPDATE', changes: ['name', 'description'] }) as unknown]);
  });
});

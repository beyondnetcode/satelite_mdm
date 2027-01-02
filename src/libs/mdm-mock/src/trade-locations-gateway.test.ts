import { MdmProblemError, type ImportDiffQuery, type RegisterTradeLocationRequest, type TradeLocationQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { computeDiffs } from './geo-imports.ts';
import { LISTING_FILTERS } from './listing-rules.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Puertos (TL-01, TL-02, TL-04; API-MDM-003 0.6.0 y 0.6.1) e importaciones (IM-01 a IM-07, §3.8) del simulador. */

const READY_IMPORT = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const PAITA_DISTRICT_UBIGEO = '200501';

function gateway(role: 'RESPONSABLE_MDM' | 'ANALISTA_DATOS_MAESTROS' | null = null): MockMdmGateway {
  return new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-11-03'), actor: 'prueba', role });
}

const QUERY: TradeLocationQuery = {
  countryCode: null,
  unLocode: null,
  name: null,
  functions: [],
  uneceStatus: null,
  usableInTradeDocuments: null,
  origin: null,
  includeSites: false,
  asOf: null,
  limit: 20,
  cursor: null,
};

const ALL_DIFFS: ImportDiffQuery = { kind: null, requiresDecision: null, decision: null, applyStatus: null, limit: 50, cursor: null };

async function failure(promise: Promise<unknown>): Promise<MdmProblemError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (error instanceof MdmProblemError) return error;
  throw new Error('Se esperaba un error del contrato');
}

function districtId(mock: MockMdmGateway, ubigeo: string): string {
  const place = [...mock.store.geoPlaces.values()].find((item) => item.canonicalCode?.schemeCode === 'UBIGEO-INEI' && item.canonicalCode.value === ubigeo);
  if (place === undefined) throw new Error(`Sin distrito ${ubigeo}`);
  return place.id;
}

function newPort(mock: MockMdmGateway, change: Partial<RegisterTradeLocationRequest> = {}): RegisterTradeLocationRequest {
  return {
    unLocode: 'PEXYZ',
    officialName: 'Puerto de prueba',
    nameWithoutDiacritics: null,
    parentId: districtId(mock, PAITA_DISTRICT_UBIGEO),
    functions: ['SEAPORT'],
    uneceStatus: 'RQ',
    uneceStatusDate: '2026-11-03',
    iataCode: null,
    geoReference: null,
    sourceCode: 'UNECE',
    sourceVersion: null,
    reason: 'Aún no figura en la publicación vigente',
    ...change,
  };
}

describe('TL-01 en el simulador: filtro mínimo y origen', () => {
  it.each([
    ['sin filtros', QUERY],
    ['solo función, estado y validez', { ...QUERY, functions: ['SEAPORT' as const], uneceStatus: 'AI' as const, usableInTradeDocuments: true }],
    ['texto de dos caracteres', { ...QUERY, name: 'ca', unLocode: 'PE' }],
  ])('%s: 422 validation.filter_required con país, UN/LOCODE y nombre', async (_name, query) => {
    const error = await failure(gateway().searchTradeLocations(query));
    expect(error.problem).toMatchObject({ status: 422, code: 'validation.filter_required' });
    expect(error.problem.query?.requiredFilters).toEqual(LISTING_FILTERS.tradeLocations);
  });

  it('con país, 3 caracteres de UN/LOCODE o de nombre responde, y cada fila lleva su origen', async () => {
    const mock = gateway();
    const peru = await mock.searchTradeLocations({ ...QUERY, countryCode: 'PE' });
    expect(peru.items.map((item) => item.tradeLocation.unLocode)).toContain('PEPAI');
    expect(peru.items.find((item) => item.tradeLocation.unLocode === 'PECHY')?.tradeLocation.origin).toBe('Manual');
    expect((await mock.searchTradeLocations({ ...QUERY, unLocode: 'PEP' })).items.map((item) => item.tradeLocation.unLocode)).toEqual(['PEPAI']);
    expect((await mock.searchTradeLocations({ ...QUERY, name: 'mat' })).items.map((item) => item.tradeLocation.unLocode)).toEqual(['PEMRI']);
    expect((await mock.searchTradeLocations({ ...QUERY, countryCode: 'PE', origin: 'Manual' })).items.map((item) => item.tradeLocation.unLocode)).toEqual(['PECHY']);
  });

  it('«Válido para documentos» lo deriva el servidor: solo frontera, en estudio o inactivo no lo son', async () => {
    const page = await gateway().searchTradeLocations({ ...QUERY, countryCode: 'PE' });
    const usable = new Map(page.items.map((item) => [item.tradeLocation.unLocode, item.tradeLocation.usableInTradeDocuments]));
    expect(usable.get('PEPAI')).toBe(true);
    expect(usable.get('PEDES')).toBe(false);
    expect(usable.get('PECHY')).toBe(false);
    expect(usable.get('PESVY')).toBe(false);
  });
});

describe('TL-02 y TL-04: alta y corrección puntual con motivo', () => {
  it('el alta nace activa, manual y con su UN/LOCODE; repetirlo es 409 aunque el dueño esté inactivo', async () => {
    const mock = gateway();
    const created = await mock.registerTradeLocation(newPort(mock));
    const place = await mock.getPlace(created.id);
    expect(place.tradeLocation).toMatchObject({ unLocode: 'PEXYZ', origin: 'Manual', uneceStatus: 'RQ', usableInTradeDocuments: false });
    expect((await failure(mock.registerTradeLocation(newPort(mock, { unLocode: 'PESVY' })))).problem.code).toBe('geo.code.duplicate');
  });

  it('rechaza la frontera heredada, el país ajeno, la forma inválida y el motivo vacío', async () => {
    const mock = gateway();
    expect((await failure(mock.registerTradeLocation(newPort(mock, { functions: ['BORDER_CROSSING'] })))).problem.code).toBe('geo.trade_location.function_deprecated');
    expect((await failure(mock.registerTradeLocation(newPort(mock, { unLocode: 'CLXYZ' })))).problem.code).toBe('geo.code.country_mismatch');
    expect((await failure(mock.registerTradeLocation(newPort(mock, { unLocode: 'PE1AB' })))).problem.code).toBe('geo.code.invalid_format');
    expect((await failure(mock.registerTradeLocation(newPort(mock, { reason: '  ' })))).problem).toMatchObject({ status: 400, errors: { reason: ['validation.reason_required'] } });
  });

  it('solo el responsable da de alta (403 al analista)', async () => {
    const mock = gateway('ANALISTA_DATOS_MAESTROS');
    expect((await failure(mock.registerTradeLocation(newPort(mock)))).problem.code).toBe('auth.forbidden');
  });

  it('TL-04 cambia funciones y estado con la versión del lugar; con otra versión, 412', async () => {
    const mock = gateway();
    const paita = (await mock.searchTradeLocations({ ...QUERY, unLocode: 'PEPAI' })).items[0];
    if (paita === undefined) throw new Error('Falta PEPAI');
    const request = { functions: ['SEAPORT', 'RAIL'] as const, uneceStatus: 'AI' as const, uneceStatusDate: null, iataCode: 'PIO', reason: 'Corrección' };
    const written = await mock.updateTradeAttributes(paita.id, { ...request, functions: [...request.functions] }, paita.version);
    expect(written.version).toBe(paita.version + 1);
    expect((await mock.getPlace(paita.id)).tradeLocation).toMatchObject({ functions: ['SEAPORT', 'RAIL'], iataCode: 'PIO' });
    expect((await failure(mock.updateTradeAttributes(paita.id, { ...request, functions: ['SEAPORT'] }, paita.version))).problem.code).toBe('precondition.failed');
  });
});

describe('IM-01 a IM-07: importación de UN/LOCODE con revisión y aprobación', () => {
  it('el lote sembrado está listo para revisar, con la regla de decisiones del contrato', async () => {
    const mock = gateway();
    const batch = await mock.getImport(READY_IMPORT);
    expect(batch).toMatchObject({ status: 'ReadyForReview', sourceVersion: 'UN/LOCODE 2025-1', counts: { added: 3, changed: 4, removed: 1, pendingDecisions: 4 } });
    const diffs = (await mock.listImportDiffs(READY_IMPORT, ALL_DIFFS)).items;
    const byCode = new Map(diffs.map((diff) => [diff.codeValue, diff]));
    expect(byCode.get('PEPAI')).toMatchObject({ kind: 'Changed', requiresDecision: true, before: { officialName: 'Paita' }, after: { officialName: 'Paíta' } });
    expect(byCode.get('PEMRI')).toMatchObject({ kind: 'Changed', requiresDecision: false });
    expect(byCode.get('PECHY')).toMatchObject({ kind: 'Changed', requiresDecision: true, after: { origin: 'Unece' } });
    expect(byCode.get('PEDES')).toMatchObject({ kind: 'Removed', requiresDecision: true });
  });

  it('aprobar con pendientes es 409 not_reviewed; tras decidir, se aplica y la baja desactiva', async () => {
    const mock = gateway();
    const batch = await mock.getImport(READY_IMPORT);
    expect((await failure(mock.approveImport(READY_IMPORT, { reason: null }, batch.version))).problem.code).toBe('geo.import.not_reviewed');
    const pending = (await mock.listImportDiffs(READY_IMPORT, { ...ALL_DIFFS, requiresDecision: true })).items;
    const decided = await mock.decideImportDiffs(READY_IMPORT, { decisions: pending.map((diff) => ({ diffId: diff.id, decision: diff.codeValue === 'PEPAI' ? 'Exclude' : 'Accept' })) }, batch.version);
    const accepted = await mock.approveImport(READY_IMPORT, { reason: null }, decided.version);
    expect(accepted.status).toBe('Applying');
    expect((await mock.getImport(READY_IMPORT)).status).toBe('Applied');
    const peru = await mock.searchTradeLocations({ ...QUERY, countryCode: 'PE' });
    const status = new Map(peru.items.map((item) => [item.tradeLocation.unLocode, item]));
    expect(status.get('PEDES')?.status).toBe('Inactive');
    expect(status.get('PEPIO')?.tradeLocation.origin).toBe('Unece');
    expect(status.get('PEPAI')?.officialName).toBe('Paita');
    expect(status.get('PECHY')?.tradeLocation.origin).toBe('Unece');
  });

  it('si el canónico cambió desde el cálculo, aprobar es 409 stale', async () => {
    const mock = gateway();
    const paita = (await mock.searchTradeLocations({ ...QUERY, unLocode: 'PEPAI' })).items[0];
    if (paita === undefined) throw new Error('Falta PEPAI');
    await mock.deactivatePlace(paita.id, { reason: null }, paita.version);
    const pending = (await mock.listImportDiffs(READY_IMPORT, { ...ALL_DIFFS, requiresDecision: true })).items;
    const decided = await mock.decideImportDiffs(READY_IMPORT, { decisions: pending.map((diff) => ({ diffId: diff.id, decision: 'Accept' })) }, 1);
    expect((await failure(mock.approveImport(READY_IMPORT, { reason: null }, decided.version))).problem.code).toBe('geo.import.stale');
  });

  it('subir: recibido, procesando y listo; el mismo archivo otra vez es 409; demasiado grande, 413', async () => {
    const mock = gateway();
    const metadata = { sourceCode: 'UNECE', sourceVersion: 'UN/LOCODE 2025-2', dataCutoffDate: '2025-12-31', format: 'UNLOCODE_CSV' as const, countryCode: null };
    const file = new File(['PE,PEPAI,Paita'], 'loc252csv.csv');
    const accepted = await mock.uploadImport({ file, metadata });
    expect(accepted.status).toBe('Received');
    expect((await mock.getImport(accepted.id)).status).toBe('Received');
    expect((await mock.getImport(accepted.id)).status).toBe('ReadyForReview');
    expect((await failure(mock.uploadImport({ file, metadata }))).problem.code).toBe('geo.import.duplicate_file');
    const huge = new File(['x'], 'grande.csv');
    Object.defineProperty(huge, 'size', { value: 60 * 1024 * 1024 });
    expect((await failure(mock.uploadImport({ file: huge, metadata }))).problem).toMatchObject({ status: 413, code: 'request.payload_too_large' });
  });

  it('un puerto desactivado bajo un lugar desactivado se anota como error y no se propone (G-797)', () => {
    const store = new MdmMockStore();
    const ports = [...store.geoPlaces.values()];
    const salaverry = ports.find((place) => place.tradeLocation?.unLocode === 'PESVY');
    const parent = store.geoPlaces.get(salaverry?.parentId ?? '');
    if (salaverry === undefined || parent === undefined) throw new Error('Falta PESVY o su padre');
    expect(computeDiffs(store, 'PE').find((diff) => diff.codeValue === 'PESVY')?.kind).toBe('Changed');
    parent.status = 'Inactive';
    expect(computeDiffs(store, 'PE').find((diff) => diff.codeValue === 'PESVY')).toMatchObject({ kind: 'Error', requiresDecision: false, targetPlaceId: null, applyStatus: 'Skipped' });
  });

  it('rechazar exige motivo y es terminal; el analista no aprueba (403)', async () => {
    const owner = gateway();
    expect((await failure(owner.rejectImport(READY_IMPORT, { reason: ' ' }, 1))).problem.status).toBe(400);
    await owner.rejectImport(READY_IMPORT, { reason: 'Archivo equivocado' }, 1);
    expect((await owner.getImport(READY_IMPORT)).status).toBe('Rejected');
    expect((await failure(owner.rejectImport(READY_IMPORT, { reason: 'Otra vez' }, 2))).problem.code).toBe('geo.import.already_decided');
    expect((await failure(gateway('ANALISTA_DATOS_MAESTROS').approveImport(READY_IMPORT, { reason: null }, 1))).problem.code).toBe('auth.forbidden');
  });
});

describe('comportamiento construido (API-MDM-003 0.6.2): cursor, filtro de IM-01, bajas y motivo del fallo', () => {
  it('TL-01 pagina por cursor en orden (unLocode, id), sin total; un cursor de otra consulta es 400', async () => {
    const mock = gateway();
    const first = await mock.searchTradeLocations({ ...QUERY, countryCode: 'PE', limit: 3 });
    expect(first.items.map((item) => item.tradeLocation.unLocode)).toEqual(['PEAQP', 'PECHY', 'PECLL']);
    expect(first.hasMore).toBe(true);
    const second = await mock.searchTradeLocations({ ...QUERY, countryCode: 'PE', limit: 3, cursor: first.nextCursor });
    expect(second.items[0]?.tradeLocation.unLocode).toBe('PEDES');
    expect((await failure(mock.searchTradeLocations({ ...QUERY, name: 'cal', limit: 3, cursor: first.nextCursor }))).problem.status).toBe(400);
    expect((await failure(mock.searchTradeLocations({ ...QUERY, countryCode: 'PE', limit: 201 }))).problem.code).toBe('validation.limit_out_of_range');
  });

  it('IM-01 exige sourceCode o status; IM-04 pone la baja con lineNumber 0 y los lugares propios son Manual', async () => {
    const mock = gateway();
    const error = await failure(mock.listImports({ status: null, sourceCode: null, limit: 20, cursor: null }));
    expect(error.problem.query?.requiredFilters).toEqual(['sourceCode', 'status']);
    const page = await mock.listImports({ status: null, sourceCode: 'UNECE', limit: 1, cursor: null });
    expect(page).toMatchObject({ hasMore: true, items: [{ sourceVersion: 'UN/LOCODE 2025-1', failureReason: null }] });
    const removed = (await mock.listImportDiffs(READY_IMPORT, { ...ALL_DIFFS, kind: 'Removed' })).items;
    expect(removed.map((diff) => diff.lineNumber)).toEqual([0]);
    const sites = await mock.searchTradeLocations({ ...QUERY, unLocode: 'PECLL', includeSites: true });
    expect(sites.items.map((item) => [item.canonicalCode?.value, item.tradeLocation.origin])).toEqual([['PECLL', 'Unece'], ['PECLL-DT01', 'Manual']]);
  });

  it('un archivo ilegible deja el lote Failed con su motivo', async () => {
    const mock = gateway();
    const metadata = { sourceCode: 'UNECE', sourceVersion: 'UN/LOCODE 2026-1', dataCutoffDate: '2026-06-30', format: 'UNLOCODE_CSV' as const, countryCode: null };
    const accepted = await mock.uploadImport({ file: new File(['x'], 'ilegible.csv'), metadata });
    await mock.getImport(accepted.id);
    expect(await mock.getImport(accepted.id)).toMatchObject({ status: 'Failed', failureReason: expect.stringContaining('filas legibles') as unknown });
  });
});

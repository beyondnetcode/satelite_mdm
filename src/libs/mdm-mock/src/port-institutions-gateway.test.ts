import { MdmProblemError, PORT_INSTITUTION_IMPORT_COLUMNS, withResponseValidation, type MdmGateway, type MdmProblem, type MdmRole, type PortInstitutionQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Asociaciones Puerto ↔ Institución Portuaria en el mock (PROP-MDM-008 0.2.0 §3.3, §4 y §7). */

const TODAY = '2026-11-10';

function setup({ role = null }: { role?: MdmRole | null } = {}) {
  const store = new MdmMockStore();
  const api: MdmGateway = withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(TODAY), actor: 'prueba', role }));
  const placeId = (unLocode: string): string => {
    const place = [...store.geoPlaces.values()].find((item) => item.tradeLocation?.unLocode === unLocode || item.tradeLocation?.siteCode === unLocode);
    if (place === undefined) throw new Error(`Sin lugar ${unLocode}`);
    return place.id;
  };
  const partyId = (code: string): string => {
    const party = [...store.parties.values()].find((item) => item.code === code);
    if (party === undefined) throw new Error(`Sin organización ${code}`);
    return party.id;
  };
  return { store, api, placeId, partyId };
}

async function failure(promise: Promise<unknown>): Promise<MdmProblem> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof MdmProblemError) return error.problem;
    throw error;
  }
  throw new Error('Se esperaba un error del contrato');
}

const QUERY: PortInstitutionQuery = { search: null, unLocode: null, institutionPartyId: null, status: null, limit: 50, cursor: null };

const csv = (...rows: readonly string[]): Blob => new Blob([[PORT_INSTITUTION_IMPORT_COLUMNS.join(','), ...rows].join('\r\n')], { type: 'text/csv' });

describe('semilla de §7', () => {
  it('asociaciones del Perú y del exterior con su código, GISIS y estado; PESVY-OPANDINA inactiva', async () => {
    const { api } = setup();
    const page = await api.listPortInstitutions({ ...QUERY, search: 'PEC' });
    expect(page.items.map((item) => [item.code, item.gisisNumber, item.status])).toEqual([
      ['PECLL-APM', 'PECLL-0055', 'Active'],
      ['PECLL-DPWORLD', 'PECLL-0046', 'Active'],
    ]);
    const all = [...(await api.listPortInstitutions({ ...QUERY, status: 'active' })).items, ...(await api.listPortInstitutions({ ...QUERY, status: 'inactive' })).items];
    expect(all.filter((item) => item.code.startsWith('PE')).map((item) => item.code).sort()).toEqual(['PECLL-APM', 'PECLL-DPWORLD', 'PEILQ-OPANDINA', 'PEILQ-TGPACIFICO', 'PEPAI-TPE', 'PESVY-OPANDINA']);
    expect(all).toHaveLength(19);
    expect(all.find((item) => item.code === 'CLIQQ-TPNORTE')).toMatchObject({ status: 'Inactive', port: { unLocode: 'CLIQQ', isActive: true }, institution: { code: 'TPNORTE' } });
    const salaverry = all.find((item) => item.code === 'PESVY-OPANDINA');
    expect(salaverry).toMatchObject({ status: 'Inactive', port: { unLocode: 'PESVY', name: 'Salaverry', isActive: false }, institution: { code: 'OPANDINA', name: 'Opandina', isEligible: true }, version: 2 });
    expect(all.find((item) => item.code === 'PECLL-DPWORLD')).toMatchObject({ description: 'Puerto del Callao – DP World Callao S.R.L.', institution: { name: 'DP World Callao S.R.L.' } });
  });

  it('TPPISCO tiene el rol terminado: P-01 por rol vigente y estado activo no la ofrece', async () => {
    const { api } = setup();
    const institutions = await api.listParties({
      search: null,
      roleTypeCode: null,
      roleTypeCodes: ['PORT_INSTITUTION'],
      asOf: null,
      status: 'Active',
      type: 'ORGANIZATION',
      identifier: null,
      sortBy: 'code',
      sortOrder: 'asc',
      page: 1,
      pageSize: 20,
    });
    // Con las dos públicas de `seed.ts` (D-985); TERMINAL-MOLLENDO tiene el rol desde diciembre, aún no vigente.
    expect(institutions.items.map((party) => party.code)).toEqual(['ADMINISTRACION-PUERTOS', 'APM', 'AUTORIDAD-PORTUARIA', 'DPWORLD', 'OPANDINA', 'TGPACIFICO', 'TMGUAYAS', 'TPE', 'TPNORTE', 'TPSANANTONIO']);
    expect((await api.listRoleTypes({ partyType: 'ORGANIZATION', includeInactive: false })).items.find((type) => type.code === 'PORT_INSTITUTION')).toMatchObject({
      name: 'Institución portuaria',
      unEdifact3035Code: null,
      requiresFiscalIdentifier: false,
      allowedPartyTypes: ['ORGANIZATION'],
    });
  });
});

describe('PI-01: consulta con filtro mínimo (§4.1)', () => {
  it('sin filtro, 422 con los filtros aceptados; un texto de menos de 3 caracteres no cuenta, y junto a otro filtro es 400', async () => {
    const { api } = setup();
    const problem = await failure(api.listPortInstitutions(QUERY));
    expect(problem).toMatchObject({ status: 422, code: 'validation.filter_required' });
    expect(problem.query?.requiredFilters).toEqual(['search', 'unLocode', 'institutionPartyId', 'status']);
    expect(await failure(api.listPortInstitutions({ ...QUERY, search: 'dp' }))).toMatchObject({ status: 422, code: 'validation.filter_required' });
    expect(await failure(api.listPortInstitutions({ ...QUERY, search: 'dp', status: 'active' }))).toMatchObject({ status: 400, errors: { search: ['validation.out_of_range'] } });
    expect(await failure(api.listPortInstitutions({ ...QUERY, search: 'x'.repeat(101) }))).toMatchObject({ status: 400, errors: { search: ['validation.search_too_long'] } });
    expect(await failure(api.listPortInstitutions({ ...QUERY, unLocode: 'PECL1' }))).toMatchObject({ status: 400, errors: { unLocode: ['validation.pattern_mismatch'] } });
    expect(await failure(api.listPortInstitutions({ ...QUERY, institutionPartyId: 'x' }))).toMatchObject({ status: 400, errors: { institutionPartyId: ['validation.id_invalid'] } });
    // El UN/LOCODE se compara en mayúsculas, como en mdm-api.
    expect((await api.listPortInstitutions({ ...QUERY, unLocode: ' pecll ' })).items).toHaveLength(2);
  });

  it('el código empieza por el texto; descripción, UN/LOCODE e institución lo contienen, sin mayúsculas ni tildes', async () => {
    const { api } = setup();
    const codes = async (search: string) => (await api.listPortInstitutions({ ...QUERY, search })).items.map((item) => item.code);
    expect(await codes('pecll-dp')).toEqual(['PECLL-DPWORLD']);
    expect(await codes('  dp   world ')).toEqual(['PECLL-DPWORLD']);
    expect(await codes('opandina')).toEqual(['PEILQ-OPANDINA', 'PESVY-OPANDINA']);
    expect(await codes('PÚERTO del')).toEqual(['PECLL-APM', 'PECLL-DPWORLD']);
    expect(await codes('WORLD')).toEqual(['PECLL-DPWORLD']);
  });

  it('filtra por UN/LOCODE exacto, por institución y por estado, y pagina por cursor', async () => {
    const { api, partyId } = setup();
    expect((await api.listPortInstitutions({ ...QUERY, unLocode: 'PECLL' })).items).toHaveLength(2);
    expect((await api.listPortInstitutions({ ...QUERY, institutionPartyId: partyId('OPANDINA'), status: 'active' })).items.map((item) => item.code)).toEqual(['PEILQ-OPANDINA']);
    const first = await api.listPortInstitutions({ ...QUERY, unLocode: 'PECLL', limit: 1 });
    expect(first).toMatchObject({ items: [{ code: 'PECLL-APM' }], hasMore: true });
    const second = await api.listPortInstitutions({ ...QUERY, unLocode: 'PECLL', limit: 1, cursor: first.nextCursor });
    expect(second).toMatchObject({ items: [{ code: 'PECLL-DPWORLD' }], hasMore: false, nextCursor: null });
    expect(await failure(api.listPortInstitutions({ ...QUERY, unLocode: 'PECLL', limit: 201 }))).toMatchObject({ status: 422, code: 'validation.limit_out_of_range' });
  });

  it('en modo vacío no hay filas, pero el filtro mínimo sigue', async () => {
    const empty = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock(TODAY), mode: 'empty' });
    expect(await failure(empty.listPortInstitutions(QUERY))).toMatchObject({ code: 'validation.filter_required' });
    await expect(empty.listPortInstitutions({ ...QUERY, status: 'active' })).resolves.toEqual({ items: [], nextCursor: null, hasMore: false });
  });
});

describe('PI-02: alta (§3.3 y §4.2)', () => {
  it('sin código lo arma desde Party.Code y sin descripción la genera; nace activa con versión 1', async () => {
    const { api, placeId, partyId } = setup();
    const created = await api.createPortInstitution({ portPlaceId: placeId('PEMRI'), institutionPartyId: partyId('OPANDINA'), code: null, description: null, gisisNumber: ' pemri-0001 ' });
    expect(created).toEqual({ code: 'PEMRI-OPANDINA', version: 1 });
    expect(await api.getPortInstitution('PEMRI-OPANDINA')).toMatchObject({
      description: 'Matarani – Opandina',
      gisisNumber: 'PEMRI-0001',
      status: 'Active',
      port: { unLocode: 'PEMRI' },
      createdBy: 'prueba',
      updatedAt: null,
    });
  });

  it('acepta un sufijo propio (normalizado) que empiece por el UN/LOCODE; si no, 422', async () => {
    const { api, placeId, partyId } = setup();
    const base = { portPlaceId: placeId('PECHY'), institutionPartyId: partyId('OPANDINA'), description: 'Chancay – Opandina', gisisNumber: null };
    expect(await failure(api.createPortInstitution({ ...base, code: 'PECLL-OPANDINA' }))).toMatchObject({ status: 422, code: 'logistics.port_institution.code_port_mismatch' });
    expect(await failure(api.createPortInstitution({ ...base, code: 'PECHY-' }))).toMatchObject({ status: 422, code: 'logistics.code_invalid' });
    await expect(api.createPortInstitution({ ...base, code: ' pechy-andina ' })).resolves.toEqual({ code: 'PECHY-ANDINA', version: 1 });
  });

  it('el par repetido es 409 duplicate y el detalle nombra la existente e invita a reactivarla si está desactivada', async () => {
    const { api, placeId, partyId } = setup();
    const pair = (unLocode: string, institution: string) => ({ portPlaceId: placeId(unLocode), institutionPartyId: partyId(institution), code: null, description: null, gisisNumber: null });
    expect(await failure(api.createPortInstitution({ ...pair('PECLL', 'DPWORLD'), code: 'PECLL-DPW2' }))).toMatchObject({
      status: 409,
      code: 'logistics.port_institution.duplicate',
      detail: 'El puerto y la institución ya están asociados en PECLL-DPWORLD.',
    });
    await api.deactivatePortInstitution('PEPAI-TPE', 1);
    expect((await failure(api.createPortInstitution(pair('PEPAI', 'TPE')))).detail).toContain('PEPAI-TPE, que está desactivada: reactívala');
  });

  it('puerto: desconocido (no portuario, lugar propio o división) 422; inactivo 409', async () => {
    const { api, placeId, partyId } = setup();
    const body = (portPlaceId: string) => ({ portPlaceId, institutionPartyId: partyId('OPANDINA'), code: null, description: null, gisisNumber: null });
    for (const place of ['PEAQP', 'PECLL-DT01']) {
      expect(await failure(api.createPortInstitution(body(placeId(place))))).toMatchObject({ status: 422, code: 'logistics.port_institution.port_unknown' });
    }
    expect(await failure(api.createPortInstitution(body('90000000-0000-4000-8000-000000000001')))).toMatchObject({ code: 'logistics.port_institution.port_unknown' });
    expect(await failure(api.createPortInstitution(body(placeId('PESVY'))))).toMatchObject({ status: 409, code: 'logistics.port_institution.port_inactive' });
  });

  it('institución: desconocida 422; sin el rol vigente (TPPISCO, ACME) 409', async () => {
    const { api, placeId, partyId } = setup();
    const body = (institutionPartyId: string) => ({ portPlaceId: placeId('PEMRI'), institutionPartyId, code: null, description: null, gisisNumber: null });
    expect(await failure(api.createPortInstitution(body('b0000000-0000-4000-8000-000000009999')))).toMatchObject({ status: 422, code: 'logistics.port_institution.institution_unknown' });
    expect(await failure(api.createPortInstitution(body(partyId('TPPISCO'))))).toMatchObject({ status: 409, code: 'logistics.port_institution.institution_not_eligible' });
    expect(await failure(api.createPortInstitution(body(partyId('ACME'))))).toMatchObject({ status: 409, code: 'logistics.port_institution.institution_not_eligible' });
  });

  it('GISIS: formato y prefijo 422; repetido entre activas 409; tras desactivar la vieja, el traspaso lo admite', async () => {
    const { api, placeId, partyId } = setup();
    const body = (gisisNumber: string) => ({ portPlaceId: placeId('PECLL'), institutionPartyId: partyId('OPANDINA'), code: null, description: null, gisisNumber });
    expect(await failure(api.createPortInstitution(body('PECLL-46')))).toMatchObject({ status: 422, code: 'logistics.port_institution.gisis_invalid' });
    expect(await failure(api.createPortInstitution(body('PEPAI-0012')))).toMatchObject({ status: 422, code: 'logistics.port_institution.gisis_port_mismatch' });
    expect(await failure(api.createPortInstitution(body('PECLL-0046')))).toMatchObject({ status: 409, code: 'logistics.port_institution.gisis_not_unique' });
    await api.deactivatePortInstitution('PECLL-DPWORLD', 1);
    await expect(api.createPortInstitution(body('PECLL-0046'))).resolves.toEqual({ code: 'PECLL-OPANDINA', version: 1 });
  });

  it('código repetido 409; cuerpo con un campo no declarado 400; sin logistics.maintain 403', async () => {
    const { api, placeId, partyId } = setup();
    const body = { portPlaceId: placeId('PEMRI'), institutionPartyId: partyId('OPANDINA'), code: 'PEMRI-X', description: null, gisisNumber: null };
    await api.createPortInstitution(body);
    expect(await failure(api.createPortInstitution({ ...body, institutionPartyId: partyId('APM') }))).toMatchObject({ status: 409, code: 'logistics.code_not_unique' });
    expect(await failure(api.createPortInstitution({ ...body, status: 'Active' } as typeof body))).toMatchObject({ status: 400, errors: { status: ['validation.field_not_allowed'] } });
    const reader = setup({ role: 'CONSULTOR' });
    expect(await failure(reader.api.createPortInstitution({ ...body, portPlaceId: reader.placeId('PEMRI'), institutionPartyId: reader.partyId('OPANDINA') }))).toMatchObject({ status: 403 });
  });
});

describe('PI-04 a PI-06: cambio, reactivación y desactivación', () => {
  it('cambia descripción y GISIS con If-Match; nulo quita el GISIS; 412 con versión vieja y 428 sin versión', async () => {
    const { api } = setup();
    await expect(api.changePortInstitution('PECLL-DPWORLD', { code: 'pecll-dpworld', description: 'DP World en el Callao', gisisNumber: 'PECLL-0047' }, 1)).resolves.toEqual({ version: 2 });
    expect(await api.getPortInstitution('PECLL-DPWORLD')).toMatchObject({ description: 'DP World en el Callao', gisisNumber: 'PECLL-0047', updatedBy: 'prueba' });
    await api.changePortInstitution('PECLL-DPWORLD', { code: 'PECLL-DPWORLD', description: 'DP World en el Callao', gisisNumber: null }, 2);
    expect((await api.getPortInstitution('PECLL-DPWORLD')).gisisNumber).toBeNull();
    expect(await failure(api.changePortInstitution('PECLL-DPWORLD', { code: 'PECLL-DPWORLD', description: 'x', gisisNumber: null }, 1))).toMatchObject({ status: 412 });
    expect(await failure(api.changePortInstitution('PECLL-DPWORLD', { code: 'PECLL-DPWORLD', description: 'x', gisisNumber: null }, 0))).toMatchObject({ status: 428, code: 'precondition.required' });
  });

  it('el código no cambia (422), el puerto no viaja (400) y el GISIS de otra activa es 409', async () => {
    const { api, placeId } = setup();
    expect(await failure(api.changePortInstitution('PECLL-APM', { code: 'PECLL-APM2', description: 'x', gisisNumber: null }, 1))).toMatchObject({ status: 422, code: 'logistics.code_immutable' });
    const withPort = { code: 'PECLL-APM', description: 'x', gisisNumber: null, portPlaceId: placeId('PECLL') };
    expect(await failure(api.changePortInstitution('PECLL-APM', withPort, 1))).toMatchObject({ status: 400, errors: { portPlaceId: ['validation.field_not_allowed'] } });
    expect(await failure(api.changePortInstitution('PECLL-APM', { code: 'PECLL-APM', description: 'x', gisisNumber: 'PECLL-0046' }, 1))).toMatchObject({ status: 409, code: 'logistics.port_institution.gisis_not_unique' });
    expect(await failure(api.changePortInstitution('PEXXX-NO', { code: 'PEXXX-NO', description: 'x', gisisNumber: null }, 1))).toMatchObject({ status: 404 });
  });

  it('desactiva y reactiva; ya activa o ya inactiva es 409; reactivar revalida puerto, institución y GISIS', async () => {
    const { api, store } = setup();
    expect(await failure(api.activatePortInstitution('PECLL-APM', 1))).toMatchObject({ status: 409, code: 'logistics.already_active' });
    await expect(api.deactivatePortInstitution('PECLL-APM', 1)).resolves.toEqual({ version: 2 });
    expect(await failure(api.deactivatePortInstitution('PECLL-APM', 2))).toMatchObject({ status: 409, code: 'logistics.already_inactive' });
    // Otra activa toma su GISIS mientras está desactivada: reactivarla choca.
    await api.changePortInstitution('PECLL-DPWORLD', { code: 'PECLL-DPWORLD', description: 'x', gisisNumber: 'PECLL-0055' }, 1);
    expect(await failure(api.activatePortInstitution('PECLL-APM', 2))).toMatchObject({ status: 409, code: 'logistics.port_institution.gisis_not_unique' });
    expect(await failure(api.activatePortInstitution('PESVY-OPANDINA', 2))).toMatchObject({ status: 409, code: 'logistics.port_institution.port_inactive' });
    // La institución deja de ser elegible: la asociación sigue y la ficha lo avisa, pero no se reactiva.
    const tpe = [...store.parties.values()].find((party) => party.code === 'TPE');
    if (tpe !== undefined) tpe.status = 'Suspended';
    expect((await api.getPortInstitution('PEPAI-TPE')).institution.isEligible).toBe(false);
    await api.deactivatePortInstitution('PEPAI-TPE', 1);
    expect(await failure(api.activatePortInstitution('PEPAI-TPE', 2))).toMatchObject({ status: 409, code: 'logistics.port_institution.institution_not_eligible' });
  });
});

describe('PI-07: carga masiva CSV (§4.3)', () => {
  it('con dryRun valida sin escribir; sin errores crea todas las filas activas de una vez', async () => {
    const { api } = setup();
    const file = csv('PEMRI,OPANDINA,,,PEMRI-0002', 'pechy,apm,PECHY-APM,"Chancay, terminal multipropósito",');
    expect(await api.importPortInstitutions({ file, dryRun: true })).toEqual({ dryRun: true, rows: 2, valid: 2, created: 0, errors: [] });
    expect((await api.listPortInstitutions({ ...QUERY, search: 'PEMRI' })).items).toEqual([]);
    expect(await api.importPortInstitutions({ file, dryRun: false })).toEqual({ dryRun: false, rows: 2, valid: 2, created: 2, errors: [] });
    expect(await api.getPortInstitution('PEMRI-OPANDINA')).toMatchObject({ description: 'Matarani – Opandina', gisisNumber: 'PEMRI-0002', status: 'Active' });
    expect((await api.getPortInstitution('PECHY-APM')).description).toBe('Chancay, terminal multipropósito');
  });

  it('informe por fila: fórmulas, puerto, institución, prefijos, duplicados en el archivo y frente a lo guardado; todo o nada', async () => {
    const { api } = setup();
    const file = csv(
      'PEMRI,OPANDINA,,=SUM(A1),',
      'PEAQP,OPANDINA,,,',
      'PEMRI,TPPISCO,,,',
      'PEMRI,APM,,,PEPAI-0012',
      'PECLL,DPWORLD,,,',
      'PECHY,TPE,,,',
      'PECHY,TPE,,,',
      'PECHY,APM,PEMRI-APM,,',
    );
    const report = await api.importPortInstitutions({ file, dryRun: true });
    expect(report).toMatchObject({ dryRun: true, rows: 8, valid: 1, created: 0 });
    expect(report.errors.map((error) => [error.line, error.field, error.code])).toEqual([
      [2, 'description', 'validation.formula_not_allowed'],
      [3, 'unLocode', 'logistics.port_institution.port_unknown'],
      [4, 'institutionCode', 'logistics.port_institution.institution_not_eligible'],
      [5, 'gisisNumber', 'logistics.port_institution.gisis_port_mismatch'],
      [6, null, 'logistics.port_institution.duplicate'],
      [6, 'code', 'logistics.code_not_unique'],
      [8, null, 'logistics.port_institution.duplicate'],
      [8, 'code', 'logistics.code_not_unique'],
      [9, 'code', 'logistics.port_institution.code_port_mismatch'],
    ]);
    expect(report.errors.find((error) => error.line === 5)?.message).toBe('El número GISIS PEPAI-0012 no es del puerto PEMRI.');
    expect(report.errors.find((error) => error.line === 8)?.message).toContain('ya están en la línea 7');
    const rejected = await failure(api.importPortInstitutions({ file, dryRun: false }));
    expect(rejected).toMatchObject({ status: 422, code: 'logistics.port_institution.import_invalid', importReport: { dryRun: false, rows: 8, valid: 1, created: 0 } });
    expect((await api.listPortInstitutions({ ...QUERY, search: 'PEMRI' })).items).toEqual([]);
  });

  it('una línea mal formada es un error de esa fila; las comillas admiten saltos de línea y el BOM se ignora', async () => {
    const { api } = setup();
    const text = `\uFEFF${PORT_INSTITUTION_IMPORT_COLUMNS.join(',')}\n"PEMRI",OPANDINA,,"Matarani\nmuelle ""C""",\nPECHY,APM,"sin cerrar,,\n`;
    const report = await api.importPortInstitutions({ file: new Blob([text]), dryRun: true });
    expect(report).toMatchObject({ rows: 2, valid: 1 });
    expect(report.errors).toEqual([expect.objectContaining({ line: 4, field: null, code: 'validation.csv_malformed' })]);
    const short = await api.importPortInstitutions({ file: csv('PEMRI,OPANDINA'), dryRun: true });
    expect(short.errors).toEqual([expect.objectContaining({ line: 2, code: 'validation.columns_invalid', message: 'La línea tiene 2 columnas y debe tener 5.' })]);
  });

  it('como mdm-api: la cabecera distinta o ausente es un error del informe (422 al cargar); sin filas, un informe vacío', async () => {
    const { api } = setup();
    const header = await api.importPortInstitutions({ file: new Blob(['unLocode,institution\nPEMRI,APM']), dryRun: true });
    expect(header).toEqual({ dryRun: true, rows: 1, valid: 0, created: 0, errors: [expect.objectContaining({ line: 1, field: null, code: 'validation.header_invalid' })] });
    expect(await failure(api.importPortInstitutions({ file: new Blob(['unLocode,institution\nPEMRI,APM']), dryRun: false }))).toMatchObject({ status: 422, code: 'logistics.port_institution.import_invalid' });
    expect((await api.importPortInstitutions({ file: new Blob(['']), dryRun: true })).errors).toEqual([expect.objectContaining({ line: 1, code: 'validation.header_invalid' })]);
    expect(await api.importPortInstitutions({ file: csv(), dryRun: false })).toEqual({ dryRun: false, rows: 0, valid: 0, created: 0, errors: [] });
  });

  it('más de 1000 filas o un texto que no era UTF-8, 400 en el campo file; más de 1 MiB 413', async () => {
    const { api } = setup();
    const many = csv(...Array.from({ length: 1001 }, () => 'PEMRI,APM,,,'));
    expect(await failure(api.importPortInstitutions({ file: many, dryRun: true }))).toMatchObject({ status: 400, code: 'validation.failed', errors: { file: ['validation.too_many_rows'] } });
    const latin1 = new Blob([new Uint8Array([0x75, 0x6e, 0xf1, 0x0a])]);
    expect(await failure(api.importPortInstitutions({ file: latin1, dryRun: true }))).toMatchObject({ status: 400, errors: { file: ['validation.encoding_invalid'] } });
    const big = new Blob([PORT_INSTITUTION_IMPORT_COLUMNS.join(','), '\n', 'x'.repeat(1024 * 1024)]);
    expect(await failure(api.importPortInstitutions({ file: big, dryRun: true }))).toMatchObject({ status: 413 });
  });
});

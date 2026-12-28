import {
  MdmProblemError,
  catalogOf,
  parseExternalSystem,
  parseOrNull,
  withResponseValidation,
  type ExternalSystemEntryInput,
  type ExternalSystemInput,
  type ExternalSystemObjectTypeInput,
  type MdmErrorCode,
  type MdmGateway,
  type MdmRole,
} from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { SERVICE_IDS } from './service-seed.ts';
import { MdmMockStore } from './store.ts';

/** Catálogo de sistemas externos (C-09 a C-13, §3.7, G-564) y su uso por X-02 y S-23. */

function gateway(role: MdmRole | null = null, store = new MdmMockStore()): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock('2026-10-28'), actor: 'prueba', role }));
}

/**
 * Una referencia ANTERIOR al catálogo, de un sistema que el catálogo no tiene (G-564). La semilla ya no trae ninguna: mdm-api no
 * puede crearlas (X-02 rechaza lo que no casa), así que solo existen por datos previos al catálogo (D-962).
 */
function withLegacyReference(store: MdmMockStore): string {
  const id = store.newId();
  store.externalReferences.set(id, {
    id,
    systemCode: 'TRANSPORTE',
    systemInstance: 'PRD',
    externalObjectType: 'CARRIER',
    externalKey: 'T-001',
    mdmObjectType: 'PARTY',
    mdmObjectId: ORG_PARTY_ID,
    partyId: ORG_PARTY_ID,
    syncStatus: 'Linked',
    lastSyncedVersion: 1,
    version: 1,
    createdAt: '2026-01-01T15:00:00.000+00:00',
    createdBy: 'carga-inicial',
    updatedAt: null,
    updatedBy: null,
  });
  return id;
}

async function expectProblem(promise: Promise<unknown>, status: number, code: MdmErrorCode): Promise<void> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(MdmProblemError);
  if (error instanceof MdmProblemError) expect({ status: error.problem.status, code: error.problem.code }).toEqual({ status, code });
}

const entry = (code: string, isActive = true): ExternalSystemEntryInput => ({ code, name: `Nombre ${code}`, isActive });
const objectType = (code: string, appliesTo: NonNullable<ExternalSystemObjectTypeInput['appliesTo']>, isActive = true): ExternalSystemObjectTypeInput => ({ ...entry(code, isActive), appliesTo });
/** Los tipos de la carga inicial del ERP, tal como los reenvía quien edita (C-11 reemplaza la lista y nada se quita). */
const ERP_TYPES = (...overrides: ExternalSystemObjectTypeInput[]): ExternalSystemObjectTypeInput[] =>
  [
    objectType('COMPANY', ['PARTY']),
    objectType('ESTABLISHMENT', ['ESTABLISHMENT']),
    objectType('SALES_SERVICE', ['SERVICE']),
    objectType('BRANCH', ['ESTABLISHMENT']),
    objectType('CUSTOMER', ['PARTY']),
    objectType('PURCHASE_SERVICE', ['SERVICE']),
  ].map((item) => overrides.find((over) => over.code === item.code) ?? item);
/** Las instancias del ERP de la semilla: PROD y la de demostración PRD-100 (D-962). */
const ERP_INSTANCES = (prodActive = true): ExternalSystemEntryInput[] => [entry('PROD', prodActive), entry('PRD-100')];
const INPUT: ExternalSystemInput = { name: 'Sistema de almacén', description: null, instances: [entry('callao')], objectTypes: [entry('site')] };
const ALL = { includeInactive: true } as const;

describe('C-09: lectura del catálogo', () => {
  it('trae el ERP sembrado con sus instancias y tipos de objeto (los de demostración incluidos), cada uno con su appliesTo', async () => {
    const page = await gateway().listExternalSystems(ALL);
    expect(parseOrNull(catalogOf(parseExternalSystem), page)).not.toBeNull();
    const erp = page.items.find((item) => item.code === 'ERP');
    expect(erp).toMatchObject({ code: 'ERP', origin: 'GROUP', acceptsReferences: true, isActive: true, version: 1 });
    expect(erp?.instances.map((item) => item.code)).toEqual(['PROD', 'PRD-100']);
    expect(erp?.objectTypes.map((item) => [item.code, ...item.appliesTo])).toEqual([
      ['COMPANY', 'PARTY'],
      ['ESTABLISHMENT', 'ESTABLISHMENT'],
      ['SALES_SERVICE', 'SERVICE'],
      ['BRANCH', 'ESTABLISHMENT'],
      ['CUSTOMER', 'PARTY'],
      ['PURCHASE_SERVICE', 'SERVICE'],
    ]);
  });

  it('el catálogo trae las diez siglas de la suite como INTERNAL, el ERP del grupo y el SAP de clientes (PROP-MDM-006 §3.4 y §10)', async () => {
    const page = await gateway().listExternalSystems(ALL);
    expect(page.items.map((item) => [item.code, item.origin, item.acceptsReferences])).toEqual([
      ['CMS', 'INTERNAL', false],
      ['CNS', 'INTERNAL', false],
      ['DT', 'INTERNAL', false],
      ['ERP', 'GROUP', true],
      ['MDM', 'INTERNAL', false],
      ['SAP', 'CUSTOMER', true],
      ['SIL', 'INTERNAL', true],
      ['TMS', 'INTERNAL', false],
      ['UMS', 'INTERNAL', true],
      ['WMS', 'INTERNAL', true],
      ['XMS', 'INTERNAL', true],
      ['YMS', 'INTERNAL', false],
    ]);
    expect(page.items.find((item) => item.code === 'UMS')).toMatchObject({ name: 'Sistema de Usuarios', instances: [{ code: 'PROD' }] });
    expect(page.items.find((item) => item.code === 'CNS')).toMatchObject({ name: 'Sistema de Contenedores', instances: [], objectTypes: [] });
  });

  it('sin includeInactive oculta los desactivados', async () => {
    const api = gateway();
    await api.deactivateExternalSystem('ERP', 1);
    expect((await api.listExternalSystems({ includeInactive: false })).items.map((item) => item.code)).not.toContain('ERP');
    expect((await api.listExternalSystems(ALL)).items).toHaveLength(12);
  });
});

describe('C-10: alta', () => {
  it('normaliza los códigos (el guion de una entrada se conserva) y nace activo en versión 1', async () => {
    const api = gateway();
    await expect(api.createExternalSystem({ ...INPUT, code: ' mi-wms ', instances: [entry(' prd-100 ')] })).resolves.toEqual({ code: 'MI_WMS', version: 1 });
    const created = (await api.listExternalSystems(ALL)).items.find((item) => item.code === 'MI_WMS');
    expect(created).toMatchObject({ isActive: true, version: 1, createdBy: 'prueba' });
    expect(created?.instances.map((item) => item.code)).toEqual(['PRD-100']);
  });

  it('procedencia (DA-18): omitida es CUSTOMER, INTERNAL solo con una sigla de la suite y uno desconocido es 400', async () => {
    const api = gateway();
    await api.createExternalSystem({ ...INPUT, code: 'EXT' });
    await api.createExternalSystem({ ...INPUT, code: 'GRUPO', origin: 'GROUP' });
    const originOf = async (code: string) => (await api.listExternalSystems(ALL)).items.find((item) => item.code === code)?.origin;
    expect(await originOf('EXT')).toBe('CUSTOMER');
    expect(await originOf('GRUPO')).toBe('GROUP');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'PROPIO', origin: 'INTERNAL' }), 422, 'external_system.internal_code_unknown');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'MAL', origin: 'OTRO' as never }), 400, 'validation.failed');
    // `internal_code_unknown` va tras `code_invalid` y antes de `code_duplicate` (PROP-MDM-001 §3.2.3).
    await expectProblem(api.createExternalSystem({ ...INPUT, code: '1X', origin: 'INTERNAL' }), 422, 'external_system.code_invalid');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'CNS', origin: 'INTERNAL' }), 409, 'external_system.code_duplicate');
  });

  it('procedencia en C-11: omitida se conserva, GROUP y CUSTOMER se corrigen e INTERNAL es inmutable (400)', async () => {
    const api = gateway();
    await api.createExternalSystem({ ...INPUT, code: 'GRUPO', origin: 'GROUP' });
    const read = async (code: string) => (await api.listExternalSystems(ALL)).items.find((item) => item.code === code);
    await api.changeExternalSystem('GRUPO', { ...INPUT, name: 'Otro nombre' }, 1);
    expect(await read('GRUPO')).toMatchObject({ origin: 'GROUP', name: 'Otro nombre' });
    await expect(api.changeExternalSystem('GRUPO', { ...INPUT, origin: 'CUSTOMER' }, 2)).resolves.toEqual({ version: 3 });
    expect((await read('GRUPO'))?.origin).toBe('CUSTOMER');
    await expectProblem(api.changeExternalSystem('GRUPO', { ...INPUT, origin: 'INTERNAL' }, 3), 400, 'validation.failed');
    await expectProblem(api.changeExternalSystem('CNS', { name: 'Contenedores', description: null, instances: [], objectTypes: [], origin: 'GROUP' }, 1), 400, 'validation.failed');
    await expect(api.changeExternalSystem('CNS', { name: 'Contenedores', description: null, instances: [], objectTypes: [], origin: 'INTERNAL' }, 1)).resolves.toEqual({ version: 2 });
  });

  it('acceptsReferences (O-3): sin referencias no exige tipos de objeto; omitido en C-11 se conserva; al admitirlas, G-770 vuelve', async () => {
    const api = gateway();
    await expect(api.createExternalSystem({ ...INPUT, code: 'SOLO_USO', instances: [], objectTypes: [], acceptsReferences: false })).resolves.toEqual({ code: 'SOLO_USO', version: 1 });
    await api.changeExternalSystem('SOLO_USO', { ...INPUT, instances: [], objectTypes: [] }, 1);
    expect((await api.listExternalSystems(ALL)).items.find((item) => item.code === 'SOLO_USO')).toMatchObject({ acceptsReferences: false, version: 2 });
    await expectProblem(api.changeExternalSystem('SOLO_USO', { ...INPUT, instances: [], objectTypes: [], acceptsReferences: true }, 2), 422, 'external_system.object_type_required');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'MAL', acceptsReferences: 'no' as never }), 400, 'validation.failed');
  });

  it('rechaza código repetido (aunque esté desactivado), inválido y listas con repetidos', async () => {
    const api = gateway();
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'erp' }), 409, 'external_system.code_duplicate');
    await api.deactivateExternalSystem('ERP', 1);
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'ERP' }), 409, 'external_system.code_duplicate');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: '1WMS' }), 422, 'external_system.code_invalid');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'ALMACEN', instances: [entry('-X')] }), 422, 'external_system.instance_code_invalid');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'ALMACEN', objectTypes: [entry('a b!')] }), 422, 'external_system.object_type_code_invalid');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'ALMACEN', instances: [entry('a'), entry('A')] }), 409, 'external_system.instance_duplicate');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'ALMACEN', objectTypes: [entry('a'), entry('a')] }), 409, 'external_system.object_type_duplicate');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'ALMACEN', name: ' ' }), 400, 'validation.failed');
  });
});

describe('C-11: edición', () => {
  it('agrega instancias y tipos, sube la versión y exige If-Match', async () => {
    const api = gateway();
    const erp = (await api.listExternalSystems(ALL)).items.find((item) => item.code === 'ERP');
    if (erp === undefined) throw new Error('el ERP está sembrado');
    const next: ExternalSystemInput = {
      name: erp.name,
      description: erp.description,
      instances: [...erp.instances, entry('QAS')],
      objectTypes: [...erp.objectTypes, entry('DELIVERY')],
    };
    await expectProblem(api.changeExternalSystem('ERP', next, 9), 412, 'precondition.failed');
    await expectProblem(api.changeExternalSystem('NADA', next, 1), 404, 'common.not_found');
    await expect(api.changeExternalSystem('ERP', next, 1)).resolves.toEqual({ version: 2 });
    const after = (await api.listExternalSystems(ALL)).items.find((item) => item.code === 'ERP');
    expect(after?.instances.map((item) => item.code)).toEqual(['PROD', 'PRD-100', 'QAS']);
    expect(after?.objectTypes.map((item) => item.code)).toEqual(['COMPANY', 'ESTABLISHMENT', 'SALES_SERVICE', 'BRANCH', 'CUSTOMER', 'PURCHASE_SERVICE', 'DELIVERY']);
    expect(after?.objectTypes.find((item) => item.code === 'DELIVERY')?.appliesTo, 'omitido es todos los objetos').toEqual(['ESTABLISHMENT', 'PARTY', 'PARTY_ROLE', 'SERVICE']);
  });

  it('nada se quita: omitir una entrada es entry_removed y desactivarla se admite, también con el sistema desactivado', async () => {
    const api = gateway();
    const base: ExternalSystemInput = { name: 'ERP', description: null, instances: ERP_INSTANCES(), objectTypes: ERP_TYPES() };
    await expectProblem(api.changeExternalSystem('ERP', { ...base, instances: [] }, 1), 422, 'external_system.entry_removed');
    await expectProblem(api.changeExternalSystem('ERP', { ...base, objectTypes: [entry('COMPANY')] }, 1), 422, 'external_system.entry_removed');
    await api.deactivateExternalSystem('ERP', 1);
    await expect(api.changeExternalSystem('ERP', { ...base, objectTypes: ERP_TYPES(objectType('COMPANY', ['PARTY'], false)) }, 2)).resolves.toEqual({ version: 3 });
  });
});

describe('0.13.0: tipo de objeto por referencia externa (G-763) y tipo obligatorio (G-770)', () => {
  it('appliesTo: omitido o vacío son todos, se normaliza y un valor desconocido es 422', async () => {
    const api = gateway();
    await api.createExternalSystem({
      ...INPUT,
      code: 'ALMACEN',
      objectTypes: [entry('ANY'), objectType('MIX', ['SERVICE', 'PARTY', 'PARTY']), objectType('NONE', [])],
    });
    const wms = (await api.listExternalSystems(ALL)).items.find((item) => item.code === 'ALMACEN');
    expect(wms?.objectTypes.map((item) => [item.code, item.appliesTo.join(',')])).toEqual([
      ['ANY', 'ESTABLISHMENT,PARTY,PARTY_ROLE,SERVICE'],
      ['MIX', 'PARTY,SERVICE'],
      ['NONE', 'ESTABLISHMENT,PARTY,PARTY_ROLE,SERVICE'],
    ]);
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'BAD', objectTypes: [objectType('T', ['COMPANY'] as never)] }), 422, 'external_system.applies_to_invalid');
  });

  it('vincular rechaza con 422 un tipo que no se aplica al objeto (organización, sede y servicio)', async () => {
    const api = gateway();
    const link = { systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'COMPANY', externalKey: '777', mdmObjectType: 'PARTY' as const, mdmObjectId: ORG_PARTY_ID };
    await expect(api.linkExternalReference(link)).resolves.toMatchObject({ version: 1 });
    await expectProblem(api.linkExternalReference({ ...link, externalObjectType: 'ESTABLISHMENT', externalKey: '778' }), 422, 'external_reference.object_type_not_applicable');
    await expectProblem(api.linkExternalReference({ ...link, externalObjectType: 'SALES_SERVICE', externalKey: '779' }), 422, 'external_reference.object_type_not_applicable');
    await expectProblem(
      api.linkServiceExternalReference(SERVICE_IDS.maintenance, { systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'COMPANY', externalKey: '780' }),
      422,
      'external_reference.object_type_not_applicable',
    );
  });

  it('un sistema activo exige un tipo de objeto activo: alta, edición y reactivación', async () => {
    const api = gateway();
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'ALMACEN', objectTypes: [] }), 422, 'external_system.object_type_required');
    await expectProblem(api.createExternalSystem({ ...INPUT, code: 'ALMACEN', objectTypes: [entry('A', false)] }), 422, 'external_system.object_type_required');
    await api.createExternalSystem({ ...INPUT, code: 'ALMACEN', objectTypes: [entry('A')] });
    await expectProblem(api.changeExternalSystem('ALMACEN', { ...INPUT, objectTypes: [entry('A', false)] }, 1), 422, 'external_system.object_type_required');
    await api.deactivateExternalSystem('ALMACEN', 1);
    await expect(api.changeExternalSystem('ALMACEN', { ...INPUT, objectTypes: [entry('A', false)] }, 2)).resolves.toEqual({ version: 3 });
    await expectProblem(api.activateExternalSystem('ALMACEN', 3), 422, 'external_system.object_type_required');
  });
});

describe('S-22: reconciled (API-MDM-004 0.5.0)', () => {
  it('lo devuelve en cada referencia del servicio, calculado contra el catálogo al leer', async () => {
    const api = gateway();
    await api.linkServiceExternalReference(SERVICE_IDS.maintenance, { systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'SALES_SERVICE', externalKey: '000000000000400888' });
    const { items } = await api.listServiceExternalReferences(SERVICE_IDS.maintenance);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => typeof item.reconciled === 'boolean')).toBe(true);
    expect(items.find((item) => item.externalKey === '000000000000400888')?.reconciled).toBe(true);
  });
});

describe('C-12 y C-13: desactivar y reactivar', () => {
  it('son reversibles, exigen If-Match y no se repiten', async () => {
    const api = gateway();
    await expectProblem(api.deactivateExternalSystem('ERP', 7), 412, 'precondition.failed');
    await expect(api.deactivateExternalSystem('ERP', 1)).resolves.toEqual({ version: 2 });
    await expectProblem(api.deactivateExternalSystem('ERP', 2), 409, 'external_system.already_inactive');
    await expect(api.activateExternalSystem('ERP', 2)).resolves.toEqual({ version: 3 });
    await expectProblem(api.activateExternalSystem('ERP', 3), 409, 'external_system.already_active');
  });
});

describe('autorización supuesta (party.catalog_admin)', () => {
  it('administra el analista y el responsable; el integrador y el consultor leen y reciben 403', async () => {
    await expect(gateway('ANALISTA_DATOS_MAESTROS').createExternalSystem({ ...INPUT, code: 'ALMACEN' })).resolves.toMatchObject({ code: 'ALMACEN' });
    await expectProblem(gateway('INTEGRADOR_ERP').createExternalSystem({ ...INPUT, code: 'ALMACEN' }), 403, 'auth.forbidden');
    await expectProblem(gateway('CONSULTOR').deactivateExternalSystem('ERP', 1), 403, 'auth.forbidden');
    await expect(gateway('CONSULTOR').listExternalSystems(ALL)).resolves.toHaveProperty('items');
  });
});

describe('X-02: la referencia externa contra el catálogo', () => {
  const link = { systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'COMPANY', externalKey: '9001', mdmObjectType: 'PARTY' as const, mdmObjectId: ORG_PARTY_ID };

  it('admite el trío del catálogo', async () => {
    await expect(gateway().linkExternalReference(link)).resolves.toMatchObject({ version: 1 });
  });

  it('rechaza con 422 y el código de la regla única', async () => {
    const api = gateway();
    await expectProblem(api.linkExternalReference({ ...link, systemCode: 'erp' }), 422, 'external_reference.system_unknown');
    await expectProblem(api.linkExternalReference({ ...link, systemInstance: null }), 422, 'external_reference.instance_required');
    await expectProblem(api.linkExternalReference({ ...link, systemInstance: '  ' }), 422, 'external_reference.instance_required');
    await expectProblem(api.linkExternalReference({ ...link, systemInstance: 'DEV' }), 422, 'external_reference.instance_unknown');
    await expectProblem(api.linkExternalReference({ ...link, externalObjectType: 'NADA' }), 422, 'external_reference.object_type_unknown');
    await expectProblem(api.linkExternalReference({ ...link, mdmObjectId: '00000000-0000-4000-8000-000000000000' }), 422, 'external_reference.target_not_found');
  });

  it('un sistema sin instancias las omite, y una informada es instance_unknown', async () => {
    const api = gateway();
    await api.createExternalSystem({ ...INPUT, code: 'ALMACEN', instances: [] });
    await expect(api.linkExternalReference({ ...link, systemCode: 'ALMACEN', systemInstance: null, externalObjectType: 'SITE' })).resolves.toMatchObject({ version: 1 });
    await expectProblem(api.linkExternalReference({ ...link, systemCode: 'ALMACEN', systemInstance: 'X', externalObjectType: 'SITE', externalKey: '2' }), 422, 'external_reference.instance_unknown');
    const read = (await api.listExternalReferences({ partyId: ORG_PARTY_ID, mdmObject: null, externalKey: null, syncStatus: null, page: 1, pageSize: 50 })).items;
    expect(read.find((item) => item.systemCode === 'ALMACEN')).toMatchObject({ systemInstance: null, reconciled: true });
  });

  it('X-01 con reconciled (G-763) deja las sin conciliar o las conciliadas, igual que el campo de la lectura', async () => {
    const store = new MdmMockStore();
    withLegacyReference(store);
    const api = gateway(null, store);
    const query = { partyId: ORG_PARTY_ID, mdmObject: null, externalKey: null, syncStatus: null, page: 1, pageSize: 100 } as const;
    const all = (await api.listExternalReferences(query)).items;
    const pending = (await api.listExternalReferences({ ...query, reconciled: false })).items;
    const matched = (await api.listExternalReferences({ ...query, reconciled: true })).items;
    expect(pending.length).toBeGreaterThan(0);
    expect(pending.length + matched.length).toBe(all.length);
    expect(pending.every((item) => !item.reconciled)).toBe(true);
    expect(matched.every((item) => item.reconciled)).toBe(true);
  });

  it('un sistema que no admite referencias (O-3) no es destino: 422 system_not_referenceable', async () => {
    await expectProblem(gateway().linkExternalReference({ ...link, systemCode: 'TMS', systemInstance: null }), 422, 'external_reference.system_not_referenceable');
    await expectProblem(gateway().linkExternalReference({ ...link, systemCode: 'MDM', systemInstance: null }), 422, 'external_reference.system_not_referenceable');
  });

  it('desactivar el sistema, la instancia o el tipo bloquea referencias nuevas', async () => {
    const api = gateway();
    const erp = (await api.listExternalSystems(ALL)).items.find((item) => item.code === 'ERP');
    if (erp === undefined) throw new Error('el ERP está sembrado');
    await api.changeExternalSystem('ERP', { name: erp.name, description: null, instances: ERP_INSTANCES(false), objectTypes: ERP_TYPES(objectType('COMPANY', ['PARTY'], false)) }, 1);
    await expectProblem(api.linkExternalReference(link), 422, 'external_reference.instance_inactive');
    await expectProblem(api.linkExternalReference({ ...link, systemInstance: 'PROD' }), 422, 'external_reference.instance_inactive');
    await api.changeExternalSystem('ERP', { name: erp.name, description: null, instances: ERP_INSTANCES(), objectTypes: ERP_TYPES(objectType('COMPANY', ['PARTY'], false)) }, 2);
    await expectProblem(api.linkExternalReference(link), 422, 'external_reference.object_type_inactive');
    await api.deactivateExternalSystem('ERP', 3);
    await expectProblem(api.linkExternalReference({ ...link, externalObjectType: 'SALES_SERVICE' }), 422, 'external_reference.system_inactive');
  });
});

describe('X-01 y X-03: reconciled', () => {
  it('es true si casa con el catálogo y false con las referencias anteriores; dar de alta el sistema las concilia', async () => {
    const store = new MdmMockStore();
    const legacyId = withLegacyReference(store);
    const api = gateway(null, store);
    const read = async () => (await api.listExternalReferences({ partyId: ORG_PARTY_ID, mdmObject: null, externalKey: null, syncStatus: null, page: 1, pageSize: 100 })).items;
    const before = await read();
    const organizacion = before.find((item) => item.partyId === ORG_PARTY_ID && item.externalObjectType === 'COMPANY');
    expect(organizacion).toMatchObject({ systemInstance: 'PROD', reconciled: true });
    expect(before.filter((item) => !item.reconciled).map((item) => item.id), 'la semilla no trae ninguna sin conciliar (D-962)').toEqual([legacyId]);
    await api.createExternalSystem({ code: 'TRANSPORTE', name: 'Transporte', description: null, instances: [entry('PRD')], objectTypes: [entry('CARRIER')] });
    expect((await read()).find((item) => item.id === legacyId)?.reconciled).toBe(true);
  });
});

describe('S-23: la misma regla para los servicios', () => {
  const link = { systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'SALES_SERVICE', externalKey: '000000000000400777' };

  it('la instancia ya es obligatoria si el sistema las declara', async () => {
    const api = gateway();
    await expectProblem(api.linkServiceExternalReference(SERVICE_IDS.maintenance, { ...link, systemInstance: null }), 422, 'external_reference.instance_required');
    await expectProblem(api.linkServiceExternalReference(SERVICE_IDS.maintenance, { ...link, systemCode: 'NOEXISTE' }), 422, 'external_reference.system_unknown');
    await expectProblem(api.linkServiceExternalReference(SERVICE_IDS.maintenance, { ...link, systemCode: 'TMS', systemInstance: null }), 422, 'external_reference.system_not_referenceable');
    await expectProblem(api.linkServiceExternalReference(SERVICE_IDS.maintenance, { ...link, externalObjectType: 'NADA' }), 422, 'external_reference.object_type_unknown');
    await expect(api.linkServiceExternalReference(SERVICE_IDS.maintenance, link)).resolves.toMatchObject({ version: 1 });
  });
});

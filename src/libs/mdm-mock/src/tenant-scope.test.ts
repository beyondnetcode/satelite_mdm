import { MdmProblemError, type CreateRoleTypeRequest, type MdmScope, type ServiceUsageAssignmentSearchQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { SERVICE_IDS } from './service-seed.ts';
import { MdmMockStore } from './store.ts';
import { MdmMockTenantStores } from './tenant-stores.ts';

/** Decisión del propietario (2026-12-18, deja sin efecto D-058): MDM filtra SOLO por el tenant de la sesión; no hay filtro por sede. */

const TODAY = '2026-10-27';

const ROLE_TYPE: CreateRoleTypeRequest = {
  code: 'SOLO_EN_A',
  name: 'Solo en el tenant A',
  description: null,
  unEdifact3035Code: null,
  allowedPartyTypes: ['ORGANIZATION'],
  requiresFiscalIdentifier: false,
};

const SEARCH: ServiceUsageAssignmentSearchQuery = { partyId: ORG_PARTY_ID, businessUnitCode: null, establishmentId: null, usageKind: null, status: 'all', asOf: null, limit: 200, cursor: null };

function gatewayFor(store: MdmMockStore, scope: MdmScope | null): MockMdmGateway {
  return new MockMdmGateway({ store, clock: fixedClock(TODAY), actor: 'prueba', scope });
}

function siteId(store: MdmMockStore, code: string): string {
  const site = store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === code);
  if (site === undefined) throw new Error(`ORG tiene la sede ${code} en la semilla`);
  return site.id;
}

function sitesOf(item: { readonly establishments: ReadonlyArray<{ readonly code: string }> | null }): string {
  return item.establishments === null ? '-' : item.establishments.map((site) => site.code).join('+');
}

describe('un almacén por tenant', () => {
  it('cada tenant tiene el suyo, el mismo en cada petición y sin distinguir mayúsculas', () => {
    const stores = new MdmMockTenantStores();
    const doukast = stores.for('DOUKAST');
    expect(stores.for(' doukast ')).toBe(doukast);
    expect(stores.for('ACME')).not.toBe(doukast);
    expect(doukast.tenantCode).toBe('DOUKAST');
    expect(stores.tenants()).toEqual(['DOUKAST', 'ACME']);
    expect(() => stores.for('  ')).toThrow();
  });

  it('todos arrancan con la misma semilla de demostración, pero cada uno con su copia', () => {
    const stores = new MdmMockTenantStores();
    const a = stores.for('A');
    const b = stores.for('B');
    expect(a.parties.size).toBe(b.parties.size);
    expect(a.parties.get(ORG_PARTY_ID)).toEqual(b.parties.get(ORG_PARTY_ID));
    expect(a.parties.get(ORG_PARTY_ID)).not.toBe(b.parties.get(ORG_PARTY_ID));
  });

  it('lo creado en el tenant A no aparece en el tenant B, ni lo modificado', async () => {
    const stores = new MdmMockTenantStores();
    const a = gatewayFor(stores.for('A'), { tenantCode: 'A'});
    const b = gatewayFor(stores.for('B'), { tenantCode: 'B'});

    await a.createRoleType(ROLE_TYPE);
    expect((await a.getRoleType('SOLO_EN_A')).name).toBe('Solo en el tenant A');
    await expect(b.getRoleType('SOLO_EN_A')).rejects.toBeInstanceOf(MdmProblemError);
    expect((await b.listRoleTypes({ partyType: null, includeInactive: true })).items.map((type) => type.code)).not.toContain('SOLO_EN_A');

    const party = await a.getParty(ORG_PARTY_ID);
    await a.renameParty(ORG_PARTY_ID, { legalName: 'Cambiada en A', tradeName: party.tradeName }, party.version);
    expect((await a.getParty(ORG_PARTY_ID)).legalName).toBe('Cambiada en A');
    expect((await b.getParty(ORG_PARTY_ID)).legalName).not.toBe('Cambiada en A');
  });

  it('un gateway con el alcance de otro tenant no abre el almacén: nunca se ve nada de otro tenant', () => {
    const stores = new MdmMockTenantStores();
    expect(() => gatewayFor(stores.for('A'), { tenantCode: 'B'})).toThrow(/tenant A/u);
    expect(() => gatewayFor(stores.for('A'), { tenantCode: 'a'})).not.toThrow();
    // Un almacén suelto de pruebas no tiene dueño: lo abre cualquier alcance.
    expect(() => gatewayFor(new MdmMockStore(), { tenantCode: 'B'})).not.toThrow();
  });
});

describe('sin filtro por sede: el alcance es solo el tenant', () => {
  it('S-28 devuelve todo lo del tenant, de todas sus sedes, igual que sin alcance', async () => {
    const store = new MdmMockStore();
    const page = await gatewayFor(store, { tenantCode: 'ORG' }).searchServiceUsageAssignments(SEARCH);
    const unscoped = await gatewayFor(store, null).searchServiceUsageAssignments(SEARCH);
    expect(page.items.map((item) => item.id)).toEqual(unscoped.items.map((item) => item.id));
    expect(new Set(page.items.map(sitesOf))).toEqual(new Set(['CALLAO', 'CALLAO+PIURA', 'PIURA', '-']));
  });

  it('S-25 (la ficha del uso) tampoco se acota por sede', async () => {
    const store = new MdmMockStore();
    const scoped = await gatewayFor(store, { tenantCode: 'ORG' }).listServiceUsageAssignments(SERVICE_IDS.cubicStorage, 'SALE', { status: null, asOf: null });
    expect(scoped.items.map(sitesOf)).toEqual(['CALLAO+PIURA', 'CALLAO']);
  });

  it('el alcance no admite sede: aunque el perfil traiga una, el simulador la ignora y ve todo el tenant', async () => {
    const store = new MdmMockStore();
    // Un anfitrión antiguo que aún mande la sede del perfil en el alcance: no acota nada.
    const legacy = { tenantCode: 'ORG', branch: { id: siteId(store, 'PIURA'), code: 'PIURA', name: 'Piura' } } as MdmScope;
    const withSite = await gatewayFor(store, legacy).searchServiceUsageAssignments(SEARCH);
    const tenantOnly = await gatewayFor(store, { tenantCode: 'ORG' }).searchServiceUsageAssignments(SEARCH);
    expect(withSite.items.map((item) => item.id)).toEqual(tenantOnly.items.map((item) => item.id));
    expect(new Set(withSite.items.map(sitesOf))).toContain('CALLAO');
  });

  it('el filtro de sede de la pantalla (establishmentId de S-28) sigue funcionando como filtro explícito', async () => {
    const store = new MdmMockStore();
    const callao = await gatewayFor(store, { tenantCode: 'ORG' }).searchServiceUsageAssignments({ ...SEARCH, establishmentId: siteId(store, 'CALLAO') });
    expect(new Set(callao.items.map(sitesOf))).toEqual(new Set(['CALLAO', 'CALLAO+PIURA', '-']));
  });
});

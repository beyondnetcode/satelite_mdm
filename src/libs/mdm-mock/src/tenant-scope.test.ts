import { MdmProblemError, type CreateRoleTypeRequest, type MdmScope, type ServiceUsageAssignmentSearchQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { SERVICE_IDS } from './service-seed.ts';
import { MdmMockStore } from './store.ts';
import { MdmMockTenantStores } from './tenant-stores.ts';

/** Regla del propietario: MDM filtra siempre por el tenant de la sesión y, si hay sede seleccionada, por ella. */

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
    const a = gatewayFor(stores.for('A'), { tenantCode: 'A', branch: null });
    const b = gatewayFor(stores.for('B'), { tenantCode: 'B', branch: null });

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
    expect(() => gatewayFor(stores.for('A'), { tenantCode: 'B', branch: null })).toThrow(/tenant A/u);
    expect(() => gatewayFor(stores.for('A'), { tenantCode: 'a', branch: null })).not.toThrow();
    // Un almacén suelto de pruebas no tiene dueño: lo abre cualquier alcance.
    expect(() => gatewayFor(new MdmMockStore(), { tenantCode: 'B', branch: null })).not.toThrow();
  });
});

describe('filtro por sede: las asociaciones de los usos (sedes de la empresa del grupo, que son las del tenant)', () => {
  it('sin sede seleccionada se ve todo lo del tenant', async () => {
    const store = new MdmMockStore();
    const page = await gatewayFor(store, { tenantCode: 'ORG', branch: null }).searchServiceUsageAssignments(SEARCH);
    const unscoped = await gatewayFor(store, null).searchServiceUsageAssignments(SEARCH);
    expect(page.items.map((item) => item.id)).toEqual(unscoped.items.map((item) => item.id));
    expect(new Set(page.items.map(sitesOf))).toEqual(new Set(['CALLAO', 'CALLAO+PIURA', 'PIURA', '-']));
  });

  it('con sede seleccionada, S-28 deja solo las que cuentan en ella (y las que no informan sede, como la API)', async () => {
    const store = new MdmMockStore();
    const piura = { id: siteId(store, 'PIURA'), code: 'PIURA', name: 'Piura' };
    const callao = { id: siteId(store, 'CALLAO'), code: 'CALLAO', name: 'Callao' };
    const inPiura = await gatewayFor(store, { tenantCode: 'ORG', branch: piura }).searchServiceUsageAssignments(SEARCH);
    expect(new Set(inPiura.items.map(sitesOf))).toEqual(new Set(['CALLAO+PIURA', 'PIURA', '-']));
    const inCallao = await gatewayFor(store, { tenantCode: 'ORG', branch: callao }).searchServiceUsageAssignments(SEARCH);
    expect(new Set(inCallao.items.map(sitesOf))).toEqual(new Set(['CALLAO', 'CALLAO+PIURA', '-']));
    // Acota además del filtro de la pantalla: pedir Callao estando en Piura deja solo las de ambas o sin sede.
    const both = await gatewayFor(store, { tenantCode: 'ORG', branch: piura }).searchServiceUsageAssignments({ ...SEARCH, establishmentId: callao.id });
    expect(new Set(both.items.map(sitesOf))).toEqual(new Set(['CALLAO+PIURA', '-']));
  });

  it('con sede seleccionada, S-25 (la ficha del uso) también se acota', async () => {
    const store = new MdmMockStore();
    const piura = { id: siteId(store, 'PIURA'), code: 'PIURA', name: 'Piura' };
    const all = await gatewayFor(store, null).listServiceUsageAssignments(SERVICE_IDS.cubicStorage, 'SALE', { status: null, asOf: null });
    const scoped = await gatewayFor(store, { tenantCode: 'ORG', branch: piura }).listServiceUsageAssignments(SERVICE_IDS.cubicStorage, 'SALE', { status: null, asOf: null });
    expect(all.items.map(sitesOf)).toEqual(['CALLAO+PIURA', 'CALLAO']);
    expect(scoped.items.map(sitesOf)).toEqual(['CALLAO+PIURA']);
  });

  it('una sede de la que la sesión solo conoce el nombre (sin id en MDM) no acota: no se inventa el id', async () => {
    const store = new MdmMockStore();
    const unscoped = await gatewayFor(store, null).searchServiceUsageAssignments(SEARCH);
    const byName = await gatewayFor(store, { tenantCode: 'ORG', branch: { id: null, code: 'Piura', name: 'Piura' } }).searchServiceUsageAssignments(SEARCH);
    expect(byName.items.map((item) => item.id)).toEqual(unscoped.items.map((item) => item.id));
  });
});

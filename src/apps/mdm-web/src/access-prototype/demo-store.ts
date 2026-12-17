import { MdmMockStore, createSeed, type TenantRecord } from '@mdm/mock';
import { DEMO_BRANCHES, DEMO_TENANT } from './access-data.ts';
import { DEMO_BRANCH_RECORDS } from './demo-records.ts';

/*
 * ALMACÉN SIMULADO DEL TENANT DEMO. Parte de la semilla de demostración de siempre (las mismas organizaciones que cualquier tenant
 * del mock) y añade el Tenant «Demo Logística» con sus tres sedes propias, para que la edición de sedes se pueda probar: los
 * Tenants de la semilla nacen vinculados a una organización y sus sedes no se editan desde MDM.
 */

const CREATED_AT = '2026-12-01T14:00:00.000+00:00';
const SEED_ACTOR = 'carga-inicial';
const UBIGEO_SCHEME = 'UBIGEO-INEI';

/** Dirección de cada sede (ficticia; el ubigeo es el del distrito del INEI). */
const ADDRESSES: Readonly<Record<string, { readonly line1: string; readonly ubigeo: string; readonly department: string; readonly province: string; readonly district: string }>> = {
  'sede-callao': { line1: 'Av. Néstor Gambetta 1250', ubigeo: '070101', department: 'Callao', province: 'Callao', district: 'Callao' },
  'sede-lima': { line1: 'Jr. Lampa 545', ubigeo: '150101', department: 'Lima', province: 'Lima', district: 'Lima' },
  'sede-paita': { line1: 'Av. Grau 300', ubigeo: '200501', department: 'Piura', province: 'Paita', district: 'Paita' },
};

/** El lugar del catálogo geográfico del almacén con ese ubigeo, o `null` si no está. */
function geoPlaceIdOf(store: MdmMockStore, ubigeo: string): string | null {
  for (const place of store.geoPlaces.values()) {
    if (place.canonicalCode?.schemeCode === UBIGEO_SCHEME && place.canonicalCode.value === ubigeo) return place.id;
  }
  return null;
}

function branchesOf(store: MdmMockStore): TenantRecord['branches'] {
  return DEMO_BRANCH_RECORDS.flatMap((record) => {
    const name = DEMO_BRANCHES.find((branch) => branch.branchId === record.branchId)?.name;
    const address = ADDRESSES[record.branchId];
    if (name === undefined || address === undefined) return [];
    return [
      {
        id: record.recordId,
        code: record.code,
        kindCode: 'BRANCH',
        name,
        taxEstablishmentCode: null,
        isPrincipal: false,
        isActive: true,
        isClosed: false,
        closedAt: null,
        closedBy: null,
        address: { ...address, line2: null, geoPlaceId: geoPlaceIdOf(store, address.ubigeo), postalCode: null, countryCode: 'PE', reference: null },
      },
    ];
  });
}

/** El Tenant DEMO: manual (sin organización vinculada), activo y con sus sedes propias. */
function demoTenant(store: MdmMockStore): TenantRecord {
  return {
    id: DEMO_TENANT.tenantId,
    code: DEMO_TENANT.code,
    name: DEMO_TENANT.displayName,
    identifier: null,
    partyId: null,
    parentTenantId: null,
    status: 'Active',
    branchProposalAt: null,
    branchProposalBy: null,
    version: 1,
    branches: branchesOf(store),
    createdAt: CREATED_AT,
    createdBy: SEED_ACTOR,
    updatedAt: null,
    updatedBy: null,
  };
}

const holder: { store: MdmMockStore | null } = { store: null };

/** El almacén del prototipo, uno por pestaña: lo que una persona cambia lo ven las demás al cambiar de persona. */
export function demoStore(): MdmMockStore {
  if (holder.store === null) {
    const store = new MdmMockStore(createSeed(), { tenantCode: DEMO_TENANT.code });
    store.tenants.set(DEMO_TENANT.tenantId, demoTenant(store));
    holder.store = store;
  }
  return holder.store;
}

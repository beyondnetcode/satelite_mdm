import type { PointLicense, SiteLocationType } from '@mdm/contracts';
import type { MdmMockStore, SiteLocationRecord } from './store.ts';

/** Tipos de ubicación (LO-11): los mismos que inserta la migración `Ubicaciones` de `mdm-api`. */
export const SITE_LOCATION_TYPES: readonly SiteLocationType[] = [
  { code: 'WAREHOUSE', name: 'Almacén', isActive: true },
  { code: 'FUEL_STATION', name: 'Estación de combustible', isActive: true },
  { code: 'OFFICE', name: 'Oficina', isActive: true },
  { code: 'SITE', name: 'Otro sitio', isActive: true },
  { code: 'CONTAINER_YARD', name: 'Patio de contenedores', isActive: true },
  { code: 'PLANT', name: 'Planta', isActive: true },
];

/** La fuente de los puntos que propone el simulador: dice que son inventados. */
export const SIMULATED_POINTS: PointLicense = {
  sourceCode: 'SIMULADOR',
  authority: 'Simulador de MDM',
  name: 'Datos de ejemplo',
  url: null,
  attributionText: 'Puntos inventados por el simulador, sin valor real.',
};

const AUDIT = { createdAt: '2026-09-15T14:00:00.000+00:00', createdBy: 'carga-inicial', updatedAt: null, updatedBy: null } as const;
const CAPTURED_AT = '2026-09-15T14:00:00.000+00:00';

type Spec = Pick<SiteLocationRecord, 'code' | 'name' | 'locationTypeCode'> &
  Partial<Pick<SiteLocationRecord, 'status' | 'point' | 'identifiers'>> & {
    /** Sedes de la semilla que la usan: su dirección es la de la primera. */
    readonly usedBy: ReadonlyArray<{ readonly party: string; readonly establishment: string }>;
  };

/** Ficticias, como el resto de la semilla. Las coordenadas son aproximadas a la ciudad. */
const SPECS: readonly Spec[] = [
  {
    code: 'ALM-LURIN',
    name: 'Almacén Lurín',
    locationTypeCode: 'WAREHOUSE',
    point: { latitude: -12.2744, longitude: -76.8671, elevationMeters: null, precision: 'Address', source: 'Manual', sourceCode: null, license: null, capturedAt: CAPTURED_AT },
    identifiers: [{ identifierId: 'f4000000-0000-4000-8000-000000000001', scheme: 'GLN', value: '7750000000014', externalSystemId: null, validFrom: '2026-01-01', validTo: null }],
    usedBy: [{ party: 'ALMACENES-PACIFICO-SUR', establishment: 'LURIN' }],
  },
  {
    code: 'PATIO-ATE',
    name: 'Patio de flota Ate',
    locationTypeCode: 'CONTAINER_YARD',
    usedBy: [{ party: 'TRANSPORTES-PACIFICO-SUR', establishment: 'ATE' }],
  },
];

/** Registra las ubicaciones cuyas sedes estén en el almacén y las enlaza; ids deterministas. */
export function seedSiteLocations(store: MdmMockStore): void {
  for (const [index, { usedBy, ...spec }] of SPECS.entries()) {
    const sites = usedBy.flatMap(({ party, establishment }) => [...store.parties.values()].find((item) => item.code === party)?.establishments.find((item) => item.code === establishment) ?? []);
    const [first] = sites;
    if (first === undefined) continue;
    const id = `f3000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
    store.siteLocations.set(id, {
      status: 'Active',
      point: null,
      ...spec,
      ...AUDIT,
      id,
      countryCode: first.address.countryCode,
      geoPlaceId: first.address.geoPlaceId,
      address: { ...first.address },
      parentLocationId: null,
      validFrom: '2026-01-01',
      validTo: null,
      version: 1,
      identifiers: (spec.identifiers ?? []).map((item) => ({ ...item })),
    });
    for (const site of sites) Object.assign(site, { locationId: id, address: { ...first.address } });
  }
}

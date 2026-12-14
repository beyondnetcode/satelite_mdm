import type { FillingSiteRecord, FillingZoneRecord, MdmMockStore } from './store.ts';

/*
 * LUGARES Y ZONAS DE LLENADO DE EJEMPLO (F-01, PROP-MDM-005): FICTICIOS, en plantas de clientes de la semilla. Nombres,
 * accesos y coordenadas inventados (aproximados a la ciudad de la planta). Las fechas siguen la regla de la semilla para
 * que el estado no cambie entre el reloj fijo de las pruebas (2026-10-24) y el de hoy: pasado ≤ 2026-09-30, futuro ≥
 * 2026-12-01.
 */

const AUDIT = { createdAt: '2026-09-15T14:00:00.000+00:00', createdBy: 'carga-inicial', updatedAt: null, updatedBy: null } as const;

type ZoneSpec = Pick<FillingZoneRecord, 'code' | 'name'> & Partial<Pick<FillingZoneRecord, 'status' | 'maxSimultaneousContainers' | 'observations'>>;

type SiteSpec = Pick<FillingSiteRecord, 'code' | 'name' | 'kindCode' | 'validFrom'> &
  Partial<Omit<FillingSiteRecord, 'id' | 'partyId' | 'establishmentId' | 'code' | 'name' | 'kindCode' | 'validFrom' | 'zones' | keyof typeof AUDIT>> & {
    readonly zones?: readonly ZoneSpec[];
  };

/** Por código de organización y de establecimiento de la semilla. */
const SPECS: ReadonlyArray<{ readonly party: string; readonly establishment: string; readonly sites: readonly SiteSpec[] }> = [
  {
    party: 'AGROEXPORT-NORTE',
    establishment: 'PLANTA-PIURA',
    sites: [
      {
        code: 'PACKING-1',
        name: 'Packing 1',
        kindCode: 'PACKING_PLANT',
        validFrom: '2026-01-01',
        latitude: -5.1783,
        longitude: -80.6549,
        geofenceRadiusMeters: 300,
        accessReference: 'Puerta 2, por la carretera Piura-Sullana',
        maxSimultaneousContainers: 4,
        acceptsReefer: true,
        scheduleNotes: 'L-S 06:00-18:00',
        zones: [
          { code: 'A', name: 'Andén A', maxSimultaneousContainers: 2 },
          { code: 'B', name: 'Andén B', maxSimultaneousContainers: 2 },
          { code: 'C', name: 'Andén C', status: 'Inactive', observations: 'En mantenimiento' },
        ],
      },
      {
        // Conserva 5.2, desactivado en el catálogo IMO tras registrarse aquí: la ficha lo muestra como inactivo.
        code: 'PATIO-NORTE',
        name: 'Patio de llenado norte',
        kindCode: 'OTHER',
        validFrom: '2025-03-01',
        status: 'Inactive',
        acceptsDangerousGoods: true,
        acceptedDangerousGoodsCodes: ['5.1', '5.2'],
        observations: 'Solo en campaña de mango: fertilizantes y conservantes',
      },
    ],
  },
  {
    party: 'PISCOS-DEL-SUR',
    establishment: 'ICA',
    sites: [
      {
        code: 'BODEGA-DESPACHO',
        name: 'Bodega de despacho',
        kindCode: 'WAREHOUSE',
        // Pisco (líquido inflamable) y productos de limpieza corrosivos: IMO precisados y activos (§5.10).
        acceptsDangerousGoods: true,
        acceptedDangerousGoodsCodes: ['3', '8'],
        validFrom: '2026-02-01',
        latitude: -14.0678,
        longitude: -75.7286,
        geofenceRadiusMeters: 150,
        scheduleNotes: 'L-V 08:00-17:00',
        zones: [{ code: 'PATIO', name: 'Patio principal', maxSimultaneousContainers: 1 }],
      },
    ],
  },
  {
    party: 'CONCENTRADOS-DEL-CENTRO',
    establishment: 'PLANTA-PASCO',
    sites: [
      {
        code: 'CANCHA-EMBARQUE',
        name: 'Cancha de embarque',
        kindCode: 'OTHER',
        validFrom: '2026-12-01',
        // Admite carga peligrosa sin precisar el IMO: la lista vacía es «cualquier IMO».
        acceptsDangerousGoods: true,
        maxSimultaneousContainers: 6,
        accessReference: 'Garita 1, carretera central',
        zones: [
          { code: 'L1', name: 'Línea 1', maxSimultaneousContainers: 3 },
          { code: 'L2', name: 'Línea 2', maxSimultaneousContainers: 3 },
        ],
      },
      {
        code: 'CANCHA-ANTIGUA',
        name: 'Cancha antigua',
        kindCode: 'OTHER',
        validFrom: '2024-03-01',
        validTo: '2025-12-31',
        status: 'Closed',
        closedAt: '2026-01-05T15:00:00.000+00:00',
        closedBy: 'carga-inicial',
        zones: [{ code: 'A', name: 'Andén A', status: 'Inactive' }],
      },
    ],
  },
  {
    // Establecimiento cerrado: su lugar se cerró con él (`INV-PTY-22`) y la pestaña es de solo lectura.
    party: 'CORPORACION-PACIFICO-SUR',
    establishment: 'PLANTA-CALLAO',
    sites: [
      {
        code: 'CONSOLIDACION',
        name: 'Zona de consolidación',
        kindCode: 'WAREHOUSE',
        validFrom: '2024-03-01',
        status: 'Closed',
        acceptsReefer: true,
        closedAt: '2025-09-30T20:00:00.000+00:00',
        closedBy: 'carga-inicial',
        zones: [{ code: 'A', name: 'Andén A', status: 'Inactive' }],
      },
    ],
  },
];

const DEFAULTS = {
  status: 'Active',
  validTo: null,
  latitude: null,
  longitude: null,
  geofenceRadiusMeters: null,
  accessReference: null,
  maxSimultaneousContainers: null,
  acceptsReefer: false,
  acceptsDangerousGoods: false,
  acceptedDangerousGoodsCodes: [],
  scheduleNotes: null,
  observations: null,
  closedAt: null,
  closedBy: null,
} as const;

/** Lugares de ejemplo de los establecimientos de la semilla que estén en el almacén; ids deterministas. */
export function seedFillingSites(store: MdmMockStore): void {
  let siteSequence = 0;
  let zoneSequence = 0;
  for (const spec of SPECS) {
    const party = [...store.parties.values()].find((item) => item.code === spec.party);
    const establishment = party?.establishments.find((item) => item.code === spec.establishment);
    if (party === undefined || establishment === undefined) continue;
    for (const { zones = [], ...site } of spec.sites) {
      siteSequence += 1;
      const id = `f1000000-0000-4000-8000-${String(siteSequence).padStart(12, '0')}`;
      store.fillingSites.set(id, {
        id,
        partyId: party.id,
        establishmentId: establishment.id,
        ...DEFAULTS,
        ...site,
        ...AUDIT,
        zones: zones.map((zone) => {
          zoneSequence += 1;
          return {
            id: `f2000000-0000-4000-8000-${String(zoneSequence).padStart(12, '0')}`,
            status: 'Active',
            maxSimultaneousContainers: null,
            observations: null,
            ...zone,
            ...AUDIT,
          };
        }),
      });
    }
  }
}

import { PORT_INSTITUTION_ROLE, composePortInstitutionCode, defaultPortInstitutionDescription, proposePortInstitutionSuffix, type RoleStatus } from '@mdm/contracts';
import { mockUuid, type AuditRecord, type MdmMockStore, type PartyRecord } from './store.ts';

/*
 * DATOS DE EJEMPLO de las asociaciones Puerto ↔ Institución Portuaria (PROP-MDM-008 §7: el mock y SQL Server cuentan la misma
 * historia; `exportar-demo-simulador.mjs` lleva estas filas a `demo-simulador.json` y `seed-demo` las repite).
 *
 * Procedencia de los RUC (SD-05):
 *  - DP World Callao S.R.L. (20513462388): registro LEI 549300VDY9GI28C7TA11, fuente secundaria.
 *  - APM Terminals Callao S.A. (20543083888): registros aduaneros de ImportGenius, fuente secundaria.
 *  - Terminales Portuarios Euroandinos Paita S.A. (20522473571): D.S. 056-2010-MTC, diario oficial El Peruano.
 *  Los tres pasan el dígito verificador; los de DP World y APM siguen sin contrastar en SUNAT (G-1199).
 *  - Operadora Portuaria Andina S.A. y Terminal Portuario Pisco S.A.C. son FICTICIAS: RUC inventado del tramo 2099…, con dígito
 *    verificador válido y muy por encima de los correlativos que emite SUNAT (la convención de `seed.ts`), para no atribuir
 *    datos inventados a empresas reales.
 *
 *  - Las del exterior (TGPACIFICO, TPSANANTONIO, TPNORTE, TMGUAYAS) son FICTICIAS: RUC del tramo 2099…, RUT chileno del tramo
 *    999… con dígito verificador módulo 11 válido y RUC ecuatoriano 09999…001, todos inventados.
 *
 * Combinaciones de país, puerto e institución que cubren (además de las del Perú):
 *  - Una institución en varios países: TGPACIFICO, multinacional con su sucursal peruana (RUC) y sus identificadores de Chile y
 *    Ecuador, en un puerto de cada país del simulador con salida al mar (Bolivia no tiene).
 *  - Un puerto del exterior con dos instituciones: San Antonio (TPSANANTONIO y TGPACIFICO).
 *  - Una institución con varios puertos de un mismo país extranjero: TPNORTE (Arica e Iquique, esta desactivada) y TMGUAYAS.
 *  - Una institución con un esquema de identificador desactivado (EC-RUC): TMGUAYAS.
 *
 * Los números IMO GISIS (`PECLL-0046`, `PECLL-0055`) son de DEMOSTRACIÓN y están SIN VERIFICAR: salen de una respuesta web
 * que no se pudo contrastar (el registro de la OMI exige una cuenta). Su verificación queda en G-1199.
 */

/** Primera secuencia de las organizaciones de este módulo: lejos de las de `seed.ts` (2 a 24 y desde 101). */
const FIRST_SEQUENCE = 401;
const CREATED_AT = '2024-03-01T14:00:00.000+00:00';
const SEED_ACTOR = 'carga-inicial';
const MDM_ANALYST = 'analista.mdm';

/** Un identificador de la institución: el primero es el primario. */
interface InstitutionIdentifier {
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
}

interface InstitutionSeed {
  readonly code: string;
  readonly legalName: string;
  readonly tradeName: string | null;
  /** El primero es el primario; el alta exige uno (`party.identifier.primary_required`). */
  readonly identifiers: readonly InstitutionIdentifier[];
  /** El rol `PORT_INSTITUTION`: vigente o, con `to` y `Terminated`, terminado. */
  readonly role: { readonly from: string; readonly to?: string; readonly status?: RoleStatus };
}

const ruc = (value: string): InstitutionIdentifier => ({ countryCode: 'PE', schemeCode: 'PE-RUC', value });

/** Las cinco organizaciones de §7, en el orden de la tabla, y las del exterior. */
const INSTITUTIONS: readonly InstitutionSeed[] = [
  { code: 'DPWORLD', legalName: 'DP World Callao S.R.L.', tradeName: null, identifiers: [ruc('20513462388')], role: { from: '2024-03-01' } },
  { code: 'APM', legalName: 'APM Terminals Callao S.A.', tradeName: null, identifiers: [ruc('20543083888')], role: { from: '2024-03-01' } },
  { code: 'TPE', legalName: 'Terminales Portuarios Euroandinos Paita S.A.', tradeName: null, identifiers: [ruc('20522473571')], role: { from: '2024-03-01' } },
  // Ficticia: la institución con varios puertos (Ilo vigente y Salaverry desactivada).
  { code: 'OPANDINA', legalName: 'Operadora Portuaria Andina S.A.', tradeName: 'Opandina', identifiers: [ruc('20999000038')], role: { from: '2024-03-01' } },
  // Ficticia: el rol terminó y no tiene asociaciones; no aparece en el combobox de instituciones.
  { code: 'TPPISCO', legalName: 'Terminal Portuario Pisco S.A.C.', tradeName: null, identifiers: [ruc('20999000046')], role: { from: '2024-03-01', to: '2025-12-31', status: 'Terminated' } },
  // Ficticia: multinacional con terminales en varios países; RUC de su sucursal peruana y sus identificadores de Chile y Ecuador.
  {
    code: 'TGPACIFICO',
    legalName: 'Terminales Globales del Pacífico S.A.',
    tradeName: 'TG Pacífico',
    identifiers: [ruc('20999000071'), { countryCode: 'CL', schemeCode: 'CL-RUT', value: '999000312' }, { countryCode: 'EC', schemeCode: 'EC-RUC', value: '0999900002001' }],
    role: { from: '2024-03-01' },
  },
  // Ficticias del exterior: Chile (dos) y Ecuador (con EC-RUC, esquema desactivado).
  { code: 'TPSANANTONIO', legalName: 'Terminal Pacífico San Antonio S.A.', tradeName: null, identifiers: [{ countryCode: 'CL', schemeCode: 'CL-RUT', value: '999000150' }], role: { from: '2024-03-01' } },
  { code: 'TPNORTE', legalName: 'Terminales Portuarios del Norte Grande S.A.', tradeName: 'TP Norte', identifiers: [{ countryCode: 'CL', schemeCode: 'CL-RUT', value: '999000231' }], role: { from: '2024-03-01' } },
  { code: 'TMGUAYAS', legalName: 'Terminal Marítimo del Guayas S.A.', tradeName: null, identifiers: [{ countryCode: 'EC', schemeCode: 'EC-RUC', value: '0999900001001' }], role: { from: '2024-03-01' } },
];

function institutionRecord(seed: InstitutionSeed, index: number): PartyRecord {
  const sequence = FIRST_SEQUENCE + index;
  const terminated = seed.role.status === 'Terminated';
  return {
    id: mockUuid('b0000000', sequence),
    type: 'ORGANIZATION',
    code: seed.code,
    legalName: seed.legalName,
    tradeName: seed.tradeName,
    status: 'Active',
    version: terminated ? 2 : 1,
    identifiers: seed.identifiers.map((identifier, position) => ({
      identifierId: mockUuid('c0000000', sequence * 10 + position),
      countryCode: identifier.countryCode,
      schemeCode: identifier.schemeCode,
      value: identifier.value,
      isPrimary: position === 0,
      validFrom: '2024-03-01',
      validTo: null,
    })),
    roles: [{ roleId: mockUuid('d0000000', sequence * 10), roleTypeCode: PORT_INSTITUTION_ROLE, status: seed.role.status ?? 'Active', validFrom: seed.role.from, validTo: seed.role.to ?? null }],
    establishments: [],
    createdAt: CREATED_AT,
    createdBy: SEED_ACTOR,
    updatedAt: terminated ? '2025-12-31T21:00:00.000+00:00' : null,
    updatedBy: terminated ? MDM_ANALYST : null,
  };
}

/** Las organizaciones de §7 con su rol, datos nuevos en cada llamada. Las añade `createSeed` tras las de `seed.ts`. */
export function createPortInstitutionParties(): PartyRecord[] {
  return INSTITUTIONS.map(institutionRecord);
}

/** Asociación guardada (§3.2): lo que tendría la tabla `PortInstitutions`. Mutable a propósito; nunca sale del mock. */
export interface PortInstitutionRecord extends AuditRecord {
  readonly code: string;
  description: string;
  readonly portPlaceId: string;
  /** Foto del UN/LOCODE vigente al asociar: sirve para buscar y para armar el código, no es la referencia. */
  readonly portUnLocodeAtAssociation: string;
  readonly institutionPartyId: string;
  /** Copia de `Party.Code`, inmutable (INV-PTY-07). */
  readonly institutionCode: string;
  gisisNumber: string | null;
  isActive: boolean;
  version: number;
}

interface AssociationSeed {
  readonly unLocode: string;
  readonly institution: string;
  readonly gisisNumber: string | null;
  readonly createdAt: string;
  /** Instante de la desactivación: la asociación queda inactiva con su versión 2. */
  readonly deactivatedAt?: string;
}

/**
 * Las cinco asociaciones de §7 y las del exterior. `PESVY-OPANDINA` se creó antes de que Salaverry se desactivara (2026-07-01, `geo-seed.ts`) y se
 * desactivó ese día: la historia es coherente con la base, donde se siembra antes de la desactivación del puerto.
 */
const ASSOCIATIONS: readonly AssociationSeed[] = [
  { unLocode: 'PECLL', institution: 'DPWORLD', gisisNumber: 'PECLL-0046', createdAt: '2024-03-04T15:00:00.000+00:00' },
  { unLocode: 'PECLL', institution: 'APM', gisisNumber: 'PECLL-0055', createdAt: '2024-03-04T15:05:00.000+00:00' },
  { unLocode: 'PEPAI', institution: 'TPE', gisisNumber: null, createdAt: '2024-03-04T15:10:00.000+00:00' },
  { unLocode: 'PEILQ', institution: 'OPANDINA', gisisNumber: null, createdAt: '2024-06-03T15:00:00.000+00:00' },
  { unLocode: 'PESVY', institution: 'OPANDINA', gisisNumber: null, createdAt: '2024-06-03T15:05:00.000+00:00', deactivatedAt: '2026-07-01T16:00:00.000+00:00' },
  // La multinacional: una terminal en cada país del simulador con salida al mar (también en el Perú, en Ilo, junto a Opandina).
  { unLocode: 'PEILQ', institution: 'TGPACIFICO', gisisNumber: null, createdAt: '2024-09-02T15:00:00.000+00:00' },
  { unLocode: 'ARBUE', institution: 'TGPACIFICO', gisisNumber: null, createdAt: '2024-09-02T15:05:00.000+00:00' },
  { unLocode: 'BRSSZ', institution: 'TGPACIFICO', gisisNumber: null, createdAt: '2024-09-02T15:10:00.000+00:00' },
  { unLocode: 'CLSAI', institution: 'TGPACIFICO', gisisNumber: null, createdAt: '2024-09-02T15:15:00.000+00:00' },
  { unLocode: 'CNYTN', institution: 'TGPACIFICO', gisisNumber: null, createdAt: '2024-09-02T15:20:00.000+00:00' },
  { unLocode: 'COBUN', institution: 'TGPACIFICO', gisisNumber: null, createdAt: '2024-09-02T15:25:00.000+00:00' },
  { unLocode: 'ECPSJ', institution: 'TGPACIFICO', gisisNumber: null, createdAt: '2024-09-02T15:30:00.000+00:00' },
  { unLocode: 'USLGB', institution: 'TGPACIFICO', gisisNumber: null, createdAt: '2024-09-02T15:35:00.000+00:00' },
  // Chile: San Antonio con dos instituciones; TPNORTE con dos puertos, Iquique desactivada (la concesión terminó).
  { unLocode: 'CLSAI', institution: 'TPSANANTONIO', gisisNumber: null, createdAt: '2024-09-03T15:00:00.000+00:00' },
  { unLocode: 'CLVAP', institution: 'TPSANANTONIO', gisisNumber: null, createdAt: '2024-09-03T15:05:00.000+00:00' },
  { unLocode: 'CLARI', institution: 'TPNORTE', gisisNumber: null, createdAt: '2024-09-03T15:10:00.000+00:00' },
  { unLocode: 'CLIQQ', institution: 'TPNORTE', gisisNumber: null, createdAt: '2024-09-03T15:15:00.000+00:00', deactivatedAt: '2026-03-31T16:00:00.000+00:00' },
  // Ecuador: TMGUAYAS con dos puertos.
  { unLocode: 'ECGYE', institution: 'TMGUAYAS', gisisNumber: null, createdAt: '2024-09-04T15:00:00.000+00:00' },
  { unLocode: 'ECMEC', institution: 'TMGUAYAS', gisisNumber: null, createdAt: '2024-09-04T15:05:00.000+00:00' },
];

/** Nombre que la respuesta da a la institución (§4.1): el comercial si existe y, si no, la razón social. */
export function institutionName(party: Pick<PartyRecord, 'legalName' | 'tradeName'>): string {
  return party.tradeName ?? party.legalName;
}

/**
 * Carga las asociaciones de §7 en el almacén, enlazando por UN/LOCODE y `Party.Code`. Con un juego de datos propio que no
 * trae el puerto o la organización, esa asociación no se carga (la base tampoco podría crearla).
 */
export function seedPortInstitutions(store: MdmMockStore): void {
  const parties = [...store.parties.values()];
  const places = [...store.geoPlaces.values()];
  for (const seed of ASSOCIATIONS) {
    const party = parties.find((item) => item.code === seed.institution);
    const place = places.find((item) => item.type === 'TradeLocation' && item.tradeLocation?.unLocode === seed.unLocode);
    if (party === undefined || place === undefined) continue;
    const code = composePortInstitutionCode(seed.unLocode, proposePortInstitutionSuffix(party.code));
    const deactivated = seed.deactivatedAt !== undefined;
    store.portInstitutions.set(code, {
      code,
      description: defaultPortInstitutionDescription(place.officialName, institutionName(party)),
      portPlaceId: place.id,
      portUnLocodeAtAssociation: seed.unLocode,
      institutionPartyId: party.id,
      institutionCode: party.code,
      gisisNumber: seed.gisisNumber,
      isActive: !deactivated,
      version: deactivated ? 2 : 1,
      createdAt: seed.createdAt,
      createdBy: MDM_ANALYST,
      updatedAt: seed.deactivatedAt ?? null,
      updatedBy: deactivated ? MDM_ANALYST : null,
    });
  }
}

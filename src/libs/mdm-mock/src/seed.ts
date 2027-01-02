import type { PartyStatus, RoleStatus } from '@mdm/contracts';
import { derivedTexts, type AddressRecord } from './address-places.ts';
import { seedDate, type SeedDate } from './seed-dates.ts';
import { DEMO_LOCATIONS } from './seed-locations.ts';
import { mockUuid, type EstablishmentRecord, type ExternalReferenceRecord, type PartyRecord, type RelationshipRecord, type SeedData } from './store.ts';
import { createGeoSeed } from './geo-seed.ts';
import type { GeoPlaceRecord } from './geo-store.ts';
import { createPortInstitutionParties } from './port-institution-seed.ts';
import { createVesselProductParties } from './vessel-product-seed.ts';
import { RELATIONSHIP_KINDS } from './catalogs.ts';

/*
 * DATOS DE EJEMPLO del mock de MDM: ficticios salvo ORG S.A. (RUC 20100412447, el único con dígito verificador
 * comprobado en DOM-MDM-001 §3.3). El resto de RUC son inventados pero válidos por módulo 11. Los ids son
 * deterministas para que las pruebas y los enlaces compartidos no cambien entre cargas.
 */

/** Id de ORG S.A. en el mock: la cabeza del grupo (`INTERNAL_COMPANY`). */
export const ORG_PARTY_ID = mockUuid('b0000000', 1);
const ORG_CODE = 'ORG';
const ORG_TRANSPORTES_CODE = 'ORG-TRANSPORTES';
const UNILOG_CODE = 'UNILOG';

const CREATED_AT = '2024-03-01T14:00:00.000+00:00';
const SEED_ACTOR = 'carga-inicial';
/** Personas de MDM del UMS simulado (`@suite/mock`, `test-users.ts`): la analista y la responsable que aprueba. */
const MDM_ANALYST = 'rosa.medina';
const MDM_OWNER = 'carmen.rios';

interface SeedParty {
  readonly code: string;
  readonly legalName: string;
  readonly tradeName: string | null;
  readonly ruc: string;
  readonly roles: readonly string[];
  readonly status?: PartyStatus;
  readonly updatedAt?: string;
}

/**
 * Organizaciones de ejemplo (sin ORG, que se arma aparte). Más de 20, para que P-MDM-01 pagine. Algunas llevan los
 * papeles logísticos de la carga inicial de D-046 (importador, depositario, exportador…) para que se vean.
 */
const PARTIES: readonly SeedParty[] = [
  { code: 'ACME', legalName: 'ACME PERÚ S.A.C.', tradeName: 'Acme', ruc: '20601234565', roles: ['CUSTOMER'], updatedAt: '2026-10-23T16:20:00.000+00:00' },
  { code: 'TRANSLIM', legalName: 'TRANSPORTES LIMA S.A.', tradeName: 'Translima', ruc: '20512345671', roles: ['CARRIER'], status: 'Suspended', updatedAt: '2026-10-20T13:05:00.000+00:00' },
  { code: 'ANDINA-FOODS', legalName: 'ANDINA FOODS S.A.C.', tradeName: 'Andina Foods', ruc: '20456789120', roles: ['CUSTOMER'] },
  { code: 'AGROEXPORT-NORTE', legalName: 'AGROEXPORTADORA DEL NORTE S.A.', tradeName: 'Agronorte', ruc: '20334455662', roles: ['CUSTOMER', 'SUPPLIER', 'EXPORTER'] },
  { code: 'NAVIERA-PACIFICO', legalName: 'NAVIERA DEL PACÍFICO S.A.C.', tradeName: 'Navipac', ruc: '20778899001', roles: ['SHIPPING_LINE'] },
  { code: 'ADUANAS-CALLAO', legalName: 'AGENCIA DE ADUANAS CALLAO S.A.C.', tradeName: null, ruc: '20112233441', roles: ['CUSTOMS_BROKER'] },
  { code: 'CARGA-SUR', legalName: 'CARGA SUR E.I.R.L.', tradeName: 'Cargasur', ruc: '20998877661', roles: ['CARRIER'] },
  { code: 'TEXTILES-INCA', legalName: 'TEXTILES INCA S.A.', tradeName: 'Inca Textil', ruc: '20554433228', roles: ['CUSTOMER', 'IMPORTER'] },
  { code: 'MINERA-COSTA', legalName: 'MINERA COSTA VERDE S.A.A.', tradeName: null, ruc: '20667788995', roles: ['CUSTOMER'] },
  { code: 'PESQUERA-PIURA', legalName: 'PESQUERA PIURA S.A.C.', tradeName: 'Pespiura', ruc: '20445566773', roles: ['CUSTOMER'] },
  { code: 'FRIO-LOGISTICO', legalName: 'FRÍO LOGÍSTICO DEL PERÚ S.A.C.', tradeName: 'Friolog', ruc: '20123123124', roles: ['SUPPLIER', 'WAREHOUSE_KEEPER'] },
  { code: 'CONTENEDORES-ANDES', legalName: 'CONTENEDORES DE LOS ANDES S.A.', tradeName: null, ruc: '20456456457', roles: ['SUPPLIER', 'FREIGHT_FORWARDER'] },
  { code: 'TRANSPORTES-ANDINOS', legalName: 'TRANSPORTES ANDINOS S.A.C.', tradeName: 'Transandinos', ruc: '20789789780', roles: ['CARRIER'] },
  { code: 'CAFE-SELVA', legalName: 'CAFÉ DE LA SELVA S.A.C.', tradeName: 'Café Selva', ruc: '20321321322', roles: ['CUSTOMER', 'EXPORTER', 'CONSIGNOR'] },
  { code: 'ESPARRAGOS-ICA', legalName: 'ESPÁRRAGOS DE ICA S.A.', tradeName: null, ruc: '20654654655', roles: ['CUSTOMER', 'CONSIGNEE', 'NOTIFY_PARTY'] },
  { code: 'MANGO-SULLANA', legalName: 'MANGOS SULLANA S.A.C.', tradeName: 'Mango Sullana', ruc: '20987987988', roles: ['CUSTOMER', 'EXPORTER'] },
  { code: 'COMBUSTIBLES-LIMA', legalName: 'COMBUSTIBLES LIMA S.A.', tradeName: null, ruc: '20135791351', roles: ['SUPPLIER'] },
  { code: 'GRUAS-PUERTO', legalName: 'GRÚAS DEL PUERTO S.A.C.', tradeName: 'Grupuerto', ruc: '20246802468', roles: ['SUPPLIER'] },
  { code: 'CEMENTOS-NORTE', legalName: 'CEMENTOS DEL NORTE S.A.A.', tradeName: null, ruc: '20369258142', roles: ['CUSTOMER'] },
  { code: 'QUIMICOS-PERU', legalName: 'QUÍMICOS INDUSTRIALES DEL PERÚ S.A.', tradeName: 'Quimperu', ruc: '20147258365', roles: ['CUSTOMER'] },
  { code: 'AGENCIA-MARITIMA', legalName: 'AGENCIA MARÍTIMA DEL SUR S.A.C.', tradeName: null, ruc: '20583691473', roles: ['SHIPPING_AGENT'] },
  { code: 'COURIER-RAPIDO', legalName: 'COURIER RÁPIDO S.A.C.', tradeName: 'Rapidex', ruc: '20692581475', roles: ['CARRIER'] },
  { code: 'IMPORTADORA-ORIENTE', legalName: 'IMPORTADORA DEL ORIENTE S.A.C.', tradeName: null, ruc: '20471471471', roles: ['CUSTOMER'], status: 'Archived' },
  // Archivada, no fusionada: mdm-api lee `Merged` pero no lo produce todavía (G-537), así que la semilla no lo usa.
  { code: 'IMPORTADORA-ORIENTE-2', legalName: 'IMPORTADORA ORIENTE S.A.C.', tradeName: null, ruc: '20258258259', roles: ['CUSTOMER'], status: 'Archived' },
];

/** Dirección del Perú de las sedes de ORG: el distrito y los demás textos salen del lugar del UBIGEO. */
function address(line1: string, district: string, ubigeo: string): AddressRecord {
  return pe(line1, [ubigeo, '', '', district]);
}

function establishment(sequence: number, fields: Pick<EstablishmentRecord, 'code' | 'kindCode' | 'name' | 'taxEstablishmentCode' | 'isPrincipal' | 'address'>): EstablishmentRecord {
  return { id: mockUuid('e0000000', sequence), isActive: true, isClosed: false, closedAt: null, closedBy: null, ...fields };
}

function organizacion(): PartyRecord {
  return {
    id: ORG_PARTY_ID,
    type: 'ORGANIZATION',
    code: ORG_CODE,
    legalName: 'ORG S.A.',
    tradeName: 'Organización',
    status: 'Active',
    version: 7,
    identifiers: [
      { identifierId: mockUuid('c0000000', 1), countryCode: 'PE', schemeCode: 'PE-RUC', value: '20100412447', isPrimary: true, validFrom: '1978-01-01', validTo: null },
    ],
    roles: [
      { roleId: mockUuid('d0000000', 1), roleTypeCode: 'INTERNAL_COMPANY', status: 'Active', validFrom: '1978-01-01', validTo: null },
      // Agente marítimo de la naviera de ejemplo (AGENT_OF exige un rol de agente en el origen, G-790): dato de demostración.
      { roleId: mockUuid('d0000000', 2), roleTypeCode: 'SHIPPING_AGENT', status: 'Active', validFrom: '2024-03-01', validTo: null },
    ],
    establishments: [
      establishment(1, {
        code: 'CALLAO',
        kindCode: 'BRANCH',
        name: 'Sede Callao',
        taxEstablishmentCode: '0001',
        isPrincipal: true,
        address: address('Av. Néstor Gambetta 0000', 'Callao', '070101'),
      }),
      establishment(2, {
        code: 'PIURA',
        kindCode: 'BRANCH',
        name: 'Sede Piura',
        taxEstablishmentCode: '0002',
        isPrincipal: false,
        address: address('Av. Sánchez Cerro 0000', 'Piura', '200101'),
      }),
    ],
    createdAt: CREATED_AT,
    createdBy: SEED_ACTOR,
    updatedAt: '2026-10-24T16:10:00.000+00:00',
    updatedBy: MDM_OWNER,
  };
}

function toRecord(seed: SeedParty, index: number): PartyRecord {
  const sequence = index + 2;
  return {
    id: mockUuid('b0000000', sequence),
    type: 'ORGANIZATION',
    code: seed.code,
    legalName: seed.legalName,
    tradeName: seed.tradeName,
    status: seed.status ?? 'Active',
    version: 1 + (index % 4),
    identifiers: [
      { identifierId: mockUuid('c0000000', sequence), countryCode: 'PE', schemeCode: 'PE-RUC', value: seed.ruc, isPrimary: true, validFrom: '2024-03-01', validTo: null },
    ],
    roles: seed.roles.map((roleTypeCode, roleIndex) => ({
      roleId: mockUuid('d0000000', sequence * 10 + roleIndex),
      roleTypeCode,
      status: 'Active',
      validFrom: '2024-03-01',
      validTo: null,
    })),
    establishments: [],
    createdAt: CREATED_AT,
    createdBy: SEED_ACTOR,
    updatedAt: seed.updatedAt ?? null,
    updatedBy: seed.updatedAt === undefined ? null : MDM_OWNER,
  };
}

/** Enriquecimientos puntuales: un rol vencido sin terminar, un rol futuro y un establecimiento de planta. */
function enrich(parties: readonly PartyRecord[]): void {
  const agronorte = parties.find((party) => party.code === 'AGROEXPORT-NORTE');
  agronorte?.roles.push({ roleId: mockUuid('d0000000', 900), roleTypeCode: 'CARRIER', status: 'Active', validFrom: '2024-03-01', validTo: '2025-12-31' });
  agronorte?.establishments.push(
    establishment(3, {
      code: 'PLANTA-PIURA',
      kindCode: 'PLANT',
      name: 'Planta de empaque Piura',
      taxEstablishmentCode: '0003',
      isPrincipal: false,
      address: address('Carretera Piura-Sullana km 0', 'Castilla', '200104'),
    }),
  );
  // Agente de carga mientras representó a ORG (AGENT_OF exige un rol de agente vigente al empezar, G-790).
  parties
    .find((party) => party.code === 'CARGA-SUR')
    ?.roles.push({ roleId: mockUuid('d0000000', 902), roleTypeCode: 'FREIGHT_FORWARDER', status: 'Terminated', validFrom: '2024-03-01', validTo: '2025-06-30' });
  const acme = parties.find((party) => party.code === 'ACME');
  acme?.roles.push({ roleId: mockUuid('d0000000', 901), roleTypeCode: 'SUPPLIER', status: 'Active', validFrom: '2099-01-01', validTo: null });
}

/**
 * Lo nuevo de D-074, con ejemplos: un cliente de dos empresas del grupo por separado, un proveedor de una sola, clasificaciones y
 * para qué sirve cada sede. No añade organizaciones ni sedes, así que no mueve los turnos de los complementos.
 */
function addBusinessPartnerExamples(parties: readonly PartyRecord[]): void {
  const scope = (code: string, roleTypeCode: string, companies: readonly string[]): void => {
    const { roles } = partyNamed(parties, code);
    const index = roles.findIndex((role) => role.roleTypeCode === roleTypeCode);
    const role = roles[index];
    if (role === undefined) throw new Error(`Semilla de MDM: ${code} no tiene el rol ${roleTypeCode}`);
    const scoped = companies.map((company, position) => ({
      ...role,
      roleId: position === 0 ? role.roleId : mockUuid('d0000000', 950 + position),
      companyPartyId: partyNamed(parties, company).id,
    }));
    roles.splice(index, 1, ...scoped);
  };
  scope('TEXTILES-INCA', 'CUSTOMER', [ORG_CODE, UNILOG_CODE]);
  scope('GRUAS-PUERTO', 'SUPPLIER', [ORG_TRANSPORTES_CODE]);

  const classified: ReadonlyArray<readonly [code: string, schemeCode: string, value: string]> = [
    [ORG_CODE, 'LEGAL_FORM', 'PE-SA'],
    [ORG_CODE, 'INDUSTRY', 'H'],
    ['TEXTILES-INCA', 'LEGAL_FORM', 'PE-SA'],
    ['TEXTILES-INCA', 'INDUSTRY', 'C'],
    ['MINERA-COSTA', 'LEGAL_FORM', 'PE-SAA'],
    ['MINERA-COSTA', 'INDUSTRY', 'B'],
  ];
  classified.forEach(([code, schemeCode, value], index) => {
    const party = partyNamed(parties, code);
    party.classifications = [...(party.classifications ?? []), { classificationId: mockUuid('d1000000', index + 1), schemeCode, value, validFrom: '2024-03-01', validTo: null }];
  });

  const [callao, piura] = partyNamed(parties, ORG_CODE).establishments;
  if (callao !== undefined) callao.purposes = [{ purposeCode: 'FISCAL', isDefault: true }, { purposeCode: 'BILLING', isDefault: true }];
  if (piura !== undefined) piura.purposes = [{ purposeCode: 'DELIVERY', isDefault: true }, { purposeCode: 'PICKUP', isDefault: false }];
}

function relationships(parties: readonly PartyRecord[]): RelationshipRecord[] {
  const idOf = (code: string): string => parties.find((party) => party.code === code)?.id ?? ORG_PARTY_ID;
  return [
    {
      id: mockUuid('f0000000', 1),
      fromPartyId: idOf('AGENCIA-MARITIMA'),
      toPartyId: idOf('NAVIERA-PACIFICO'),
      kindCode: 'AGENT_OF',
      validFrom: '2024-03-01',
      validTo: null,
      status: 'Active',
      version: 1,
      createdAt: CREATED_AT,
      createdBy: SEED_ACTOR,
      updatedAt: null,
      updatedBy: null,
    },
    // ORG en los dos extremos: agente vigente de una naviera y representada de un transportista hasta 2025.
    {
      id: mockUuid('f0000000', 2),
      fromPartyId: ORG_PARTY_ID,
      toPartyId: idOf('NAVIERA-PACIFICO'),
      kindCode: 'AGENT_OF',
      validFrom: '2024-03-01',
      validTo: null,
      status: 'Active',
      version: 1,
      createdAt: CREATED_AT,
      createdBy: SEED_ACTOR,
      updatedAt: null,
      updatedBy: null,
    },
    {
      id: mockUuid('f0000000', 3),
      fromPartyId: idOf('CARGA-SUR'),
      toPartyId: ORG_PARTY_ID,
      kindCode: 'AGENT_OF',
      validFrom: '2024-03-01',
      validTo: '2025-06-30',
      status: 'Ended',
      version: 2,
      createdAt: CREATED_AT,
      createdBy: SEED_ACTOR,
      updatedAt: '2025-06-30T15:00:00.000+00:00',
      updatedBy: MDM_OWNER,
    },
  ];
}

function externalReferences(): ExternalReferenceRecord[] {
  return [
    {
      id: mockUuid('a1000000', 1),
      systemCode: 'ERP',
      systemInstance: 'PROD',
      externalObjectType: 'COMPANY',
      externalKey: '1000',
      mdmObjectType: 'PARTY',
      mdmObjectId: ORG_PARTY_ID,
      partyId: ORG_PARTY_ID,
      syncStatus: 'Linked',
      lastSyncedVersion: 7,
      version: 1,
      createdAt: CREATED_AT,
      createdBy: 'integrador-erp',
      updatedAt: null,
      updatedBy: null,
    },
    // La sede de Piura, pendiente de sincronizar con el ERP.
    {
      id: mockUuid('a1000000', 2),
      systemCode: 'ERP',
      systemInstance: 'PRD-100',
      externalObjectType: 'BRANCH',
      externalKey: '1000-02',
      mdmObjectType: 'ESTABLISHMENT',
      mdmObjectId: mockUuid('e0000000', 2),
      partyId: ORG_PARTY_ID,
      syncStatus: 'PendingSync',
      lastSyncedVersion: null,
      version: 1,
      createdAt: CREATED_AT,
      createdBy: 'integrador-erp',
      updatedAt: null,
      updatedBy: null,
    },
  ];
}

/*
 * ORGANIZACIONES DE EJEMPLO AMPLIADAS: un caso de cada cosa que la ficha sabe mostrar. Lo pasado lleva fecha fija (≤ 2026-09-30)
 * y lo programado se cuenta desde hoy (`seed-dates.ts`, G-799); quedan fijas las fechas del 2026-12-01, que ya pasaron.
 * Nombres y direcciones inventados; los ubigeos son los códigos del INEI; RUC, RUT y RUC de Ecuador, con su dígito
 * verificador. No tocan a ORG, ACME ni a las demás de arriba, de las que dependen las pruebas.
 */

interface IdentifierSpec {
  readonly scheme: string;
  readonly value: string;
  readonly primary?: boolean;
  readonly from: string;
  readonly to?: string;
}

interface RoleSpec {
  readonly type: string;
  readonly from: SeedDate;
  readonly to?: string;
  readonly status?: RoleStatus;
}

interface EstablishmentSpec {
  readonly code: string;
  readonly kind: 'HEAD_OFFICE' | 'BRANCH' | 'PLANT';
  readonly name: string;
  readonly tax: string | null;
  readonly principal?: boolean;
  readonly inactive?: boolean;
  /** Instante del cierre (terminal). */
  readonly closedAt?: string;
  readonly address: AddressRecord;
}

interface ExampleParty {
  readonly code: string;
  readonly legalName: string;
  readonly tradeName: string | null;
  readonly status?: PartyStatus;
  readonly version?: number;
  readonly createdAt?: string;
  readonly createdBy?: string;
  readonly updatedAt?: string;
  readonly updatedBy?: string;
  readonly identifiers: readonly IdentifierSpec[];
  readonly roles: readonly RoleSpec[];
  readonly establishments?: readonly EstablishmentSpec[];
}

/** Ubigeo del INEI con su departamento, provincia y distrito. */
type PeruPlace = readonly [ubigeo: string, department: string, province: string, district: string];

/** Lugares del UBIGEO del catálogo geográfico del mock: las sedes del Perú se siembran enlazadas a ellos (D-074). */
interface UbigeoCatalog {
  readonly byCode: ReadonlyMap<string, GeoPlaceRecord>;
  readonly byId: ReadonlyMap<string, GeoPlaceRecord>;
}
let ubigeoCatalog: UbigeoCatalog | null = null;
function catalog(): UbigeoCatalog {
  if (ubigeoCatalog !== null) return ubigeoCatalog;
  const places = createGeoSeed().places;
  ubigeoCatalog = {
    byId: new Map(places.map((place) => [place.id, place] as const)),
    byCode: new Map(places.flatMap((place) => (place.canonicalCode?.schemeCode === 'UBIGEO-INEI' ? [[place.canonicalCode.value, place] as const] : []))),
  };
  return ubigeoCatalog;
}

/**
 * Dirección del Perú con su ubigeo del INEI, enlazada al lugar (`geoPlaceId`, textos derivados del lugar). Con
 * `legacy` queda como una sede anterior a 0.5.0: solo texto, sin lugar (G-752).
 */
function pe(line1: string, [ubigeo, department, province, district]: PeruPlace, reference: string | null = null, legacy = false): AddressRecord {
  const text: AddressRecord = { line1, line2: null, geoPlaceId: null, ubigeo, department, province, district, postalCode: null, countryCode: 'PE', reference };
  const { byCode, byId } = catalog();
  const place = byCode.get(ubigeo);
  if (legacy || place === undefined) return text;
  return { ...text, geoPlaceId: place.id, ...derivedTexts(byId, place) };
}

/** Región, ciudad, comuna o parroquia y código postal de una dirección extranjera. */
type ForeignPlace = readonly [department: string, province: string, district: string, postalCode: string];

/** Dirección fuera del Perú: sin ubigeo (D-054), con código postal. */
function abroad(countryCode: string, line1: string, [department, province, district, postalCode]: ForeignPlace): AddressRecord {
  return { line1, line2: null, geoPlaceId: null, ubigeo: null, department, province, district, postalCode, countryCode, reference: null };
}

const RUC = 'PE-RUC';
const PARTIDA = 'PE-PARTIDA';

const EXAMPLE_PARTIES: readonly ExampleParty[] = [
  // Matriz con todo: dos identificadores, roles en cada estado, establecimientos de cada tipo y situación, uno fuera del Perú.
  {
    code: 'CORPORACION-PACIFICO-SUR',
    legalName: 'CORPORACIÓN LOGÍSTICA PACÍFICO SUR S.A.A.',
    tradeName: 'Pacífico Sur',
    version: 12,
    updatedAt: '2026-10-15T16:40:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [
      { scheme: RUC, value: '20503112346', primary: true, from: '2024-03-01' },
      { scheme: PARTIDA, value: '11873402', from: '2024-03-01' },
    ],
    roles: [
      { type: 'CUSTOMER', from: '2024-03-01' },
      { type: 'IMPORTER', from: '2024-03-01' },
      { type: 'EXPORTER', from: { startsInMonths: 1 } },
      { type: 'CONSIGNEE', from: '2024-03-01', to: '2025-12-31' },
      { type: 'SUPPLIER', from: '2024-03-01', to: '2025-03-31', status: 'Terminated' },
      { type: 'NOTIFY_PARTY', from: '2024-06-01', status: 'Suspended' },
    ],
    establishments: [
      { code: 'SAN-ISIDRO', kind: 'HEAD_OFFICE', name: 'Oficina principal San Isidro', tax: '0000', principal: true, address: pe('Av. Los Ejemplos 1250, piso 8', ['150131', 'Lima', 'Lima', 'San Isidro']) },
      { code: 'AREQUIPA', kind: 'BRANCH', name: 'Sede Arequipa', tax: '0001', address: pe('Calle Industrial 340', ['040104', 'Arequipa', 'Arequipa', 'Cerro Colorado']) },
      { code: 'TRUJILLO', kind: 'BRANCH', name: 'Sede Trujillo', tax: '0002', inactive: true, address: pe('Av. Principal 815', ['130101', 'La Libertad', 'Trujillo', 'Trujillo'], null, true) },
      {
        code: 'PLANTA-CALLAO',
        kind: 'PLANT',
        name: 'Planta de consolidación Callao',
        tax: '0003',
        closedAt: '2025-09-30T20:00:00.000+00:00',
        address: pe('Av. Portuaria 2200', ['070101', 'Callao', 'Callao', 'Callao'], 'Frente al terminal norte'),
      },
      { code: 'SANTIAGO', kind: 'BRANCH', name: 'Oficina Santiago de Chile', tax: null, address: abroad('CL', 'Av. Ejemplo 4500, oficina 1201', ['Región Metropolitana', 'Santiago', 'Las Condes', '7550000']) },
    ],
  },
  {
    code: 'ALMACENES-PACIFICO-SUR',
    legalName: 'ALMACENES PACÍFICO SUR S.A.C.',
    tradeName: null,
    version: 3,
    updatedAt: '2025-05-20T15:00:00.000+00:00',
    updatedBy: MDM_ANALYST,
    identifiers: [{ scheme: RUC, value: '20604872155', primary: true, from: '2024-05-01' }],
    roles: [
      { type: 'WAREHOUSE_KEEPER', from: '2024-05-01' },
      { type: 'SUPPLIER', from: '2024-05-01' },
    ],
    establishments: [
      { code: 'VENTANILLA', kind: 'HEAD_OFFICE', name: 'Almacén central Ventanilla', tax: '0000', principal: true, address: pe('Av. Ejemplo Industrial 1500', ['070106', 'Callao', 'Callao', 'Ventanilla']) },
      { code: 'LURIN', kind: 'BRANCH', name: 'Almacén Lurín', tax: '0001', address: pe('Antigua Panamericana Sur km 0', ['150119', 'Lima', 'Lima', 'Lurín']) },
    ],
  },
  {
    code: 'TRANSPORTES-PACIFICO-SUR',
    legalName: 'TRANSPORTES PACÍFICO SUR S.A.C.',
    tradeName: 'TransPacífico',
    identifiers: [{ scheme: RUC, value: '20482133674', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'CARRIER', from: '2024-03-01' },
      { type: 'CUSTOMER', from: { startsInMonths: 3 } },
    ],
    establishments: [{ code: 'ATE', kind: 'HEAD_OFFICE', name: 'Patio de flota Ate', tax: '0000', principal: true, address: pe('Carretera Central km 0', ['150103', 'Lima', 'Lima', 'Ate']) }],
  },
  // Rol de un tipo desactivado (PORT_TERMINAL): el rol se conserva (D-046); y el nuevo PORT_INSTITUTION desde diciembre (D-985).
  {
    code: 'TERMINAL-MOLLENDO',
    legalName: 'TERMINAL DE CARGA MOLLENDO S.A.',
    tradeName: null,
    version: 4,
    updatedAt: '2025-07-31T21:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20559014827', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'PORT_TERMINAL', from: '2024-06-15' },
      { type: 'SUPPLIER', from: '2024-03-01' },
      // D-985: opera un terminal portuario, así que también es institución portuaria. Pasa al rol nuevo en diciembre
      // (futuro); el de PORT_TERMINAL, tipo ya desactivado, se conserva.
      { type: 'PORT_INSTITUTION', from: '2026-12-01' },
    ],
    establishments: [{ code: 'MOLLENDO', kind: 'HEAD_OFFICE', name: 'Terminal Mollendo', tax: '0000', principal: true, address: pe('Malecón Ejemplo s/n', ['040701', 'Arequipa', 'Islay', 'Mollendo']) }],
  },
  // Primario reemplazado (reorganización), identificador vencido, uno futuro y uno extranjero.
  {
    code: 'REFRIGERADOS-COSTA-NORTE',
    legalName: 'REFRIGERADOS COSTA NORTE S.A.C.',
    tradeName: 'Refrinorte',
    version: 9,
    updatedAt: '2025-09-01T14:30:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [
      { scheme: RUC, value: '20610324577', primary: true, from: '2024-03-01', to: '2025-08-31' },
      { scheme: RUC, value: '20438761099', primary: true, from: '2025-09-01' },
      { scheme: PARTIDA, value: '11902345', from: '2024-03-01', to: '2025-08-31' },
      { scheme: 'CL-RUT', value: '765432189', from: '2025-01-15' },
      { scheme: PARTIDA, value: '11960017', from: '2026-12-01' },
    ],
    roles: [
      { type: 'CUSTOMER', from: '2024-03-01' },
      { type: 'CARRIER', from: '2025-02-01' },
      { type: 'WAREHOUSE_KEEPER', from: '2024-03-01', status: 'Suspended' },
    ],
    establishments: [
      { code: 'PAITA', kind: 'HEAD_OFFICE', name: 'Planta de frío Paita', tax: '0000', principal: true, address: pe('Zona Industrial Mz. A Lt. 1', ['200501', 'Piura', 'Paita', 'Paita']) },
      { code: 'CHICLAYO', kind: 'BRANCH', name: 'Sede Chiclayo', tax: '0001', address: pe('Av. Ejemplo 900', ['140101', 'Lambayeque', 'Chiclayo', 'Chiclayo']) },
      { code: 'ARICA', kind: 'BRANCH', name: 'Sucursal Arica', tax: null, address: abroad('CL', 'Calle Ejemplo 1450', ['Región de Arica y Parinacota', 'Arica', 'Arica', '1000000']) },
    ],
  },
  // Organizaciones extranjeras: RUT de Chile y RUC de Ecuador (esquema hoy desactivado en el catálogo).
  {
    code: 'AGRICOLA-ACONCAGUA',
    legalName: 'AGRÍCOLA VALLE DEL ACONCAGUA SpA',
    tradeName: null,
    createdAt: '2026-09-28T15:10:00.000+00:00',
    createdBy: MDM_ANALYST,
    identifiers: [{ scheme: 'CL-RUT', value: '778123452', primary: true, from: '2026-09-28' }],
    roles: [
      { type: 'CONSIGNEE', from: '2026-09-28' },
      { type: 'NOTIFY_PARTY', from: '2026-09-28' },
      { type: 'CUSTOMER', from: '2026-09-28' },
    ],
    establishments: [{ code: 'LOS-ANDES', kind: 'HEAD_OFFICE', name: 'Casa matriz Los Andes', tax: null, principal: true, address: abroad('CL', 'Camino Ejemplo 3200', ['Región de Valparaíso', 'Los Andes', 'Los Andes', '2100000']) }],
  },
  {
    code: 'EXPORTADORA-GUAYAS',
    legalName: 'EXPORTADORA DEL GUAYAS S.A.',
    tradeName: null,
    identifiers: [{ scheme: 'EC-RUC', value: '0992458712001', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'CONSIGNOR', from: '2024-03-01' },
      { type: 'EXPORTER', from: '2024-03-01' },
      { type: 'SUPPLIER', from: '2024-03-01', to: '2025-06-30' },
    ],
    establishments: [{ code: 'GUAYAQUIL', kind: 'HEAD_OFFICE', name: 'Oficina Guayaquil', tax: null, principal: true, address: abroad('EC', 'Av. Ejemplo 1100', ['Guayas', 'Guayaquil', 'Tarqui', '090150']) }],
  },
  // Agentes de aduana: vigente, suspendido y con la autorización renovada a futuro.
  {
    code: 'ADUANAS-LOS-ANDES',
    legalName: 'AGENCIA DE ADUANAS LOS ANDES S.A.C.',
    tradeName: 'Aduandes',
    identifiers: [{ scheme: RUC, value: '20522643182', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'CUSTOMS_BROKER', from: '2024-03-01' }],
    establishments: [
      { code: 'BELLAVISTA', kind: 'HEAD_OFFICE', name: 'Oficina Bellavista', tax: '0000', principal: true, address: pe('Av. Ejemplo 455', ['070102', 'Callao', 'Callao', 'Bellavista']) },
      { code: 'TACNA', kind: 'BRANCH', name: 'Oficina Tacna', tax: '0001', address: pe('Av. Ejemplo 120', ['230101', 'Tacna', 'Tacna', 'Tacna']) },
    ],
  },
  {
    code: 'ADUANAS-SUR-ANDINO',
    legalName: 'AGENCIA DE ADUANAS DEL SUR ANDINO E.I.R.L.',
    tradeName: null,
    version: 5,
    updatedAt: '2026-08-14T17:20:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20609157365', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'CUSTOMS_BROKER', from: '2024-03-01', status: 'Suspended' },
      { type: 'CUSTOMER', from: '2024-03-01', to: '2025-05-31', status: 'Terminated' },
    ],
  },
  {
    code: 'ADUANAS-PUERTO-PAITA',
    legalName: 'AGENCIA DE ADUANAS PUERTO PAITA S.A.C.',
    tradeName: null,
    version: 3,
    updatedAt: '2026-09-02T15:00:00.000+00:00',
    updatedBy: MDM_ANALYST,
    identifiers: [{ scheme: RUC, value: '20491378523', primary: true, from: '2024-01-01' }],
    roles: [
      { type: 'CUSTOMS_BROKER', from: '2024-01-01', to: '2025-12-31' },
      { type: 'CUSTOMS_BROKER', from: { startsInMonths: 1 } },
    ],
  },
  // Agentes de carga internacional.
  {
    code: 'CARGA-GLOBAL-LIMA',
    legalName: 'CARGA GLOBAL LIMA S.A.C.',
    tradeName: 'Cargloba',
    identifiers: [{ scheme: RUC, value: '20544180631', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'FREIGHT_FORWARDER', from: '2024-03-01' },
      { type: 'CUSTOMER', from: '2024-03-01' },
      { type: 'CONSIGNEE', from: '2024-03-01' },
    ],
  },
  {
    code: 'ENVIOS-INTERCONTINENTALES',
    legalName: 'ENVÍOS INTERCONTINENTALES S.A.C.',
    tradeName: null,
    version: 2,
    updatedAt: '2025-10-31T22:00:00.000+00:00',
    updatedBy: MDM_ANALYST,
    identifiers: [{ scheme: RUC, value: '20477255915', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'FREIGHT_FORWARDER', from: '2024-03-01', to: '2025-10-31', status: 'Terminated' },
      { type: 'CUSTOMER', from: '2024-03-01' },
    ],
  },
  // Transportistas y agentes marítimos.
  {
    code: 'TRANSPORTES-HUARAL',
    legalName: 'TRANSPORTES HUARAL HERMANOS S.A.C.',
    tradeName: null,
    identifiers: [{ scheme: RUC, value: '20603421788', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'CARRIER', from: '2024-03-01' }],
    establishments: [{ code: 'HUARAL', kind: 'HEAD_OFFICE', name: 'Base Huaral', tax: '0000', principal: true, address: pe('Av. Ejemplo 230', ['150601', 'Lima', 'Huaral', 'Huaral']) }],
  },
  {
    code: 'CISTERNAS-DEL-SUR',
    legalName: 'CISTERNAS DEL SUR S.R.L.',
    tradeName: null,
    identifiers: [{ scheme: RUC, value: '20533902465', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'CARRIER', from: '2024-03-01', to: '2026-06-30' }],
  },
  {
    code: 'LINEA-MARITIMA-ANDINA',
    legalName: 'LÍNEA MARÍTIMA ANDINA S.A.',
    tradeName: 'Limarandina',
    identifiers: [{ scheme: RUC, value: '20455619379', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'SHIPPING_LINE', from: '2024-03-01' }],
  },
  {
    code: 'AGENCIAMIENTO-CALLAO',
    legalName: 'AGENCIAMIENTO MARÍTIMO CALLAO S.A.C.',
    tradeName: null,
    identifiers: [{ scheme: RUC, value: '20518237048', primary: true, from: '2023-01-01' }],
    roles: [{ type: 'SHIPPING_AGENT', from: '2023-01-01' }],
  },
  {
    code: 'COURIER-ANDINO-EXPRESS',
    legalName: 'COURIER ANDINO EXPRESS S.A.C.',
    tradeName: 'Andex',
    status: 'Suspended',
    version: 6,
    updatedAt: '2026-09-18T16:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20607784125', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'CARRIER', from: '2024-03-01' }],
  },
  // Operadora y depósito que no son empresas del grupo (D-962, enmienda del 2026-11-06: solo ORG, ORG TRANSPORTES y UNILOG).
  {
    code: 'OPERADORA-LOGISTICA-GRUPO',
    legalName: 'OPERADORA LOGÍSTICA DEL GRUPO S.A.C.',
    tradeName: null,
    version: 2,
    createdAt: '2025-01-02T15:00:00.000+00:00',
    createdBy: MDM_OWNER,
    updatedAt: '2025-03-10T15:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20441903856', primary: true, from: '2025-01-01' }],
    roles: [
      { type: 'WAREHOUSE_KEEPER', from: '2025-01-01' },
    ],
    establishments: [
      { code: 'CALLAO', kind: 'HEAD_OFFICE', name: 'Sede Callao', tax: '0000', principal: true, address: pe('Av. Ejemplo Gambetta 1800', ['070101', 'Callao', 'Callao', 'Callao']) },
      { code: 'PIURA', kind: 'BRANCH', name: 'Sede Piura', tax: '0001', address: pe('Av. Ejemplo 760', ['200101', 'Piura', 'Piura', 'Piura']) },
    ],
  },
  {
    code: 'DEPOSITO-ADUANERO-CALLAO',
    legalName: 'DEPÓSITO ADUANERO DEL CALLAO S.A.C.',
    tradeName: null,
    version: 4,
    updatedAt: '2025-05-02T14:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20566471290', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'CUSTOMER', from: '2025-05-01' },
      { type: 'WAREHOUSE_KEEPER', from: '2024-03-01' },
    ],
  },
  // Suspendidas.
  {
    code: 'MADERERA-UCAYALI',
    legalName: 'MADERERA DEL UCAYALI S.A.C.',
    tradeName: null,
    status: 'Suspended',
    version: 4,
    updatedAt: '2026-09-12T15:30:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20500768437', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'CUSTOMER', from: '2024-03-01' },
      { type: 'EXPORTER', from: '2024-03-01' },
    ],
    establishments: [{ code: 'PUCALLPA', kind: 'HEAD_OFFICE', name: 'Aserradero Pucallpa', tax: '0000', principal: true, address: pe('Carretera Federico Basadre km 0', ['250101', 'Ucayali', 'Coronel Portillo', 'Callería']) }],
  },
  {
    code: 'PESQUERA-CHIMBOTE',
    legalName: 'PESQUERA BAHÍA DE CHIMBOTE S.A.',
    tradeName: null,
    status: 'Suspended',
    version: 5,
    updatedAt: '2026-07-21T18:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20611542969', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'CUSTOMER', from: '2024-03-01', status: 'Suspended' },
      { type: 'EXPORTER', from: '2024-03-01' },
    ],
    establishments: [
      { code: 'CHIMBOTE', kind: 'HEAD_OFFICE', name: 'Oficina Chimbote', tax: '0000', principal: true, address: pe('Av. Ejemplo 1020', ['021801', 'Áncash', 'Santa', 'Chimbote']) },
      { code: 'PLANTA-COISHCO', kind: 'PLANT', name: 'Planta Coishco', tax: '0001', inactive: true, address: pe('Zona Industrial s/n', ['021803', 'Áncash', 'Santa', 'Coishco']) },
    ],
  },
  // Archivadas (solo lectura) y fusionada.
  {
    code: 'IMPORTADORA-FRONTERA-SUR',
    legalName: 'IMPORTADORA FRONTERA SUR S.A.C.',
    tradeName: null,
    status: 'Archived',
    version: 6,
    updatedAt: '2025-12-01T15:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20469325181', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'CUSTOMER', from: '2024-03-01', to: '2025-11-30', status: 'Terminated' },
      { type: 'IMPORTER', from: '2024-03-01', to: '2025-11-30', status: 'Terminated' },
    ],
    establishments: [
      { code: 'TACNA', kind: 'HEAD_OFFICE', name: 'Oficina Tacna', tax: '0000', principal: true, closedAt: '2025-11-30T20:00:00.000+00:00', address: pe('Av. Ejemplo 310', ['230101', 'Tacna', 'Tacna', 'Tacna']) },
    ],
  },
  {
    code: 'CONFECCIONES-LA-VICTORIA',
    legalName: 'CONFECCIONES TEXTILES LA VICTORIA E.I.R.L.',
    tradeName: null,
    status: 'Archived',
    version: 3,
    updatedAt: '2025-07-15T16:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20528093711', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'CUSTOMER', from: '2024-03-01', to: '2025-06-30' }],
  },
  {
    code: 'REFRIGERADOS-PAITA',
    legalName: 'REFRIGERADOS PAITA S.A.C.',
    tradeName: null,
    status: 'Archived',
    version: 5,
    updatedAt: '2025-08-31T22:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20600639847', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'CUSTOMER', from: '2024-03-01', to: '2025-08-31', status: 'Terminated' }],
  },
  // Activas sencillas, para que la lista, los filtros por rol y la paginación tengan volumen.
  {
    code: 'AGROINDUSTRIAL-MOCHE',
    legalName: 'AGROINDUSTRIAL VALLE DE MOCHE S.A.C.',
    tradeName: 'Agromoche',
    identifiers: [{ scheme: RUC, value: '20488746252', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'EXPORTER', from: '2024-03-01' },
      { type: 'CONSIGNOR', from: '2024-03-01' },
      { type: 'CUSTOMER', from: '2024-03-01' },
    ],
    establishments: [
      { code: 'TRUJILLO', kind: 'HEAD_OFFICE', name: 'Oficina Trujillo', tax: '0000', principal: true, address: pe('Av. Ejemplo 1300', ['130101', 'La Libertad', 'Trujillo', 'Trujillo']) },
      { code: 'PLANTA-EMPAQUE', kind: 'PLANT', name: 'Planta de empaque', tax: '0001', address: pe('Carretera Industrial km 0', ['130101', 'La Libertad', 'Trujillo', 'Trujillo'], null, true) },
    ],
  },
  {
    code: 'CACAO-FINO-AMAZONAS',
    legalName: 'CACAO FINO DE AMAZONAS S.A.C.',
    tradeName: null,
    identifiers: [{ scheme: RUC, value: '20553120978', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'EXPORTER', from: '2024-03-01' },
      { type: 'CUSTOMER', from: '2024-03-01' },
    ],
    establishments: [{ code: 'CHACHAPOYAS', kind: 'HEAD_OFFICE', name: 'Acopio Chachapoyas', tax: '0000', principal: true, address: pe('Jr. Ejemplo 450', ['010101', 'Amazonas', 'Chachapoyas', 'Chachapoyas']) }],
  },
  {
    code: 'FARMACEUTICA-SAN-BORJA',
    legalName: 'DISTRIBUIDORA FARMACÉUTICA SAN BORJA S.A.',
    tradeName: 'Farmaborja',
    identifiers: [{ scheme: RUC, value: '20495618308', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'IMPORTER', from: '2024-03-01' },
      { type: 'CONSIGNEE', from: '2024-03-01' },
      { type: 'NOTIFY_PARTY', from: '2024-03-01' },
    ],
    establishments: [{ code: 'SAN-BORJA', kind: 'HEAD_OFFICE', name: 'Oficina San Borja', tax: '0000', principal: true, address: pe('Av. Ejemplo 2050', ['150130', 'Lima', 'Lima', 'San Borja']) }],
  },
  {
    code: 'AUTOPARTES-DEL-CALLAO',
    legalName: 'AUTOPARTES DEL CALLAO S.A.C.',
    tradeName: null,
    identifiers: [{ scheme: RUC, value: '20537462818', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'IMPORTER', from: '2024-03-01' },
      { type: 'CONSIGNEE', from: '2026-12-01' },
    ],
  },
  {
    code: 'CONCENTRADOS-DEL-CENTRO',
    legalName: 'CONCENTRADOS MINEROS DEL CENTRO S.A.',
    tradeName: null,
    identifiers: [
      { scheme: RUC, value: '20608214594', primary: true, from: '2024-03-01' },
      { scheme: PARTIDA, value: '11845120', from: '2024-03-01' },
    ],
    roles: [
      { type: 'EXPORTER', from: '2024-03-01' },
      { type: 'CONSIGNOR', from: '2024-03-01' },
    ],
    establishments: [
      { code: 'SURCO', kind: 'HEAD_OFFICE', name: 'Oficina Surco', tax: '0000', principal: true, address: pe('Av. Ejemplo 3400', ['150140', 'Lima', 'Lima', 'Santiago de Surco']) },
      { code: 'PLANTA-PASCO', kind: 'PLANT', name: 'Planta concentradora Pasco', tax: '0001', address: pe('Carretera Ejemplo km 0', ['190101', 'Pasco', 'Pasco', 'Chaupimarca']) },
    ],
  },
  {
    code: 'PISCOS-DEL-SUR',
    legalName: 'VIÑEDOS Y PISCOS DEL SUR S.A.C.',
    tradeName: 'Piscosur',
    identifiers: [{ scheme: RUC, value: '20470583160', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'EXPORTER', from: '2024-03-01' }],
    establishments: [{ code: 'ICA', kind: 'PLANT', name: 'Bodega Ica', tax: '0000', principal: true, address: pe('Carretera Ejemplo km 0', ['110101', 'Ica', 'Ica', 'Ica']) }],
  },
  {
    code: 'QUINUA-ALTIPLANO',
    legalName: 'QUINUA ORGÁNICA DEL ALTIPLANO S.A.C.',
    tradeName: null,
    identifiers: [{ scheme: RUC, value: '20546837204', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'EXPORTER', from: '2024-03-01' },
      { type: 'CONSIGNOR', from: '2024-03-01' },
    ],
    establishments: [{ code: 'JULIACA', kind: 'HEAD_OFFICE', name: 'Acopio Juliaca', tax: '0000', principal: true, address: pe('Jr. Ejemplo 880', ['211101', 'Puno', 'San Román', 'Juliaca']) }],
  },
  {
    code: 'MONTACARGAS-PORTUARIOS',
    legalName: 'MONTACARGAS Y EQUIPOS PORTUARIOS S.A.C.',
    tradeName: null,
    version: 2,
    updatedAt: '2025-02-28T15:00:00.000+00:00',
    updatedBy: MDM_ANALYST,
    identifiers: [{ scheme: RUC, value: '20509276430', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'SUPPLIER', from: '2024-03-01', to: '2025-02-28', status: 'Terminated' },
      { type: 'SUPPLIER', from: '2025-03-01' },
    ],
  },
  {
    code: 'ELECTROIMPORT',
    legalName: 'ELECTRODOMÉSTICOS IMPORTADOS DEL PERÚ S.A.C.',
    tradeName: 'Electroimport',
    identifiers: [{ scheme: RUC, value: '20613405870', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'IMPORTER', from: '2024-03-01' },
      { type: 'CONSIGNEE', from: '2024-03-01' },
      { type: 'CUSTOMER', from: '2024-03-01' },
    ],
  },
  {
    code: 'TRANSPORTES-CIUDAD-IMPERIAL',
    legalName: 'TRANSPORTES CIUDAD IMPERIAL S.A.C.',
    tradeName: null,
    identifiers: [{ scheme: RUC, value: '20452081696', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'CARRIER', from: '2024-03-01' }],
    establishments: [{ code: 'CUSCO', kind: 'HEAD_OFFICE', name: 'Terminal Cusco', tax: '0000', principal: true, address: pe('Av. Ejemplo 1500', ['080101', 'Cusco', 'Cusco', 'Cusco']) }],
  },
  {
    code: 'DEPOSITO-SANTA-ROSA',
    legalName: 'DEPÓSITO TEMPORAL SANTA ROSA S.A.C.',
    tradeName: null,
    identifiers: [{ scheme: RUC, value: '20560753943', primary: true, from: '2024-03-01' }],
    roles: [
      { type: 'WAREHOUSE_KEEPER', from: '2024-03-01' },
      { type: 'SUPPLIER', from: '2024-03-01' },
    ],
  },
  /*
   * Las otras dos empresas del grupo, con ORG las únicas con `INTERNAL_COMPANY` (D-962, enmienda del 2026-11-06): coinciden con
   * los inquilinos ORG_TRANSPORTES y UNILOG. Razón social ficticia y sin confirmar (G-269) y RUC INVENTADO, con dígito
   * verificador válido y del tramo 2099…, muy por encima de los correlativos que emite SUNAT: no es el de ninguna empresa. Van al
   * final para no mover los turnos del complemento de relaciones y claves externas de las demás.
   */
  {
    code: ORG_TRANSPORTES_CODE,
    legalName: 'ORG TRANSPORTES S.A.C.',
    tradeName: 'Organización Transportes (demostración)',
    identifiers: [{ scheme: RUC, value: '20999000011', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'INTERNAL_COMPANY', from: '2024-03-01' }],
    establishments: [
      { code: 'LIMA', kind: 'HEAD_OFFICE', name: 'Patio Lima', tax: '0000', principal: true, address: pe('Av. Argentina 0000', ['150101', 'Lima', 'Lima', 'Lima']) },
      { code: 'VENTANILLA', kind: 'BRANCH', name: 'Patio Ventanilla', tax: '0001', address: pe('Av. Néstor Gambetta km 0', ['070106', 'Callao', 'Callao', 'Ventanilla']) },
      { code: 'PAITA', kind: 'BRANCH', name: 'Patio Paita', tax: '0002', closedAt: '2026-06-30T22:00:00.000+00:00', address: pe('Zona industrial 0000', ['200501', 'Piura', 'Paita', 'Paita']) },
    ],
  },
  {
    code: UNILOG_CODE,
    legalName: 'UNILOG S.A.C.',
    tradeName: 'Unilog (demostración)',
    identifiers: [{ scheme: RUC, value: '20999000020', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'INTERNAL_COMPANY', from: '2024-03-01' }],
    establishments: [{ code: 'CALLAO', kind: 'HEAD_OFFICE', name: 'Almacén Callao', tax: '0000', principal: true, address: pe('Av. Néstor Gambetta 0000', ['070101', 'Callao', 'Callao', 'Callao']) }],
  },
  /*
   * Instituciones portuarias públicas con el rol PORT_INSTITUTION (D-985: la entidad portuaria es una organización de MDM con
   * ese rol): la administración nacional de puertos y la autoridad portuaria. Los operadores de terminal del Callao son los de
   * `port-institution-seed.ts` (DP World y APM), que llevan además las asociaciones con los puertos (PROP-MDM-008 §7); aquí no
   * se repiten. Razón social FICTICIA y RUC INVENTADO del tramo 2099…, con dígito verificador válido. Sin asociaciones: el rol
   * basta para que se puedan asociar a un puerto. Van al final para no mover los turnos del complemento de relaciones y claves
   * externas de las demás.
   */
  {
    code: 'ADMINISTRACION-PUERTOS',
    legalName: 'ADMINISTRACIÓN NACIONAL DE PUERTOS DEL PERÚ',
    tradeName: 'Adminpuertos (demostración)',
    version: 2,
    updatedAt: '2025-06-30T17:00:00.000+00:00',
    updatedBy: MDM_OWNER,
    identifiers: [{ scheme: RUC, value: '20999000054', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'PORT_INSTITUTION', from: '2024-03-01' }],
    establishments: [{ code: 'CALLAO', kind: 'HEAD_OFFICE', name: 'Sede Callao', tax: '0000', principal: true, address: pe('Av. Ejemplo Portuaria 0000', ['070101', 'Callao', 'Callao', 'Callao']) }],
  },
  {
    code: 'AUTORIDAD-PORTUARIA',
    legalName: 'AUTORIDAD PORTUARIA DEL PACÍFICO',
    tradeName: 'Autoridad Portuaria (demostración)',
    identifiers: [{ scheme: RUC, value: '20999000062', primary: true, from: '2024-03-01' }],
    roles: [{ type: 'PORT_INSTITUTION', from: '2024-03-01' }],
    establishments: [{ code: 'CALLAO', kind: 'HEAD_OFFICE', name: 'Sede Callao', tax: '0000', principal: true, address: pe('Av. Ejemplo Chalaca 0000', ['070101', 'Callao', 'Callao', 'Callao']) }],
  },
];

/** Secuencia de la primera organización de ejemplo: deja hueco tras las de arriba (2 a 24). */
const EXAMPLE_FIRST_SEQUENCE = 101;

/** Id de una organización de ejemplo por su código (determinista: su posición en la lista). */
function exampleId(code: string): string {
  const index = EXAMPLE_PARTIES.findIndex((example) => example.code === code);
  if (index < 0) throw new Error(`Semilla de MDM: no existe la organización ${code}`);
  return mockUuid('b0000000', EXAMPLE_FIRST_SEQUENCE + index);
}

/** Id de ORG TRANSPORTES S.A.C. en el mock: empresa del grupo vinculada al inquilino ORG_TRANSPORTES. */
export const ORG_TRANSPORTES_PARTY_ID = exampleId(ORG_TRANSPORTES_CODE);

/** Id de UNILOG S.A.C. en el mock: empresa del grupo vinculada al inquilino UNILOG. */
export const UNILOG_PARTY_ID = exampleId(UNILOG_CODE);

/** Establecimiento del almacén a partir de su descripción; `closedBy` solo se usa si la descripción lo cierra. */
function establishmentRecord(item: EstablishmentSpec, id: string, closedBy: string): EstablishmentRecord {
  return {
    id,
    code: item.code,
    kindCode: item.kind,
    name: item.name,
    taxEstablishmentCode: item.tax,
    isPrincipal: item.principal ?? false,
    isActive: item.inactive !== true && item.closedAt === undefined,
    isClosed: item.closedAt !== undefined,
    closedAt: item.closedAt ?? null,
    closedBy: item.closedAt === undefined ? null : closedBy,
    address: item.address,
  };
}

function exampleRecord(example: ExampleParty, index: number): PartyRecord {
  const sequence = EXAMPLE_FIRST_SEQUENCE + index;
  return {
    id: mockUuid('b0000000', sequence),
    type: 'ORGANIZATION',
    code: example.code,
    legalName: example.legalName,
    tradeName: example.tradeName,
    status: example.status ?? 'Active',
    version: example.version ?? 1,
    identifiers: example.identifiers.map((identifier, position) => ({
      identifierId: mockUuid('c0000000', sequence * 10 + position),
      countryCode: identifier.scheme.slice(0, 2),
      schemeCode: identifier.scheme,
      value: identifier.value,
      isPrimary: identifier.primary ?? false,
      validFrom: identifier.from,
      validTo: identifier.to ?? null,
    })),
    roles: example.roles.map((role, position) => ({
      roleId: mockUuid('d0000000', sequence * 10 + position),
      roleTypeCode: role.type,
      status: role.status ?? 'Active',
      validFrom: seedDate(role.from),
      validTo: role.to ?? null,
    })),
    establishments: (example.establishments ?? []).map((item, position) => establishmentRecord(item, mockUuid('e0000000', sequence * 10 + position), example.updatedBy ?? MDM_OWNER)),
    createdAt: example.createdAt ?? CREATED_AT,
    createdBy: example.createdBy ?? SEED_ACTOR,
    updatedAt: example.updatedAt ?? null,
    updatedBy: example.updatedAt === undefined ? null : (example.updatedBy ?? MDM_OWNER),
  };
}

interface RelationshipSpec {
  readonly from: string;
  readonly to: string;
  readonly kind: 'PARENT_OF' | 'GROUP_MEMBER_OF' | 'AGENT_OF';
  readonly validFrom: SeedDate;
  readonly validTo?: string;
  /** Instante del término: la relación queda `Ended` con su versión 2. */
  readonly endedAt?: string;
}

/**
 * Cada tipo de relación vigente, terminada, futura y fuera de vigencia (`Active` con su «hasta» pasado). Como en mdm-api (G-790):
 * `PARENT_OF` y `GROUP_MEMBER_OF` solo unen empresas con `INTERNAL_COMPANY` en los dos extremos, que en la demostración son solo
 * ORG, ORG TRANSPORTES y UNILOG (D-962, enmienda del 2026-11-06), y `AGENT_OF` exige en el origen un rol de agente vigente
 * al empezar. Las organizaciones que dejaron de ser del grupo conservan un agente (vigente, o terminado si están archivadas) para
 * que el complemento de abajo reparta los mismos turnos que antes.
 */
const EXAMPLE_RELATIONSHIPS: readonly RelationshipSpec[] = [
  { from: ORG_CODE, to: ORG_TRANSPORTES_CODE, kind: 'PARENT_OF', validFrom: '2024-03-01' },
  { from: ORG_CODE, to: UNILOG_CODE, kind: 'PARENT_OF', validFrom: '2024-03-01' },
  { from: ORG_TRANSPORTES_CODE, to: ORG_CODE, kind: 'GROUP_MEMBER_OF', validFrom: '2024-03-01' },
  { from: UNILOG_CODE, to: ORG_CODE, kind: 'GROUP_MEMBER_OF', validFrom: '2024-03-01' },
  { from: 'ADUANAS-CALLAO', to: 'ALMACENES-PACIFICO-SUR', kind: 'AGENT_OF', validFrom: '2024-05-01' },
  { from: 'CARGA-GLOBAL-LIMA', to: 'TRANSPORTES-PACIFICO-SUR', kind: 'AGENT_OF', validFrom: '2024-03-01' },
  { from: 'AGENCIAMIENTO-CALLAO', to: 'OPERADORA-LOGISTICA-GRUPO', kind: 'AGENT_OF', validFrom: '2025-01-01' },
  { from: 'ADUANAS-LOS-ANDES', to: 'DEPOSITO-ADUANERO-CALLAO', kind: 'AGENT_OF', validFrom: '2025-05-01' },
  { from: 'CONTENEDORES-ANDES', to: 'REFRIGERADOS-PAITA', kind: 'AGENT_OF', validFrom: '2024-03-01', validTo: '2025-08-31', endedAt: '2025-08-31T22:00:00.000+00:00' },
  { from: 'ADUANAS-LOS-ANDES', to: 'CORPORACION-PACIFICO-SUR', kind: 'AGENT_OF', validFrom: '2025-06-01' },
  { from: 'ADUANAS-SUR-ANDINO', to: 'CORPORACION-PACIFICO-SUR', kind: 'AGENT_OF', validFrom: '2024-03-01', validTo: '2025-05-31', endedAt: '2025-05-31T20:00:00.000+00:00' },
  { from: 'ADUANAS-PUERTO-PAITA', to: 'REFRIGERADOS-COSTA-NORTE', kind: 'AGENT_OF', validFrom: { startsInMonths: 1 } },
  { from: 'CARGA-GLOBAL-LIMA', to: 'AGRICOLA-ACONCAGUA', kind: 'AGENT_OF', validFrom: '2026-09-28' },
  { from: 'CARGA-GLOBAL-LIMA', to: 'EXPORTADORA-GUAYAS', kind: 'AGENT_OF', validFrom: '2024-03-01', validTo: '2026-03-31' },
  { from: 'AGENCIAMIENTO-CALLAO', to: 'LINEA-MARITIMA-ANDINA', kind: 'AGENT_OF', validFrom: '2023-01-01', validTo: '2023-12-31', endedAt: '2023-12-31T20:00:00.000+00:00' },
  { from: 'AGENCIAMIENTO-CALLAO', to: 'LINEA-MARITIMA-ANDINA', kind: 'AGENT_OF', validFrom: '2024-01-01' },
];

interface ReferenceSpec {
  readonly party: string;
  /** Código del establecimiento; sin él, la referencia es de la organización. */
  readonly establishment?: string;
  readonly system: string;
  readonly instance: string;
  readonly objectType: string;
  readonly key: string;
  readonly status: ExternalReferenceRecord['syncStatus'];
  readonly lastSyncedVersion: number | null;
  /** Instante del cambio de estado (la desvinculación o el último intento). */
  readonly changedAt?: string;
}

/**
 * Cada estado de sincronización, de la organización y de establecimientos, en SAP, el ERP, el SIL anterior y el WMS. Todas casan
 * con el catálogo de sistemas (D-962: SAP y WMS son sistemas de demostración): mdm-api no admite una referencia que no casa (X-02).
 */
const EXAMPLE_REFERENCES: readonly ReferenceSpec[] = [
  { party: 'CORPORACION-PACIFICO-SUR', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PARTNER', key: '1000245', status: 'Linked', lastSyncedVersion: 12 },
  { party: 'CORPORACION-PACIFICO-SUR', system: 'SAP', instance: 'S4P-100', objectType: 'CUSTOMER', key: '1000245', status: 'PendingSync', lastSyncedVersion: 11 },
  { party: 'CORPORACION-PACIFICO-SUR', system: 'SIL', instance: 'LEGADO', objectType: 'CLIENTE', key: 'CLI-00087', status: 'Unlinked', lastSyncedVersion: 5, changedAt: '2025-06-15T15:00:00.000+00:00' },
  { party: 'CORPORACION-PACIFICO-SUR', establishment: 'SAN-ISIDRO', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PLACE', key: 'PS01', status: 'Linked', lastSyncedVersion: 12 },
  { party: 'CORPORACION-PACIFICO-SUR', establishment: 'AREQUIPA', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PLACE', key: 'PS02', status: 'SyncFailed', lastSyncedVersion: 10, changedAt: '2026-10-15T16:45:00.000+00:00' },
  { party: 'CORPORACION-PACIFICO-SUR', establishment: 'PLANTA-CALLAO', system: 'WMS', instance: 'CALLAO', objectType: 'SITE', key: 'CLL-PL-01', status: 'Unlinked', lastSyncedVersion: 9, changedAt: '2025-09-30T20:05:00.000+00:00' },
  { party: 'REFRIGERADOS-COSTA-NORTE', system: 'ERP', instance: 'PRD-100', objectType: 'CUSTOMER', key: '400118', status: 'Linked', lastSyncedVersion: 9 },
  { party: 'REFRIGERADOS-COSTA-NORTE', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PARTNER', key: '1000311', status: 'SyncFailed', lastSyncedVersion: 8, changedAt: '2025-09-01T14:40:00.000+00:00' },
  { party: 'REFRIGERADOS-COSTA-NORTE', establishment: 'ARICA', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PLACE', key: 'CL01', status: 'PendingSync', lastSyncedVersion: null },
  { party: 'REFRIGERADOS-PAITA', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PARTNER', key: '1000198', status: 'Unlinked', lastSyncedVersion: 4, changedAt: '2025-09-02T15:00:00.000+00:00' },
  { party: 'IMPORTADORA-FRONTERA-SUR', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PARTNER', key: '1000176', status: 'Unlinked', lastSyncedVersion: 5, changedAt: '2025-12-01T15:10:00.000+00:00' },
  { party: 'AGENCIAMIENTO-CALLAO', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PARTNER', key: '2000457', status: 'Linked', lastSyncedVersion: 1 },
  { party: 'ADUANAS-LOS-ANDES', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PARTNER', key: '2000128', status: 'Linked', lastSyncedVersion: 1 },
  { party: 'AGRICOLA-ACONCAGUA', system: 'SAP', instance: 'S4P-100', objectType: 'BUSINESS_PARTNER', key: '1000502', status: 'PendingSync', lastSyncedVersion: null },
  { party: 'OPERADORA-LOGISTICA-GRUPO', system: 'ERP', instance: 'PROD', objectType: 'COMPANY', key: '2100', status: 'Linked', lastSyncedVersion: 2 },
  { party: 'OPERADORA-LOGISTICA-GRUPO', establishment: 'CALLAO', system: 'ERP', instance: 'PRD-100', objectType: 'BRANCH', key: '2100-01', status: 'Linked', lastSyncedVersion: 2 },
  { party: 'OPERADORA-LOGISTICA-GRUPO', establishment: 'PIURA', system: 'ERP', instance: 'PRD-100', objectType: 'BRANCH', key: '2100-02', status: 'PendingSync', lastSyncedVersion: null },
];

/** La semilla es estática: si un código no existe, falla al cargar y no en una pantalla. */
function partyNamed(parties: readonly PartyRecord[], code: string): PartyRecord {
  const party = parties.find((item) => item.code === code);
  if (party === undefined) throw new Error(`Semilla de MDM: no existe la organización ${code}`);
  return party;
}

/** Alta de la relación: el día en que empieza, acotado a la carga inicial y, si empieza en el futuro, a cuando se registró. */
function relationshipCreatedAt(validFrom: string): string {
  const day = validFrom > '2026-10-01' ? '2026-10-01' : validFrom < '2024-03-01' ? '2024-03-01' : validFrom;
  return `${day}T15:00:00.000+00:00`;
}

function exampleRelationships(parties: readonly PartyRecord[], specs: readonly RelationshipSpec[] = EXAMPLE_RELATIONSHIPS, firstSequence = 100): RelationshipRecord[] {
  return specs.map((spec, index) => ({
    id: mockUuid('f0000000', firstSequence + index),
    fromPartyId: partyNamed(parties, spec.from).id,
    toPartyId: partyNamed(parties, spec.to).id,
    kindCode: spec.kind,
    validFrom: seedDate(spec.validFrom),
    validTo: spec.validTo ?? null,
    status: spec.endedAt === undefined ? 'Active' : 'Ended',
    version: spec.endedAt === undefined ? 1 : 2,
    createdAt: relationshipCreatedAt(seedDate(spec.validFrom)),
    createdBy: SEED_ACTOR,
    updatedAt: spec.endedAt ?? null,
    updatedBy: spec.endedAt === undefined ? null : MDM_OWNER,
  }));
}

function exampleReferences(parties: readonly PartyRecord[], specs: readonly ReferenceSpec[] = EXAMPLE_REFERENCES, firstSequence = 100): ExternalReferenceRecord[] {
  return specs.map((spec, index) => {
    const party = partyNamed(parties, spec.party);
    const establishment = spec.establishment === undefined ? undefined : party.establishments.find((item) => item.code === spec.establishment);
    if (spec.establishment !== undefined && establishment === undefined) throw new Error(`Semilla de MDM: ${spec.party} no tiene ${spec.establishment}`);
    return {
      id: mockUuid('a1000000', firstSequence + index),
      systemCode: spec.system,
      systemInstance: spec.instance,
      externalObjectType: spec.objectType,
      externalKey: spec.key,
      mdmObjectType: establishment === undefined ? 'PARTY' : 'ESTABLISHMENT',
      mdmObjectId: establishment?.id ?? party.id,
      partyId: party.id,
      syncStatus: spec.status,
      lastSyncedVersion: spec.lastSyncedVersion,
      version: spec.changedAt === undefined ? 1 : 2,
      createdAt: party.createdAt,
      createdBy: 'integrador-erp',
      updatedAt: spec.changedAt ?? null,
      updatedBy: spec.changedAt === undefined ? null : 'integrador-erp',
    };
  });
}

/*
 * COMPLEMENTO: UNA ORGANIZACIÓN NO DEBE TENER PESTAÑAS VACÍAS EN LA DEMOSTRACIÓN. La primera tanda y parte de las
 * ampliadas quedaron sin establecimientos, relaciones ni claves externas. Aquí cada una recibe lo que le falta para que
 * cualquier ficha sirva de ejemplo; las que ya tienen datos (ORG entre ellas) no se tocan. Las pruebas que necesitan
 * una pestaña vacía la vacían en su propio almacén (`clearPartyTabs`): no dependen de que la semilla esté incompleta.
 * Las relaciones y claves se generan por regla (agente rotativo, estado según el índice) y las fechas respetan la
 * convención de arriba: pasado ≤ 2026-09-30, futuro ≥ 2026-12-01.
 */

/** Lugares del Perú (ubigeo del INEI) que usan las sedes del complemento. */
const SITE_PLACES = {
  lima: ['150101', 'Lima', 'Lima', 'Lima'],
  laVictoria: ['150115', 'Lima', 'Lima', 'La Victoria'],
  miraflores: ['150122', 'Lima', 'Lima', 'Miraflores'],
  surco: ['150140', 'Lima', 'Lima', 'Santiago de Surco'],
  ate: ['150103', 'Lima', 'Lima', 'Ate'],
  sanIsidro: ['150131', 'Lima', 'Lima', 'San Isidro'],
  sanBorja: ['150130', 'Lima', 'Lima', 'San Borja'],
  lurin: ['150119', 'Lima', 'Lima', 'Lurín'],
  losOlivos: ['150117', 'Lima', 'Lima', 'Los Olivos'],
  sanMartin: ['150135', 'Lima', 'Lima', 'San Martín de Porres'],
  carabayllo: ['150106', 'Lima', 'Lima', 'Carabayllo'],
  callao: ['070101', 'Callao', 'Callao', 'Callao'],
  ventanilla: ['070106', 'Callao', 'Callao', 'Ventanilla'],
  chimbote: ['021801', 'Áncash', 'Santa', 'Chimbote'],
  paita: ['200501', 'Piura', 'Paita', 'Paita'],
  sullana: ['200601', 'Piura', 'Sullana', 'Sullana'],
  piura: ['200101', 'Piura', 'Piura', 'Piura'],
  castilla: ['200104', 'Piura', 'Piura', 'Castilla'],
  chiclayo: ['140101', 'Lambayeque', 'Chiclayo', 'Chiclayo'],
  trujillo: ['130101', 'La Libertad', 'Trujillo', 'Trujillo'],
  cusco: ['080101', 'Cusco', 'Cusco', 'Cusco'],
  ica: ['110101', 'Ica', 'Ica', 'Ica'],
  chincha: ['110201', 'Ica', 'Chincha', 'Chincha Alta'],
  tacna: ['230101', 'Tacna', 'Tacna', 'Tacna'],
  iquitos: ['160101', 'Loreto', 'Maynas', 'Iquitos'],
  huancayo: ['120101', 'Junín', 'Huancayo', 'Huancayo'],
  arequipa: ['040101', 'Arequipa', 'Arequipa', 'Arequipa'],
  cerroColorado: ['040104', 'Arequipa', 'Arequipa', 'Cerro Colorado'],
  juliaca: ['211101', 'Puno', 'San Román', 'Juliaca'],
  ilo: ['180301', 'Moquegua', 'Ilo', 'Ilo'],
} as const satisfies Record<string, PeruPlace>;

const office = (code: string, name: string, address: AddressRecord): EstablishmentSpec => ({ code, kind: 'HEAD_OFFICE', name, tax: '0000', principal: true, address });
const branch = (code: string, name: string, tax: string | null, address: AddressRecord): EstablishmentSpec => ({ code, kind: 'BRANCH', name, tax, address });
const plant = (code: string, name: string, tax: string | null, address: AddressRecord): EstablishmentSpec => ({ code, kind: 'PLANT', name, tax, address });

/** Sedes por organización: la principal y una segunda, de distinto tipo o situación cuando aporta un ejemplo. */
const SITE_COMPLEMENTS: Readonly<Record<string, readonly EstablishmentSpec[]>> = {
  ACME: [
    office('SURCO', 'Oficina principal Surco', pe('Av. Caminos del Inca 1020, piso 5', SITE_PLACES.surco)),
    branch('CALLAO', 'Almacén Callao', '0001', pe('Av. Argentina 3050', SITE_PLACES.callao)),
  ],
  TRANSLIM: [
    office('ATE', 'Patio de flota Ate', pe('Av. Nicolás Ayllón 4100', SITE_PLACES.ate)),
    { ...branch('CHIMBOTE', 'Agencia Chimbote', '0001', pe('Av. Pardo 650', SITE_PLACES.chimbote)), inactive: true },
  ],
  'ANDINA-FOODS': [
    office('SAN-ISIDRO', 'Oficina comercial San Isidro', pe('Calle Las Begonias 415, piso 3', SITE_PLACES.sanIsidro)),
    plant('PLANTA-LURIN', 'Planta de procesamiento Lurín', '0001', pe('Antigua Panamericana Sur km 3', SITE_PLACES.lurin)),
  ],
  'NAVIERA-PACIFICO': [
    office('CALLAO', 'Oficina Callao', pe('Av. Contralmirante Mora 210', SITE_PLACES.callao)),
    branch('PAITA', 'Oficina Paita', '0001', pe('Av. Los Cocoteros 120', SITE_PLACES.paita)),
  ],
  'ADUANAS-CALLAO': [
    office('CALLAO', 'Oficina Callao', pe('Av. Sáenz Peña 305, oficina 402', SITE_PLACES.callao)),
    branch('VENTANILLA', 'Oficina Ventanilla', '0001', pe('Av. Pedro Beltrán 780', SITE_PLACES.ventanilla)),
  ],
  'CARGA-SUR': [
    office('TACNA', 'Base Tacna', pe('Av. Industrial 1450', SITE_PLACES.tacna)),
    branch('ILO', 'Agencia Ilo', '0001', pe('Calle Moquegua 330', SITE_PLACES.ilo)),
  ],
  'TEXTILES-INCA': [
    office('CUSCO', 'Oficina principal Cusco', pe('Av. de la Cultura 1800', SITE_PLACES.cusco)),
    plant('PLANTA-LA-VICTORIA', 'Planta textil La Victoria', '0001', pe('Jr. Hipólito Unanue 960', SITE_PLACES.laVictoria)),
  ],
  'MINERA-COSTA': [
    office('SAN-ISIDRO', 'Oficina corporativa San Isidro', pe('Av. Javier Prado Oeste 1650, piso 12', SITE_PLACES.sanIsidro)),
    plant('PLANTA-ILO', 'Planta de concentrado Ilo', '0001', pe('Zona Industrial Pampa Inalámbrica s/n', SITE_PLACES.ilo)),
  ],
  'PESQUERA-PIURA': [
    office('PIURA', 'Oficina principal Piura', pe('Av. Grau 540', SITE_PLACES.piura)),
    plant('PLANTA-PAITA', 'Planta de congelado Paita', '0001', pe('Zona Industrial Paita s/n', SITE_PLACES.paita)),
  ],
  'FRIO-LOGISTICO': [
    office('LURIN', 'Centro de frío Lurín', pe('Antigua Panamericana Sur km 5', SITE_PLACES.lurin)),
    branch('CHINCHA', 'Cámara de frío Chincha', '0001', pe('Carretera Panamericana Sur km 197', SITE_PLACES.chincha)),
  ],
  'CONTENEDORES-ANDES': [
    office('CALLAO', 'Oficina Callao', pe('Av. Néstor Gambetta 6100, oficina 201', SITE_PLACES.callao)),
    branch('VENTANILLA', 'Patio de contenedores Ventanilla', '0001', pe('Av. Néstor Gambetta km 14', SITE_PLACES.ventanilla)),
  ],
  'TRANSPORTES-ANDINOS': [
    office('JULIACA', 'Terminal Juliaca', pe('Av. Circunvalación Norte 900', SITE_PLACES.juliaca)),
    branch('AREQUIPA', 'Agencia Arequipa', '0001', pe('Av. Parra 520', SITE_PLACES.arequipa)),
  ],
  'CAFE-SELVA': [
    office('PUEBLO-LIBRE', 'Oficina Lima', pe('Av. Brasil 2450, piso 2', SITE_PLACES.lima)),
    plant('ACOPIO-HUANCAYO', 'Planta de acopio Huancayo', '0001', pe('Av. Ferrocarril 1380', SITE_PLACES.huancayo)),
  ],
  'ESPARRAGOS-ICA': [
    office('ICA', 'Oficina principal Ica', pe('Av. Los Maestros 345', SITE_PLACES.ica)),
    branch('MIRAFLORES', 'Oficina comercial Lima', '0001', pe('Av. Larco 1301, piso 9', SITE_PLACES.miraflores)),
  ],
  'MANGO-SULLANA': [
    office('SULLANA', 'Oficina principal Sullana', pe('Av. Buenos Aires 410', SITE_PLACES.sullana)),
    plant('EMPAQUE-CASTILLA', 'Planta de empaque Castilla', '0001', pe('Carretera Piura-Chulucanas km 2', SITE_PLACES.castilla)),
  ],
  'COMBUSTIBLES-LIMA': [
    office('SAN-BORJA', 'Oficina San Borja', pe('Av. San Luis 2060, piso 6', SITE_PLACES.sanBorja)),
    plant('TERMINAL-VENTANILLA', 'Terminal de almacenamiento Ventanilla', '0001', pe('Av. Néstor Gambetta km 9', SITE_PLACES.ventanilla)),
  ],
  'GRUAS-PUERTO': [
    office('CALLAO', 'Oficina y taller Callao', pe('Av. Elmer Faucett 2850', SITE_PLACES.callao)),
    branch('PAITA', 'Base Paita', '0001', pe('Muelle Fiscal s/n', SITE_PLACES.paita)),
  ],
  'CEMENTOS-NORTE': [
    office('TRUJILLO', 'Oficina principal Trujillo', pe('Av. España 1540', SITE_PLACES.trujillo)),
    plant('PLANTA-CHICLAYO', 'Planta de despacho Chiclayo', '0001', pe('Carretera Chiclayo-Pimentel km 3', SITE_PLACES.chiclayo)),
  ],
  'QUIMICOS-PERU': [
    office('LIMA', 'Oficina Lima', pe('Av. Arequipa 2450, piso 7', SITE_PLACES.lima)),
    plant('PLANTA-ATE', 'Planta de formulación Ate', '0001', pe('Av. Nicolás Ayllón 5600', SITE_PLACES.ate)),
  ],
  'AGENCIA-MARITIMA': [
    office('AREQUIPA', 'Oficina Arequipa', pe('Calle Mercaderes 410, oficina 5', SITE_PLACES.arequipa)),
    branch('ILO', 'Oficina Ilo', '0001', pe('Calle Callao 220', SITE_PLACES.ilo)),
  ],
  'COURIER-RAPIDO': [
    office('LOS-OLIVOS', 'Centro de distribución Los Olivos', pe('Av. Alfredo Mendiola 5200', SITE_PLACES.losOlivos)),
    branch('CALLAO', 'Punto de recojo Callao', '0001', pe('Av. Oscar Benavides 3020', SITE_PLACES.callao)),
  ],
  'IMPORTADORA-ORIENTE': [{ ...office('IQUITOS', 'Oficina Iquitos', pe('Calle Putumayo 520', SITE_PLACES.iquitos)), inactive: true }],
  'IMPORTADORA-ORIENTE-2': [{ ...office('IQUITOS', 'Oficina Iquitos', pe('Calle Putumayo 530', SITE_PLACES.iquitos)), closedAt: '2026-03-31T20:00:00.000+00:00' }],
  'ADUANAS-SUR-ANDINO': [
    office('AREQUIPA', 'Oficina Arequipa', pe('Calle San Francisco 215, oficina 3', SITE_PLACES.arequipa)),
    branch('TACNA', 'Oficina Tacna', '0001', pe('Av. Bolognesi 880', SITE_PLACES.tacna)),
  ],
  'ADUANAS-PUERTO-PAITA': [
    office('PAITA', 'Oficina Paita', pe('Av. Francisco Cuneo 140', SITE_PLACES.paita)),
    branch('PIURA', 'Oficina Piura', '0001', pe('Calle Lima 720, oficina 4', SITE_PLACES.piura)),
  ],
  'CARGA-GLOBAL-LIMA': [
    office('MIRAFLORES', 'Oficina principal Miraflores', pe('Av. José Pardo 610, piso 4', SITE_PLACES.miraflores)),
    branch('CALLAO', 'Oficina Callao', '0001', pe('Av. Argentina 4200', SITE_PLACES.callao)),
  ],
  'ENVIOS-INTERCONTINENTALES': [
    office('SAN-ISIDRO', 'Oficina principal San Isidro', pe('Av. República de Panamá 3055, piso 10', SITE_PLACES.sanIsidro)),
    branch('CALLAO', 'Oficina del aeropuerto', '0001', pe('Av. Elmer Faucett s/n, Zona de carga', SITE_PLACES.callao)),
    branch('MIAMI', 'Oficina Miami', null, abroad('US', 'NW 25th Street 8400, suite 300', ['Florida', 'Miami-Dade', 'Doral', '33122'])),
  ],
  'CISTERNAS-DEL-SUR': [
    office('CERRO-COLORADO', 'Base Cerro Colorado', pe('Variante de Uchumayo km 2', SITE_PLACES.cerroColorado)),
    branch('TACNA', 'Base Tacna', '0001', pe('Av. Industrial 2200', SITE_PLACES.tacna)),
  ],
  'LINEA-MARITIMA-ANDINA': [
    office('CALLAO', 'Oficina Callao', pe('Av. Contralmirante Mora 640', SITE_PLACES.callao)),
    branch('PAITA', 'Oficina Paita', '0001', pe('Av. Los Cocoteros 260', SITE_PLACES.paita)),
  ],
  'AGENCIAMIENTO-CALLAO': [
    office('CALLAO', 'Oficina Callao', pe('Av. Sáenz Peña 480, piso 2', SITE_PLACES.callao)),
    branch('CHIMBOTE', 'Oficina Chimbote', '0001', pe('Av. Aviación 345', SITE_PLACES.chimbote)),
  ],
  'COURIER-ANDINO-EXPRESS': [
    office('LIMA', 'Central Lima', pe('Jr. Cuzco 860', SITE_PLACES.lima)),
    { ...branch('HUANCAYO', 'Agencia Huancayo', '0001', pe('Calle Real 1120', SITE_PLACES.huancayo)), inactive: true },
  ],
  'DEPOSITO-ADUANERO-CALLAO': [
    office('CALLAO', 'Depósito principal Callao', pe('Av. Néstor Gambetta 3300', SITE_PLACES.callao)),
    plant('VENTANILLA', 'Almacén aduanero Ventanilla', '0001', pe('Av. Néstor Gambetta km 12', SITE_PLACES.ventanilla)),
  ],
  'CONFECCIONES-LA-VICTORIA': [
    { ...office('LA-VICTORIA', 'Taller La Victoria', pe('Jr. Antonio Bazo 780', SITE_PLACES.laVictoria)), inactive: true },
    { ...plant('GAMARRA', 'Planta de corte Gamarra', '0001', pe('Jr. Parinacochas 1120', SITE_PLACES.laVictoria)), closedAt: '2025-12-31T20:00:00.000+00:00' },
  ],
  'REFRIGERADOS-PAITA': [{ ...plant('PLANTA-PAITA', 'Planta frigorífica Paita', '0000', pe('Zona Industrial Paita s/n', SITE_PLACES.paita)), closedAt: '2025-08-31T22:00:00.000+00:00' }],
  'AUTOPARTES-DEL-CALLAO': [
    office('CALLAO', 'Almacén y oficina Callao', pe('Av. Argentina 2750', SITE_PLACES.callao)),
    branch('LOS-OLIVOS', 'Tienda Los Olivos', '0001', pe('Av. Naranjal 1450', SITE_PLACES.losOlivos)),
  ],
  'MONTACARGAS-PORTUARIOS': [
    office('CALLAO', 'Taller central Callao', pe('Av. Gambetta 2150', SITE_PLACES.callao)),
    branch('PAITA', 'Taller Paita', '0001', pe('Zona Industrial Paita s/n', SITE_PLACES.paita)),
  ],
  ELECTROIMPORT: [
    office('SURCO', 'Oficina principal Surco', pe('Av. Primavera 1850, piso 3', SITE_PLACES.surco)),
    branch('SAN-MARTIN', 'Almacén San Martín de Porres', '0001', pe('Av. Los Alisos 3100', SITE_PLACES.sanMartin)),
  ],
  'DEPOSITO-SANTA-ROSA': [
    office('CARABAYLLO', 'Depósito Carabayllo', pe('Av. Universitaria Norte km 22', SITE_PLACES.carabayllo)),
    branch('VENTANILLA', 'Depósito Ventanilla', '0001', pe('Av. Pedro Beltrán km 5', SITE_PLACES.ventanilla)),
  ],
};

/** Sedes del complemento; una organización que ya las tiene no se toca. */
function addSites(parties: readonly PartyRecord[]): void {
  Object.entries(SITE_COMPLEMENTS).forEach(([code, sites], index) => {
    const party = partyNamed(parties, code);
    if (party.establishments.length > 0) return;
    party.establishments.push(...sites.map((site, position) => establishmentRecord(site, mockUuid('e0000000', 5000 + index * 10 + position), MDM_OWNER)));
  });
}

/** Agentes de la semilla (aduanas, carga y marítimos): representan, por turnos, a las organizaciones sin relaciones. */
const AGENT_POOL = ['ADUANAS-CALLAO', 'CONTENEDORES-ANDES', 'AGENCIA-MARITIMA', 'ENVIOS-INTERCONTINENTALES', 'ADUANAS-SUR-ANDINO', 'CARGA-GLOBAL-LIMA', 'AGENCIAMIENTO-CALLAO'] as const;

/** Vigente con el reloj fijo de las pruebas y con el de hoy (pasado ≤ 2026-09-30, futuro ≥ 2026-12-01). */
function isCurrentRelationship(item: RelationshipRecord): boolean {
  return item.status === 'Active' && item.validFrom <= '2026-09-30' && (item.validTo === null || item.validTo >= '2026-12-01');
}

/**
 * Relaciones de quien no tiene ninguna vigente. Cada una recibe un agente vigente (la pestaña filtra «solo vigentes»
 * por defecto, así que no abre vacía); cada cuarta suma además uno anterior ya terminado y otra cuarta uno que empieza
 * en el futuro. Las archivadas y fusionadas solo conservan la relación terminada, y solo si no tenían ninguna.
 */
function complementRelationshipSpecs(parties: readonly PartyRecord[], existing: readonly RelationshipRecord[]): RelationshipSpec[] {
  const ends = (item: RelationshipRecord): readonly string[] => [item.fromPartyId, item.toPartyId];
  const related = new Set(existing.flatMap(ends));
  const current = new Set(existing.filter(isCurrentRelationship).flatMap(ends));
  const agents: readonly string[] = AGENT_POOL;
  const agentAt = (position: number): string => AGENT_POOL[position % AGENT_POOL.length] ?? AGENT_POOL[0];
  const represented = parties.filter((party) => {
    if (agents.includes(party.code)) return false;
    const retired = party.status === 'Archived' || party.status === 'Merged';
    return retired ? !related.has(party.id) : !current.has(party.id);
  });
  const specs: RelationshipSpec[] = [];
  const startOf = agentRoleStart(parties);
  represented.forEach((party, index) => {
    const retired = party.status === 'Archived' || party.status === 'Merged';
    const first = agentAt(index);
    const agent = { from: first, to: party.code, kind: 'AGENT_OF' } as const;
    const ended = { validTo: '2026-06-30', endedAt: '2026-06-30T20:00:00.000+00:00' } as const;
    specs.push({ ...agent, validFrom: latest(`2024-${String((index % 9) + 1).padStart(2, '0')}-01`, startOf(first)), ...(retired ? ended : {}) });
    if (retired) return;
    const earlier = agentAt(index + 1);
    if (index % 4 === 0) specs.push({ from: earlier, to: party.code, kind: 'AGENT_OF', validFrom: startOf(earlier), validTo: '2024-12-31', endedAt: '2024-12-31T20:00:00.000+00:00' });
    if (index % 4 === 1) specs.push({ from: agentCovering(parties, index + 2, '2026-12-01'), to: party.code, kind: 'AGENT_OF', validFrom: '2026-12-01' });
  });
  return specs;
}

const AGENT_ROLE_TYPES: readonly string[] = RELATIONSHIP_KINDS.find((kind) => kind.code === 'AGENT_OF')?.fromRoleTypeCodes ?? [];

const latest = (a: string, b: string): string => (a > b ? a : b);

/**
 * Inicio del primer rol de agente de cada organización del turno: la relación `AGENT_OF` empieza con él o después, como exige
 * mdm-api (`party_relationship.role_not_current`, G-790).
 */
function agentRoleStart(parties: readonly PartyRecord[]): (code: string) => string {
  return (code) =>
    partyNamed(parties, code)
      .roles.filter((role) => AGENT_ROLE_TYPES.includes(role.roleTypeCode))
      .map((role) => role.validFrom)
      .sort()[0] ?? '2024-03-01';
}

/** El primer agente del turno, desde `position`, con un rol de agente que cubre `date` (uno terminado antes no sirve). */
function agentCovering(parties: readonly PartyRecord[], position: number, date: string): string {
  for (let offset = 0; offset < AGENT_POOL.length; offset += 1) {
    const code = AGENT_POOL[(position + offset) % AGENT_POOL.length] ?? AGENT_POOL[0];
    const covers = partyNamed(parties, code).roles.some(
      (role) => AGENT_ROLE_TYPES.includes(role.roleTypeCode) && role.validFrom <= date && (role.validTo === null || role.validTo >= date),
    );
    if (covers) return code;
  }
  return AGENT_POOL[0];
}

/** Estados de la clave vigente de quien no tiene ninguna, por turnos; las archivadas y fusionadas quedan desvinculadas. */
const REFERENCE_CYCLE = ['Linked', 'Linked', 'PendingSync', 'SyncFailed', 'Linked'] as const;

/**
 * Claves externas de quien aún no tiene ninguna, todas del ERP en producción (lo único que el catálogo de sistemas
 * externos reconoce, para no llenar cada ficha de avisos «sin conciliar»): la vigente, en todos los estados; una
 * anterior ya desvinculada —así el historial muestra un hecho más— y, cada tres, la de su sede principal.
 */
function complementReferenceSpecs(parties: readonly PartyRecord[], existing: readonly ExternalReferenceRecord[]): ReferenceSpec[] {
  const covered = new Set(existing.map((item) => item.partyId));
  const specs: ReferenceSpec[] = [];
  const pad = (value: number): string => String(value).padStart(2, '0');
  parties
    .filter((party) => !covered.has(party.id))
    .forEach((party, index) => {
      const retired = party.status === 'Archived' || party.status === 'Merged';
      const status = retired ? 'Unlinked' : (REFERENCE_CYCLE[index % REFERENCE_CYCLE.length] ?? 'Linked');
      const erp = { party: party.code, system: 'ERP', instance: 'PROD' } as const;
      specs.push({
        ...erp,
        objectType: 'COMPANY',
        key: String(3100 + index),
        status,
        lastSyncedVersion: status === 'PendingSync' ? null : status === 'Linked' ? party.version : Math.max(1, party.version - 1),
        ...(status === 'SyncFailed' || status === 'Unlinked' ? { changedAt: `2026-09-${pad(10 + (index % 18))}T15:00:00.000+00:00` } : {}),
      });
      specs.push({
        ...erp,
        objectType: 'COMPANY',
        key: String(3900 + index),
        status: 'Unlinked',
        lastSyncedVersion: 1,
        changedAt: `2025-${pad((index % 9) + 1)}-${pad(10 + (index % 18))}T15:00:00.000+00:00`,
      });
      const principal = party.establishments.find((site) => site.isPrincipal);
      if (principal !== undefined && index % 3 === 0) {
        specs.push({ ...erp, establishment: principal.code, objectType: 'ESTABLISHMENT', key: `${3100 + index}-01`, status: 'Linked', lastSyncedVersion: party.version });
      }
    });
  return specs;
}

/** Lugar del ubigeo en el catálogo geográfico del mock; la semilla es estática, así que un ubigeo inexistente falla al cargar. */
function placeIdOf(ubigeo: string): string {
  const place = catalog().byCode.get(ubigeo);
  if (place === undefined) throw new Error(`Semilla de MDM: no existe el ubigeo ${ubigeo}`);
  return place.id;
}

/** Ubicación propia de cada organización (D-1057), sin líneas de dirección: la de `DEMO_LOCATIONS`, igual que en `mdm-api`. */
function assignLocations(parties: readonly PartyRecord[]): void {
  for (const party of parties) {
    const entry = DEMO_LOCATIONS.get(party.code);
    party.location = entry === undefined || entry === null ? null : { countryCode: entry[0], placeId: entry[1] === null ? null : placeIdOf(entry[1]) };
  }
}

function withLocations(parties: PartyRecord[]): PartyRecord[] {
  assignLocations(parties);
  return parties;
}

/** Datos nuevos en cada llamada: cada almacén muta los suyos sin afectar a otro. */
export function createSeed(): SeedData {
  const parties = [organizacion(), ...PARTIES.map(toRecord), ...EXAMPLE_PARTIES.map(exampleRecord)];
  enrich(parties);
  addSites(parties);
  addBusinessPartnerExamples(parties);
  const baseRelationships = [...relationships(parties), ...exampleRelationships(parties)];
  const baseReferences = [...externalReferences(), ...exampleReferences(parties)];
  return {
    // Las instituciones portuarias (PROP-MDM-008 §7) van tras los complementos: no reciben relaciones ni claves externas
    // inventadas (tres son empresas reales) y no mueven los turnos de las demás.
    // NAVIERA-AUSTRAL (PROP-MDM-009 §10) va al final por lo mismo: no mueve ningún turno.
    parties: withLocations([...parties, ...createPortInstitutionParties(), ...createVesselProductParties()]),
    // Desde 201: el 200 era la relación de grupo del complemento, retirada con la enmienda de D-962; así los ids no se mueven.
    relationships: [...baseRelationships, ...exampleRelationships(parties, complementRelationshipSpecs(parties, baseRelationships), 201)],
    externalReferences: [...baseReferences, ...exampleReferences(parties, complementReferenceSpecs(parties, baseReferences), 200)],
    geography: createGeoSeed(),
  };
}

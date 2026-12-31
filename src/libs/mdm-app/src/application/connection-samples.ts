import { queryOptions } from '@tanstack/react-query';
import { EMPTY_PLACE_QUERY, MAX_PAGE_SIZE, type MdmGateway, type PartyQuery, type PartySummary } from '@mdm/contracts';
import { CATALOG, type Entity } from '../domain/connection-catalog.ts';
import { datasetFields, hasOrganizationData, projectRecord, type ConnectionDraft, type EntitySample, type SourceRecord } from '../domain/data-connection.ts';

/** Los socios de negocio del tenant que ofrece el filtro y de las que sale la muestra de la prueba. */
export const DATASET_PARTIES: PartyQuery = {
  search: null,
  roleTypeCode: null,
  roleTypeCodes: [],
  asOf: null,
  status: null,
  type: 'ORGANIZATION',
  identifier: null,
  sortBy: 'code',
  sortOrder: 'asc',
  page: 1,
  pageSize: 50,
};

const SAMPLE_SIZE = 3;
/** Cuántas organizaciones se miran a la vez para encontrar registros suyos. */
const PARTY_BATCH = 10;

interface Versioned {
  readonly version: number;
}
type Items<T> = Promise<{ readonly items: readonly T[] }>;
/** `size`: cuántos registros se leen de cada lista. */
type PartySource = (gateway: MdmGateway, party: PartySummary, size: number) => Promise<readonly SourceRecord[]>;
/** `countryCode`: las búsquedas de MDM piden al menos un filtro (ADR-0283), así que la muestra de lugares, puertos y naves es la de un país. */
type CatalogSource = (gateway: MdmGateway, size: number, countryCode: string) => Promise<readonly SourceRecord[]>;

const record = (id: string, version: number, values: object): SourceRecord => ({ id, version, values });
const byId = (item: Versioned & { readonly id: string }): SourceRecord => record(item.id, item.version, item);
const byCode = (item: Versioned & { readonly code: string }): SourceRecord => record(item.code, item.version, item);
/** Los tributos se numeran por país: su clave son los dos códigos. */
const byCountryCode = (item: Versioned & { readonly countryCode: string; readonly code: string }): SourceRecord => record(`${item.countryCode}:${item.code}`, item.version, item);
/** Estos dos catálogos son fijos, sin mantenimiento ni versión: la suya no cambia nunca. */
const fixed = (item: { readonly code: string }): SourceRecord => record(item.code, 1, item);

async function firstOf<T>(list: Items<T>, size: number, toRecord: (item: T) => SourceRecord | Promise<SourceRecord>): Promise<readonly SourceRecord[]> {
  const { items } = await list;
  return Promise.all(items.slice(0, size).map(async (item) => toRecord(item)));
}

const ALL = { includeInactive: true } as const;
const firstPage = (limit: number) => ({ limit, cursor: null });

/** Entidades cuyos registros son de un socio de negocio: se leen de cada uno, así el filtro de socios las acota. */
const PARTY_SOURCES: Readonly<Partial<Record<Entity, PartySource>>> = {
  businessPartner: async (gateway, { id, primaryIdentifier, currentRoleTypeCodes }) => {
    const party = await gateway.getParty(id);
    return [record(id, party.version, { ...party, primaryIdentifier, currentRoleTypeCodes })];
  },
  // La sede y el lugar de llenado no tienen versión propia: cambian con la de su organización.
  site: async (gateway, { id }) => {
    const party = await gateway.getParty(id);
    return party.establishments.map((site) => record(site.id, party.version, site));
  },
  fillingSite: async (gateway, party, size) => {
    const { items } = await gateway.searchFillingSites({ partyId: party.id, code: null, establishmentId: null, status: null, ...firstPage(size) });
    return items.map((item) => record(item.id, party.version, item));
  },
  relationship: (gateway, party, size) => firstOf(gateway.listRelationships({ partyId: party.id, kindCode: null, currentOnly: false, page: 1, pageSize: size }), size, byId),
  businessUnitAssignment: (gateway, party, size) =>
    firstOf(
      gateway.searchBusinessUnitAssignments({ partyId: party.id, businessUnitCode: null, systemCode: null, systemInstanceCode: null, status: null, effectiveOnly: false, asOf: null, ...firstPage(size) }), size,
      (item) => record(item.id, item.partyVersion, item),
    ),
  externalReference: (gateway, party, size) =>
    firstOf(gateway.listExternalReferences({ partyId: party.id, mdmObject: null, externalKey: null, syncStatus: null, page: 1, pageSize: size }), size, byId),
  serviceAssignment: (gateway, party, size) =>
    firstOf(
      gateway.searchServiceUsageAssignments({ partyId: party.id, businessUnitCode: null, establishmentId: null, usageKind: null, status: null, asOf: null, ...firstPage(size) }), size,
      (item) => record(item.id, item.serviceVersion, item),
    ),
};

/** La vista de un rol: el mismo socio de negocio, con su mismo identificador, y la vigencia de ese rol. */
const roleSource =
  (role: string): PartySource =>
  async (gateway, { id, primaryIdentifier }) => {
    const party = await gateway.getParty(id);
    const current = party.roles.find(({ roleTypeCode, isCurrent }) => isCurrent && roleTypeCode === role);
    return current === undefined ? [] : [record(id, party.version, { ...party, primaryIdentifier, roleValidFrom: current.validFrom, roleValidTo: current.validTo })];
  };

/** Las demás: del tenant entero. Donde la lista viene resumida, se lee la ficha para probar con todos sus campos. */
const CATALOG_SOURCES: Readonly<Partial<Record<Entity, CatalogSource>>> = {
  country: (gateway, size) =>
    firstOf(gateway.listCountries({ search: null, status: null }), size, async ({ alpha2 }) => {
      const country = await gateway.getCountry(alpha2);
      return record(country.placeId, country.version, country);
    }),
  place: (gateway, size, countryCode) => firstOf(gateway.searchPlaces({ ...EMPTY_PLACE_QUERY, countryCode, pageSize: size }), size, async ({ id }) => byId(await gateway.getPlace(id))),
  port: (gateway, size, countryCode) =>
    firstOf(
      gateway.searchTradeLocations({ countryCode, unLocode: null, name: null, functions: [], uneceStatus: null, usableInTradeDocuments: null, origin: null, includeSites: false, asOf: null, ...firstPage(size) }), size,
      byId,
    ),
  correspondence: (gateway, size) => firstOf(gateway.listCorrespondences({ scheme: null, value: null, kind: null, currentOnly: false, page: 1, pageSize: size }), size, byId),
  countrySettings: (gateway, size) => firstOf(gateway.listCountrySettings(), size, (item) => record(item.countryCode, item.version, item)),
  currency: (gateway, size) => firstOf(gateway.listCurrencies(ALL), size, byCode),
  codeScheme: (gateway, size) => firstOf(gateway.listCodeSchemes({ countryCode: null, appliesTo: null, ...ALL }), size, byCode),
  source: (gateway, size) => firstOf(gateway.listSources(), size, byCode),

  operationType: (gateway, size) => firstOf(gateway.listOperationTypes({ ...ALL, asOf: null }), size, byCode),
  operationRegime: (gateway, size) => firstOf(gateway.listOperationRegimes({ ...ALL, countryCode: null }), size, byCode),
  containerType: (gateway, size) => firstOf(gateway.listContainerTypes(ALL), size, byCode),
  containerSize: (gateway, size) => firstOf(gateway.listContainerSizes(ALL), size, byCode),
  containerTechnology: (gateway, size) => firstOf(gateway.listContainerTechnologies(ALL), size, byCode),
  dangerousGoodsClass: (gateway, size) => firstOf(gateway.listDangerousGoodsClasses(ALL), size, byCode),
  dangerousGoodsDivision: (gateway, size) => firstOf(gateway.listDangerousGoodsDivisions({ ...ALL, classCode: null }), size, byCode),
  productType: (gateway, size) => firstOf(gateway.listProductTypes(ALL), size, byCode),
  shipmentType: (gateway, size) => firstOf(gateway.listShipmentTypes(ALL), size, byCode),
  portInstitution: (gateway, size) =>
    firstOf(gateway.listPortInstitutions({ search: null, unLocode: null, institutionPartyId: null, status: 'active', ...firstPage(size) }), size, async ({ code }) => byCode(await gateway.getPortInstitution(code))),
  vessel: (gateway, size, countryCode) =>
    firstOf(gateway.listVessels({ search: null, imoNumber: null, shippingLinePartyId: null, flagCountryCode: countryCode, shippingLineEligibility: null, status: 'active', ...firstPage(size) }), size, async ({ vesselId }) => {
      const vessel = await gateway.getVessel(vesselId);
      return record(vesselId, vessel.version, vessel);
    }),
  // Un producto tiene varios tipos: puede venir en más de una lista.
  product: async (gateway, size) => {
    const types = await gateway.listProductTypes(ALL);
    const lists = types.items.map(({ code }) =>
      gateway.listProducts({ search: null, productTypeCode: code, withoutProductTypes: null, hsCode: null, dangerousGoodsDivisionCode: null, status: 'active', ...firstPage(size) }),
    );
    const ids = new Set((await Promise.all(lists)).flatMap(({ items }) => items.map(({ productId }) => productId)));
    const products = await Promise.all([...ids].slice(0, size).map((id) => gateway.getProduct(id)));
    return products.map((product) => record(product.productId, product.version, product));
  },

  service: (gateway, size) =>
    firstOf(
      gateway.listServices({
        search: null,
        usageKind: null,
        usableOnly: false,
        status: 'Active',
        activationPending: null,
        categoryCode: null,
        unitOfMeasureCode: null,
        isIntegratedLogisticsService: null,
        includeTaxTreatments: false,
        sortBy: 'code',
        sortOrder: 'asc',
        page: 1,
        pageSize: size,
      }), size,
      async ({ id }) => byId(await gateway.getService(id)),
    ),
  serviceCategory: (gateway, size) => firstOf(gateway.listServiceCategories(ALL), size, byCode),
  unitOfMeasure: (gateway, size) => firstOf(gateway.listUnitsOfMeasure(ALL), size, byCode),
  taxAffectationType: (gateway, size) => firstOf(gateway.listTaxAffectationTypes({ ...ALL, countryCode: null }), size, byCountryCode),
  detractionCode: (gateway, size) => firstOf(gateway.listDetractionCodes({ ...ALL, countryCode: null }), size, byCountryCode),
  additionalDataProfile: (gateway, size) => firstOf(gateway.listAdditionalDataProfiles(ALL), size, byCode),

  roleType: (gateway, size) => firstOf(gateway.listRoleTypes({ ...ALL, partyType: null }), size, byCode),
  relationshipKind: (gateway, size) => firstOf(gateway.listRelationshipKinds(), size, byCode),
  identifierScheme: (gateway, size) => firstOf(gateway.listIdentifierSchemes({ ...ALL, countryCode: null, partyType: null }), size, byCode),
  contactType: (gateway, size) => firstOf(gateway.listContactTypes(ALL), size, byCode),
  businessUnit: (gateway, size) => firstOf(gateway.listBusinessUnits(ALL), size, byCode),
  externalSystem: (gateway, size) => firstOf(gateway.listExternalSystems(ALL), size, byCode),
  establishmentKind: (gateway, size) => firstOf(gateway.listEstablishmentKinds(), size, fixed),
  fillingSiteKind: (gateway, size) => firstOf(gateway.listFillingSiteKinds(), size, fixed),
};

/** Recorre las organizaciones por tandas hasta juntar la muestra. */
async function fromParties(gateway: MdmGateway, { parties, size }: { readonly parties: readonly PartySummary[]; readonly size: number }, source: PartySource): Promise<readonly SourceRecord[]> {
  const found: SourceRecord[] = [];
  for (let start = 0; start < parties.length && found.length < size; start += PARTY_BATCH) {
    // Una tanda solo se pide si las anteriores no bastaron.
    const batch = await Promise.all(parties.slice(start, start + PARTY_BATCH).map((party) => source(gateway, party, Math.min(size, MAX_PAGE_SIZE))));
    found.push(...batch.flat());
  }
  // Una relación sale en las dos organizaciones que une: cuenta una vez.
  return [...new Map(found.map((item) => [item.id, item])).values()].slice(0, size);
}

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
/** Solo para la muestra: el espacio de nombres de verdad lo fija MDM para cada catálogo. */
const SAMPLE_NAMESPACE = 'prototype.mdm.example';

/**
 * El identificador que viaja es siempre un UUID, que es lo que referencia toda proyección (`Parent<Entidad>MdmId`). Los catálogos que el
 * contrato aún identifica por su código reciben uno que sale de él, siempre el mismo.
 */
async function uidOf(entity: Entity, id: string): Promise<string> {
  if (UUID.test(id)) return id;
  const name = new TextEncoder().encode(`${SAMPLE_NAMESPACE}/${entity}/${id}`);
  const digest = [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', name))].slice(0, 16);
  // Versión 8 (RFC 9562): un UUID con contenido propio.
  const hex = digest.map((byte, index) => (index === 6 ? (byte % 16) + 0x80 : index === 8 ? (byte % 64) + 0x80 : byte).toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

async function visibleParties(gateway: MdmGateway, draft: ConnectionDraft, roleTypeCode: string | null = null): Promise<readonly PartySummary[]> {
  if (!hasOrganizationData(draft)) return [];
  const first = await gateway.listParties({ ...DATASET_PARTIES, roleTypeCode, pageSize: MAX_PAGE_SIZE });
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) => gateway.listParties({ ...DATASET_PARTIES, roleTypeCode, pageSize: MAX_PAGE_SIZE, page: index + 2 })));
  const items = [first, ...rest].flatMap((page) => page.items);
  const chosen = new Set(draft.organizations.map(({ id }) => id));
  return draft.onlySome ? items.filter(({ id }) => chosen.has(id)) : items;
}

export interface SampleOptions {
  /** País de los lugares, puertos y naves de la muestra: el del tenant. */
  readonly countryCode: string;
  readonly size?: number;
}

/**
 * La muestra de cada entidad visible, leída de MDM con la sesión de quien prueba: el servidor la acota a su tenant, como cualquier lectura.
 * `size` dice cuántos registros de cada una; por omisión, los de una prueba. Sin tope (`Infinity`), de cada lista se lee su página mayor.
 */
export async function readDataset(gateway: MdmGateway, draft: ConnectionDraft, { countryCode, size = SAMPLE_SIZE }: SampleOptions): Promise<readonly EntitySample[]> {
  const partners = visibleParties(gateway, draft);
  const recordsOf = async (entity: Entity): Promise<readonly SourceRecord[]> => {
    const { role } = CATALOG[entity];
    if (role !== null) return fromParties(gateway, { parties: await visibleParties(gateway, draft, role), size }, roleSource(role));
    const partySource = PARTY_SOURCES[entity];
    return partySource === undefined ? ((await CATALOG_SOURCES[entity]?.(gateway, Math.min(size, MAX_PAGE_SIZE), countryCode)) ?? []) : fromParties(gateway, { parties: await partners, size }, partySource);
  };
  return Promise.all(
    draft.datasets.map(async (dataset) => {
      const { entity } = dataset;
      const fields = datasetFields(dataset);
      return { entity, records: await Promise.all((await recordsOf(entity)).map(async (item) => projectRecord({ ...item, id: await uidOf(entity, item.id) }, fields))) };
    }),
  );
}

/**
 * La muestra de una entidad con todos sus campos, para la vista previa: al elegir o quitar un campo no hay que volver a leer. Mientras no
 * se haya elegido ningún socio de negocio, enseña los del tenant.
 */
export function sampleQuery(gateway: MdmGateway, { role, countryCode }: { readonly role: string; readonly countryCode: string }, draft: ConnectionDraft, entity: Entity) {
  const onlySome = draft.onlySome && draft.organizations.length > 0;
  return queryOptions({
    queryKey: ['mdm', role, 'connection-sample', countryCode, entity, onlySome ? draft.organizations.map(({ id }) => id) : null],
    queryFn: async () => (await readDataset(gateway, { ...draft, onlySome, datasets: [{ entity, allFields: true, fields: [] }] }, { countryCode }))[0]?.records ?? [],
  });
}

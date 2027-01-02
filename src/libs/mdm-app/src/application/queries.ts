import { MAX_PAGE_SIZE, problemFrom, type BusinessUnitAssignmentQuery, type BusinessUnitStatusFilter, type ContactStatusFilter, type EstablishmentStatusFilter, type FillingSiteStatusFilter, type ExternalKeyFilter, type MdmGateway, type MdmRole, type PartyQuery } from '@mdm/contracts';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';

/**
 * Estado de servidor de MDM: lo gestiona TanStack Query, no el estado de UI (D-024). Las claves incluyen el rol
 * porque la caché de un perfil no debe servirse a otro.
 */
/** Raíz de las consultas del catálogo de tipos de rol: se invalida entera tras escribir en él (C-05 a C-08). */
export const ROLE_TYPES_KEY = ['mdm', 'catalogs', 'role-types'] as const;

/** C-04: su regla de roles cambia con C-24 (0.21.0); se invalida tras escribirla. */
export const RELATIONSHIP_KINDS_KEY = ['mdm', 'catalogs', 'relationship-kinds'] as const;

/** Los tipos que se ofrecen al asignar un rol: solo los activos (D-046). */
export function assignableRoleTypes<T extends { readonly isActive: boolean }>(types: readonly T[]): readonly T[] {
  return types.filter((type) => type.isActive);
}

const OWN_COMPANIES: PartyQuery = {
  search: null,
  roleTypeCode: 'INTERNAL_COMPANY',
  roleTypeCodes: [],
  asOf: null,
  status: null,
  type: 'ORGANIZATION',
  identifier: null,
  sortBy: 'legalName',
  sortOrder: 'asc',
  page: 1,
  pageSize: MAX_PAGE_SIZE,
};

/** Raíz de las consultas del catálogo de sistemas externos: se invalida entera tras escribir en él (C-10 a C-13). */
export const EXTERNAL_SYSTEMS_KEY = ['mdm', 'catalogs', 'external-systems'] as const;

/** Raíz de las consultas del catálogo de esquemas de identificador: se invalida entera tras escribir en él (C-14 a C-17). */
export const IDENTIFIER_SCHEMES_KEY = ['mdm', 'catalogs', 'identifier-schemes'] as const;

/** Raíz de las consultas del catálogo de tipos de contacto: se invalida entera tras escribir en él (C-20 a C-23). */
export const CONTACT_TYPES_KEY = ['mdm', 'catalogs', 'contact-types'] as const;

/** Raíz de las consultas del catálogo de unidades de negocio: se invalida entera tras escribir en él (C-28 a C-31). */
export const BUSINESS_UNITS_KEY = ['mdm', 'catalogs', 'business-units'] as const;

/** Un establecimiento de una organización: la ruta de sus lugares de llenado. */
export interface EstablishmentRef {
  readonly partyId: string;
  readonly establishmentId: string;
}

export const mdmQueries = {
  parties: (gateway: MdmGateway, role: MdmRole, query: PartyQuery) =>
    queryOptions({
      queryKey: ['mdm', role, 'parties', query],
      queryFn: ({ signal }) => gateway.listParties(query, { signal }),
      // Mientras llega la página nueva se conserva la anterior: la búsqueda sigue activa y la tabla no salta.
      placeholderData: keepPreviousData,
    }),
  party: (gateway: MdmGateway, role: MdmRole, partyId: string) =>
    queryOptions({
      queryKey: ['mdm', role, 'party', partyId],
      queryFn: ({ signal }) => gateway.getParty(partyId, { signal }),
    }),
  /**
   * P-16 con el filtro de la sección (`null` es «Todos»). La clave cuelga de la de la ficha: al refrescarla tras una
   * escritura (`PartyCache.afterWrite`) también se refrescan los establecimientos.
   */
  establishments: (gateway: MdmGateway, role: MdmRole, partyId: string, status: EstablishmentStatusFilter | null) =>
    queryOptions({
      queryKey: ['mdm', role, 'party', partyId, 'establishments', status ?? 'all'],
      queryFn: ({ signal }) => gateway.listEstablishments(partyId, status, { signal }),
    }),
  /**
   * P-26 (0.20.0, `party.read_contact`): contactos de la organización con el filtro de la pestaña (`null` es «Todos»). Se
   * cargan al abrir la pestaña; la clave cuelga de la de la ficha, así que una escritura (`PartyCache.afterWrite`) la refresca.
   */
  contacts: (gateway: MdmGateway, role: MdmRole, partyId: string, status: ContactStatusFilter | null) =>
    queryOptions({
      queryKey: ['mdm', role, 'party', partyId, 'contacts', status ?? 'all'],
      queryFn: ({ signal }) => gateway.listContacts(partyId, { status, contactTypeCode: null }, { signal }),
    }),
  /**
   * F-01 (PROP-MDM-005, `party.read`): lugares de llenado del establecimiento con sus zonas, con el filtro de la pestaña
   * (`null` es «Todos»). La clave cuelga de la de la ficha: una escritura (`PartyCache.afterWrite`) la refresca, también
   * tras cerrar el establecimiento, que cierra sus lugares (`INV-PTY-22`).
   */
  fillingSites: (gateway: MdmGateway, role: MdmRole, { partyId, establishmentId }: EstablishmentRef, status: FillingSiteStatusFilter | null) =>
    queryOptions({
      queryKey: ['mdm', role, 'party', partyId, 'filling-sites', establishmentId, status ?? 'all'],
      queryFn: ({ signal }) => gateway.listFillingSites(partyId, establishmentId, status, { signal }),
    }),
  /**
   * BU-01 (PROP-MDM-006, `party.read`): unidades de negocio de la empresa con el filtro de la pestaña. La clave cuelga de la de
   * la ficha: una escritura (`PartyCache.afterWrite`), también la de P-15 que las termina en cascada, la refresca.
   */
  partyBusinessUnits: (gateway: MdmGateway, role: MdmRole, partyId: string, status: BusinessUnitStatusFilter) =>
    queryOptions({
      queryKey: ['mdm', role, 'party', partyId, 'business-units', status],
      queryFn: ({ signal }) => gateway.listPartyBusinessUnits(partyId, { status, asOf: null }, { signal }),
    }),
  /** BU-06: consulta transversal por unidad o por sistema, con su filtro mínimo (ADR-0283). */
  businessUnitAssignments: (gateway: MdmGateway, role: MdmRole, query: BusinessUnitAssignmentQuery) =>
    queryOptions({
      queryKey: ['mdm', role, 'business-unit-assignments', query],
      queryFn: ({ signal }) => gateway.searchBusinessUnitAssignments(query, { signal }),
    }),
  /** BU-06 por la unidad, para quien asocia un servicio y quizá no ve organizaciones (D-133). Cuelga de la misma clave. */
  associableCompanies: (gateway: MdmGateway, role: MdmRole, businessUnitCode: string) =>
    queryOptions({
      queryKey: ['mdm', role, 'business-unit-assignments', 'associable', businessUnitCode],
      queryFn: ({ signal }) => gateway.listAssociableCompanies(businessUnitCode, { signal }),
    }),
  /** C-27 con las desactivadas: hacen falta para nombrar las asignaciones que las conservan; se ofrecen solo las activas. */
  businessUnits: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...BUSINESS_UNITS_KEY, 'with-inactive'],
      queryFn: ({ signal }) => gateway.listBusinessUnits({ includeInactive: true }, { signal }),
      staleTime: 60_000,
    }),
  /** C-27 completo para P-MDM-10 «Unidades de negocio»: siempre fresco al entrar. */
  businessUnitCatalog: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...BUSINESS_UNITS_KEY, 'catalog'],
      queryFn: ({ signal }) => gateway.listBusinessUnits({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** X-01 de un establecimiento: cuántas referencias vinculadas tiene (prerrequisito de D-MDM-09). */
  establishmentReferences: (gateway: MdmGateway, role: MdmRole, partyId: string, establishmentId: string) =>
    queryOptions({
      queryKey: ['mdm', role, 'party', partyId, 'external-references', establishmentId],
      queryFn: ({ signal }) =>
        gateway.listExternalReferences(
          { partyId: null, mdmObject: { type: 'ESTABLISHMENT', id: establishmentId }, externalKey: null, syncStatus: null, page: 1, pageSize: MAX_PAGE_SIZE },
          { signal },
        ),
    }),
  /**
   * R-01 de una organización, en cualquiera de los dos extremos. Se carga al abrir la pestaña (UX-MDM-001 §5.4). La
   * clave cuelga de la de la ficha. Una página de 100 (el máximo del contrato): si hay más, la sección lo dice.
   */
  relationships: (gateway: MdmGateway, role: MdmRole, partyId: string, currentOnly: boolean) =>
    queryOptions({
      queryKey: ['mdm', role, 'party', partyId, 'relationships', currentOnly ? 'current' : 'all'],
      queryFn: ({ signal }) => gateway.listRelationships({ partyId, kindCode: null, currentOnly, page: 1, pageSize: MAX_PAGE_SIZE }, { signal }),
    }),
  /**
   * X-01 de una organización: las suyas y las de sus establecimientos (`partyId` es la dueña). La pestaña
   * Referencias externas y el detalle de cada establecimiento leen de esta misma consulta. Con `onlyUnreconciled`
   * (G-763) el servidor deja solo las sin conciliar con el catálogo.
   */
  partyReferences: (gateway: MdmGateway, role: MdmRole, partyId: string, onlyUnreconciled = false) =>
    queryOptions({
      queryKey: ['mdm', role, 'party', partyId, 'external-references', onlyUnreconciled ? 'unreconciled' : 'all'],
      queryFn: ({ signal }) =>
        gateway.listExternalReferences(
          { partyId, mdmObject: null, externalKey: null, syncStatus: null, ...(onlyUnreconciled ? { reconciled: false } : {}), page: 1, pageSize: MAX_PAGE_SIZE },
          { signal },
        ),
    }),
  /** X-01 por la clave completa: a qué objeto está vinculada (tras `external_reference.key_duplicate`). */
  referenceByKey: (gateway: MdmGateway, role: MdmRole, key: ExternalKeyFilter) =>
    queryOptions({
      queryKey: ['mdm', role, 'external-reference-key', key],
      queryFn: ({ signal }) => gateway.listExternalReferences({ partyId: null, mdmObject: null, externalKey: key, syncStatus: null, page: 1, pageSize: 1 }, { signal }),
      staleTime: 0,
    }),
  /**
   * P-01 del buscador de D-MDM-06 (SU-MDM-08): por texto (código o nombres) o, si son solo dígitos, por RUC. Sin
   * `status`, el servidor excluye las archivadas y fusionadas; la búsqueda por identificador las incluye y se filtran
   * en la presentación.
   */
  partySearch: (gateway: MdmGateway, role: MdmRole, text: string, filter: PartySearchFilter = NO_ROLE_FILTER) =>
    queryOptions({
      queryKey: ['mdm', role, 'party-search', text, filter.roleTypeCodes, filter.asOf],
      queryFn: ({ signal }) => gateway.listParties(partySearchQuery(text, filter), { signal }),
      staleTime: 30_000,
    }),
  relationshipKinds: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: RELATIONSHIP_KINDS_KEY,
      queryFn: ({ signal }) => gateway.listRelationshipKinds({ signal }),
      staleTime: 5 * 60_000,
    }),
  /**
   * C-02 de organización, con los desactivados: hacen falta para nombrar los roles existentes de un tipo desactivado
   * (D-046). Lo que se ofrece para asignar se filtra a los activos (`assignableRoleTypes`).
   */
  roleTypes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...ROLE_TYPES_KEY, 'organization'],
      queryFn: ({ signal }) => gateway.listRoleTypes({ partyType: 'ORGANIZATION', includeInactive: true }, { signal }),
      staleTime: 5 * 60_000,
    }),
  /** C-02 completo para P-MDM-04 (D-046): todos los tipos de parte y estados, siempre fresco al entrar. */
  roleTypeCatalog: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...ROLE_TYPES_KEY, 'all'],
      queryFn: ({ signal }) => gateway.listRoleTypes({ partyType: null, includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /**
   * C-09 completo, con los desactivados: el selector de «Vincular referencia» ofrece solo los activos, pero la
   * conciliación y los nombres necesitan todos (G-564).
   */
  externalSystems: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...EXTERNAL_SYSTEMS_KEY, 'all'],
      queryFn: ({ signal }) => gateway.listExternalSystems({ includeInactive: true }, { signal }),
      staleTime: 60_000,
    }),
  /** C-09 para la pantalla de administración: siempre fresco al entrar. */
  externalSystemCatalog: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...EXTERNAL_SYSTEMS_KEY, 'catalog'],
      queryFn: ({ signal }) => gateway.listExternalSystems({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** C-01 de organización, solo los activos: los países y tipos de documento que se ofrecen en altas (0.7.0). */
  identifierSchemes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...IDENTIFIER_SCHEMES_KEY, 'organization'],
      queryFn: ({ signal }) => gateway.listIdentifierSchemes({ countryCode: null, partyType: 'ORGANIZATION', includeInactive: false }, { signal }),
      staleTime: 60_000,
    }),
  /**
   * C-01 con los desactivados: hace falta para nombrar los identificadores ya registrados de un esquema desactivado
   * y para buscar por ellos. Lo que se ofrece para registrar se filtra a los activos (`identifierSchemes`).
   */
  identifierSchemeNames: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...IDENTIFIER_SCHEMES_KEY, 'organization', 'with-inactive'],
      queryFn: ({ signal }) => gateway.listIdentifierSchemes({ countryCode: null, partyType: 'ORGANIZATION', includeInactive: true }, { signal }),
      staleTime: 60_000,
    }),
  /** C-01 completo para P-MDM-06: todos los países, tipos de parte y estados, siempre fresco al entrar. */
  identifierSchemeCatalog: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...IDENTIFIER_SCHEMES_KEY, 'catalog'],
      queryFn: ({ signal }) => gateway.listIdentifierSchemes({ countryCode: null, partyType: null, includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** C-19 con los desactivados: hacen falta para nombrar los contactos de un tipo desactivado; se ofrecen solo los activos. */
  contactTypes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...CONTACT_TYPES_KEY, 'with-inactive'],
      queryFn: ({ signal }) => gateway.listContactTypes({ includeInactive: true }, { signal }),
      staleTime: 60_000,
    }),
  /** C-19 completo para P-MDM-09 «Tipos de contacto»: siempre fresco al entrar. */
  contactTypeCatalog: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...CONTACT_TYPES_KEY, 'catalog'],
      queryFn: ({ signal }) => gateway.listContactTypes({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** CO-01: países de Geografía, con su nombre en español. Misma clave que la pantalla de Geografía: una escritura allí la invalida. */
  countries: (gateway: MdmGateway, role: MdmRole) =>
    queryOptions({
      queryKey: ['mdm', role, 'geo', 'countries'],
      queryFn: ({ signal }) => gateway.listCountries({ search: null, status: null }, { signal }),
    }),
  /**
   * Esquemas de clasificación (C-37, D-074). `null` si el servidor es anterior a 0.33.0 (`404`): entonces la interfaz no ofrece
   * lo que llegó con esa versión (clasificar, empresa del rol, propósito de la sede y naturaleza del tipo de rol).
   */
  classificationSchemes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'classification-schemes'],
      queryFn: async ({ signal }) => {
        try {
          return (await gateway.listClassificationSchemes({ signal })).items;
        } catch (error) {
          if (problemFrom(error)?.status === 404) return null;
          throw error;
        }
      },
      staleTime: 5 * 60_000,
    }),
  /** Empresas del grupo: las organizaciones con `INTERNAL_COMPANY` vigente, para elegir la del rol (D-074). */
  ownCompanies: (gateway: MdmGateway, role: MdmRole) =>
    queryOptions({
      queryKey: ['mdm', role, 'parties', 'own-companies'],
      queryFn: ({ signal }) => gateway.listParties(OWN_COMPANIES, { signal }),
      staleTime: 60_000,
    }),
  establishmentKinds: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'establishment-kinds'],
      queryFn: ({ signal }) => gateway.listEstablishmentKinds({ signal }),
      staleTime: 5 * 60_000,
    }),
  /** Tipos de lugar de llenado (catálogo de solo lectura, DA-08). */
  fillingSiteKinds: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'filling-site-kinds'],
      queryFn: ({ signal }) => gateway.listFillingSiteKinds({ signal }),
      staleTime: 5 * 60_000,
    }),
};

/** Resultados del buscador: pocos, los más parecidos por código. */
const SEARCH_PAGE_SIZE = 8;

/**
 * Filtro por rol del buscador (P-01, `roleTypeCode` repetible y `asOf`): con roles, solo las organizaciones que tienen
 * alguno vigente en `asOf`. Lo usa «Otra organización» de D-MDM-06 cuando el tipo de relación fija roles (G-790).
 */
export interface PartySearchFilter {
  readonly roleTypeCodes: readonly string[];
  readonly asOf: string | null;
}

export const NO_ROLE_FILTER: PartySearchFilter = { roleTypeCodes: [], asOf: null };

export function partySearchQuery(text: string, filter: PartySearchFilter = NO_ROLE_FILTER): PartyQuery {
  // G-777: no se asume ningún esquema ni país: lo escrito se busca como texto y P-01 lo compara también con el valor de cualquier identificador.
  return {
    search: text.trim(),
    roleTypeCode: null,
    roleTypeCodes: filter.roleTypeCodes,
    // Sin roles, la fecha no filtra nada: no se envía.
    asOf: filter.roleTypeCodes.length === 0 ? null : filter.asOf,
    status: null,
    type: 'ORGANIZATION',
    identifier: null,
    sortBy: 'code',
    sortOrder: 'asc',
    page: 1,
    pageSize: SEARCH_PAGE_SIZE,
  };
}

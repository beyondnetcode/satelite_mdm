import { DEFAULT_PAGE_SIZE, PARTY_STATUSES, normalizeIdentifierValue, type IdentifierFilter, type IdentifierScheme, type PartyQuery, type PartyStatus, type SortOrder } from '@mdm/contracts';
import { checkIdentifierValue } from './field-rules.ts';

/**
 * Búsqueda de P-MDM-01 como estado de la dirección (SU-MDM-13): se puede guardar y compartir. Lo que llega por la
 * URL es entrada no confiable: se valida campo a campo y lo desconocido vuelve al valor por defecto. Los nombres
 * de los parámetros y sus valores van en español porque son parte de la URL (D-025).
 */

export const ORGANIZATION_SORT_FIELDS = ['code', 'legalName', 'updatedAt'] as const;
export type OrganizationSortField = (typeof ORGANIZATION_SORT_FIELDS)[number];

export const PAGE_SIZES = [10, 20, 50] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

export interface OrganizationSort {
  readonly field: OrganizationSortField;
  readonly order: SortOrder;
}

export interface OrganizationSearch {
  /** Texto contenido en código, razón social o nombre comercial; `''` sin texto. */
  readonly text: string;
  /**
   * Roles vigentes (C-02): las organizaciones que tienen ALGUNO de ellos (P-01, `roleTypeCode` repetible). Vacío, sin
   * filtro. «Todos a la vez» no se ofrece (O25). Ordenados y sin repetir, para que la misma búsqueda tenga una sola URL.
   */
  readonly roleTypeCodes: readonly string[];
  /** `null`: activas y suspendidas (P-01 excluye por defecto las archivadas y fusionadas). */
  readonly status: PartyStatus | null;
  /** Búsqueda exacta: los tres datos o ninguno. */
  readonly identifier: IdentifierFilter | null;
  /**
   * País de la organización (P-01 `countryCode` solo, 0.13.0, G-764): el de su identificador principal vigente. Es distinto
   * de `identifier` (que ya lleva su país): no coexisten; elegir un identificador exacto lo deja en `null`.
   */
  readonly countryCode: string | null;
  /**
   * Unidades de negocio (P-01 `businessUnitCode`, PROP-MDM-006 §9.3): organizaciones con una asignación efectiva de alguna de
   * ellas. Cuenta como filtro (la lista sigue cargando vacía sin filtros, ADR-0283). Ordenadas y sin repetir, hasta 10.
   */
  readonly businessUnitCodes: readonly string[];
  readonly sort: OrganizationSort;
  readonly page: number;
  readonly pageSize: PageSize;
}

export const DEFAULT_SORT: OrganizationSort = { field: 'code', order: 'asc' };

export const EMPTY_SEARCH: OrganizationSearch = {
  text: '',
  roleTypeCodes: [],
  status: null,
  identifier: null,
  countryCode: null,
  businessUnitCodes: [],
  sort: DEFAULT_SORT,
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

/** Valor en la URL de cada estado de la Party. */
export const STATUS_PARAM: Readonly<Record<PartyStatus, string>> = {
  Active: 'active',
  Suspended: 'suspended',
  Archived: 'archived',
  Merged: 'merged',
};

const SORT_PARAM: Readonly<Record<OrganizationSortField, string>> = {
  code: 'code',
  legalName: 'legal-name',
  updatedAt: 'updated',
};

/** Máximo de roles que P-01 admite en una consulta (`roleTypeCode` repetible, API-MDM-002 0.3.0). */
export const MAX_ROLE_FILTER = 10;
const MAX_TEXT = 200;
const COUNTRY = /^[A-Z]{2}$/;
const CATALOG_CODE = /^[A-Z0-9_-]{1,50}$/;

function keyOf<K extends string>(keys: readonly K[], record: Readonly<Record<K, string>>, value: string | null): K | null {
  return keys.find((key) => record[key] === value) ?? null;
}

function positiveInteger(value: string | null, fallback: number): number {
  const number = Number(value);
  return value !== null && Number.isInteger(number) && number >= 1 ? number : fallback;
}

function pageSizeOf(value: string | null): PageSize {
  return PAGE_SIZES.find((size) => String(size) === value) ?? DEFAULT_PAGE_SIZE;
}

function identifierOf(params: URLSearchParams): IdentifierFilter | null {
  const countryCode = params.get('country') ?? '';
  const schemeCode = params.get('scheme') ?? '';
  const value = normalizeIdentifierValue(params.get('value') ?? '').slice(0, 50);
  return COUNTRY.test(countryCode) && CATALOG_CODE.test(schemeCode) && value !== '' ? { countryCode, schemeCode, value } : null;
}

/** Roles de la URL (`?role=A&role=B`): lo que no es un código se descarta; sin repetidos, ordenados y hasta el máximo. */
export function normalizeRoleFilter(codes: readonly string[]): readonly string[] {
  return [...new Set(codes.filter((code) => CATALOG_CODE.test(code)))].toSorted().slice(0, MAX_ROLE_FILTER);
}

/** `?country=PE` solo, sin esquema ni valor: el filtro por país (con los tres, `country` es parte del identificador). */
function countryOf(params: URLSearchParams, identifier: IdentifierFilter | null): string | null {
  const country = params.get('country') ?? '';
  return identifier === null && COUNTRY.test(country) ? country : null;
}

export function parseOrganizationSearch(params: URLSearchParams): OrganizationSearch {
  const identifier = identifierOf(params);
  return {
    text: (params.get('q') ?? '').trim().slice(0, MAX_TEXT),
    roleTypeCodes: normalizeRoleFilter(params.getAll('role')),
    status: keyOf(PARTY_STATUSES, STATUS_PARAM, params.get('status')),
    identifier,
    countryCode: countryOf(params, identifier),
    businessUnitCodes: normalizeRoleFilter(params.getAll('business-unit')),
    sort: {
      field: keyOf(ORGANIZATION_SORT_FIELDS, SORT_PARAM, params.get('sort')) ?? DEFAULT_SORT.field,
      order: params.get('dir') === 'desc' ? 'desc' : 'asc',
    },
    page: positiveInteger(params.get('page'), 1),
    pageSize: pageSizeOf(params.get('page-size')),
  };
}

/** El identificador exacto (país, esquema y valor) o, sin él, el país solo. */
function appendIdentifierOrCountry(params: URLSearchParams, search: OrganizationSearch): void {
  if (search.identifier !== null) {
    params.set('country', search.identifier.countryCode);
    params.set('scheme', search.identifier.schemeCode);
    params.set('value', search.identifier.value);
  } else if (search.countryCode !== null) {
    params.set('country', search.countryCode);
  }
}

/** A la URL solo va lo que difiere del valor por defecto. */
export function toSearchParams(search: OrganizationSearch): URLSearchParams {
  const params = new URLSearchParams();
  if (search.text !== '') params.set('q', search.text);
  for (const code of normalizeRoleFilter(search.roleTypeCodes)) params.append('role', code);
  if (search.status !== null) params.set('status', STATUS_PARAM[search.status]);
  appendIdentifierOrCountry(params, search);
  for (const code of normalizeRoleFilter(search.businessUnitCodes)) params.append('business-unit', code);
  if (search.sort.field !== DEFAULT_SORT.field) params.set('sort', SORT_PARAM[search.sort.field]);
  if (search.sort.order !== DEFAULT_SORT.order) params.set('dir', search.sort.order);
  if (search.page !== 1) params.set('page', String(search.page));
  if (search.pageSize !== DEFAULT_PAGE_SIZE) params.set('page-size', String(search.pageSize));
  return params;
}

/** ¿Hay algo que «Limpiar filtros» pueda quitar? */
export function hasFilters(search: OrganizationSearch): boolean {
  return search.text !== '' || search.roleTypeCodes.length > 0 || search.status !== null || search.identifier !== null || search.countryCode !== null || search.businessUnitCodes.length > 0;
}

/** Criterios aplicados del panel «Opciones de búsqueda» (insignia del botón): identificador, país, rol, estado y unidad de negocio. */
export function appliedOptionsCount(search: OrganizationSearch): number {
  return [search.identifier !== null, search.countryCode !== null, search.roleTypeCodes.length > 0, search.status !== null, search.businessUnitCodes.length > 0].filter(Boolean).length;
}

/** Cuántas sugerencias de identificador, como máximo, ofrece la barra (G-777: cualquier país, no solo el del Perú). */
const MAX_IDENTIFIER_SUGGESTIONS = 5;

/**
 * Identificadores que podría ser lo escrito en la barra: uno por cada esquema de cualquier país (también el desactivado:
 * sus identificadores siguen registrados) cuyo patrón y longitud cumple el valor normalizado (y, en el RUC, su dígito
 * verificador). Ninguno si no parece un identificador. Un esquema sin patrón (p. ej. los del catálogo 06 de SUNAT, cuyo formato
 * no publica el anexo) no se sugiere: casaría con cualquier texto y no dice nada de lo escrito.
 */
export function identifierCandidates(text: string, schemes: readonly IdentifierScheme[]): IdentifierFilter[] {
  const value = normalizeIdentifierValue(text);
  if (value === '') return [];
  return schemes
    .filter((scheme) => scheme.pattern !== null && checkIdentifierValue(value, scheme) === null)
    .slice(0, MAX_IDENTIFIER_SUGGESTIONS)
    .map((scheme) => ({ countryCode: scheme.countryCode, schemeCode: scheme.code, value }));
}

/** Consulta de P-01. `pageSize` y `page` pueden forzarse (la lista de `compact` crece con «Cargar más»). */
export function toPartyQuery(search: OrganizationSearch, paging: { readonly page: number; readonly pageSize: number } = search): PartyQuery {
  return {
    search: search.text === '' ? null : search.text,
    roleTypeCode: null,
    roleTypeCodes: search.roleTypeCodes,
    asOf: null,
    status: search.status,
    type: null,
    identifier: search.identifier,
    countryCode: search.countryCode,
    ...(search.businessUnitCodes.length === 0 ? {} : { businessUnitCodes: search.businessUnitCodes }),
    sortBy: search.sort.field,
    sortOrder: search.sort.order,
    page: paging.page,
    pageSize: paging.pageSize,
  };
}

/** Pulsar una cabecera: la misma columna invierte el sentido; otra columna empieza ascendente. */
export function nextSort(current: OrganizationSort, field: OrganizationSortField): OrganizationSort {
  return current.field === field ? { field, order: current.order === 'asc' ? 'desc' : 'asc' } : { field, order: 'asc' };
}

export type IdentifierField = keyof IdentifierFilter;

/** Orden de los campos de la búsqueda por identificador: país, esquema y valor. */
export const IDENTIFIER_FIELDS: readonly IdentifierField[] = ['countryCode', 'schemeCode', 'value'];

export interface IdentifierDraft {
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
}

/** Resultado de comprobar la búsqueda por identificador antes de enviarla (UX-MDM-001 §6.3). */
export type IdentifierDraftCheck =
  | { readonly kind: 'complete'; readonly filter: IdentifierFilter }
  | { readonly kind: 'empty' }
  | { readonly kind: 'incomplete'; readonly missing: readonly IdentifierField[] };

/** Los tres datos o ninguno: con uno o dos, la interfaz no envía la petición y señala qué falta. */
export function checkIdentifierDraft(draft: IdentifierDraft): IdentifierDraftCheck {
  const filter: IdentifierFilter = {
    countryCode: draft.countryCode.trim(),
    schemeCode: draft.schemeCode.trim(),
    value: normalizeIdentifierValue(draft.value),
  };
  const missing = IDENTIFIER_FIELDS.filter((field) => filter[field] === '');
  if (missing.length === 3) return { kind: 'empty' };
  return missing.length === 0 ? { kind: 'complete', filter } : { kind: 'incomplete', missing };
}

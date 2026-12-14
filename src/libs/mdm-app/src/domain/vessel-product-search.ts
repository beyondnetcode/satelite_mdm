import {
  PRODUCT_PAGE_DEFAULT,
  PRODUCT_SEARCH_MAX,
  PRODUCT_SEARCH_MIN,
  VESSEL_PAGE_DEFAULT,
  VESSEL_SEARCH_MAX,
  VESSEL_SEARCH_MIN,
  normalizeVesselSearch,
  type ProductQuery,
  type VesselQuery,
} from '@mdm/contracts';

/**
 * Búsquedas de «Naves» y «Productos» (API-MDM-005 0.8.0 VS-01 y PD-01; ADR-0283 D2, skill `listados-vacios-y-rango-fechas-unilog`):
 * la lista abre vacía y solo consulta con un filtro. El estado solo no cuenta como filtro. Lo aplicado vive en la dirección, en
 * español. Funciones puras: la pantalla solo pinta y cambia la dirección.
 */

export type StatusFilter = 'active' | 'inactive';

export interface VesselSearch {
  /** El IMO empieza o el nombre contiene (3 a 100). */
  readonly text: string | null;
  readonly shippingLinePartyId: string | null;
  readonly flagCountryCode: string | null;
  /** «Naves con naviera no elegible» (ADR-0301 D3.7): la lista del Responsable de MDM. */
  readonly ineligible: boolean;
  readonly status: StatusFilter | null;
}

export interface ProductSearch {
  /** El código o la subpartida empiezan, o el nombre contiene (3 a 100). */
  readonly text: string | null;
  readonly productTypeCode: string | null;
  /** Productos sin ningún tipo activo. */
  readonly withoutProductTypes: boolean;
  readonly dangerousGoodsDivisionCode: string | null;
  readonly status: StatusFilter | null;
}

export const EMPTY_VESSEL_SEARCH: VesselSearch = { text: null, shippingLinePartyId: null, flagCountryCode: null, ineligible: false, status: null };
export const EMPTY_PRODUCT_SEARCH: ProductSearch = { text: null, productTypeCode: null, withoutProductTypes: false, dangerousGoodsDivisionCode: null, status: null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COUNTRY = /^[A-Z]{2}$/;
const TYPE = /^[A-Z0-9][A-Z0-9-]{0,19}$/;
const DIVISION = /^[1-9](\.[1-6])?$/;
const STATUS_PARAM: Readonly<Record<StatusFilter, string>> = { active: 'activas', inactive: 'inactivas' };
const PRODUCT_STATUS_PARAM: Readonly<Record<StatusFilter, string>> = { active: 'activos', inactive: 'inactivos' };

function textOf(value: string | null, max: number): string | null {
  const text = value === null ? '' : normalizeVesselSearch(value);
  return text === '' ? null : text.slice(0, max);
}

function statusOf(value: string | null, names: Readonly<Record<StatusFilter, string>>): StatusFilter | null {
  if (value === names.active) return 'active';
  return value === names.inactive ? 'inactive' : null;
}

/** Dirección → búsqueda de naves. Lo desconocido o mal formado se ignora (la dirección no es confiable). */
export function parseVesselSearch(params: URLSearchParams): VesselSearch {
  const line = params.get('naviera')?.trim() ?? '';
  const flag = params.get('bandera')?.trim().toUpperCase() ?? '';
  return {
    text: textOf(params.get('q'), VESSEL_SEARCH_MAX),
    shippingLinePartyId: UUID.test(line) ? line.toLowerCase() : null,
    flagCountryCode: COUNTRY.test(flag) ? flag : null,
    ineligible: params.get('elegibilidad') === 'no-elegible',
    status: statusOf(params.get('estado'), STATUS_PARAM),
  };
}

export function vesselSearchToParams(search: VesselSearch): URLSearchParams {
  const params = new URLSearchParams();
  if (search.text !== null) params.set('q', search.text);
  if (search.shippingLinePartyId !== null) params.set('naviera', search.shippingLinePartyId);
  if (search.flagCountryCode !== null) params.set('bandera', search.flagCountryCode);
  if (search.ineligible) params.set('elegibilidad', 'no-elegible');
  if (search.status !== null) params.set('estado', STATUS_PARAM[search.status]);
  return params;
}

export function parseProductSearch(params: URLSearchParams): ProductSearch {
  const type = params.get('tipo')?.trim().toUpperCase() ?? '';
  const division = params.get('division')?.trim() ?? '';
  return {
    text: textOf(params.get('q'), PRODUCT_SEARCH_MAX),
    productTypeCode: TYPE.test(type) ? type : null,
    withoutProductTypes: params.get('sin-tipo') === 'si',
    dangerousGoodsDivisionCode: DIVISION.test(division) ? division : null,
    status: statusOf(params.get('estado'), PRODUCT_STATUS_PARAM),
  };
}

export function productSearchToParams(search: ProductSearch): URLSearchParams {
  const params = new URLSearchParams();
  if (search.text !== null) params.set('q', search.text);
  if (search.productTypeCode !== null) params.set('tipo', search.productTypeCode);
  if (search.withoutProductTypes) params.set('sin-tipo', 'si');
  if (search.dangerousGoodsDivisionCode !== null) params.set('division', search.dangerousGoodsDivisionCode);
  if (search.status !== null) params.set('estado', PRODUCT_STATUS_PARAM[search.status]);
  return params;
}

/** Por qué no se consulta todavía; `null`: se puede consultar. */
export type SearchIssue = 'filter_required' | 'text_too_short';

/** Un texto de 1 o 2 caracteres no acota; sin texto, hace falta otro filtro que no sea solo el estado (`422`). */
export function vesselSearchIssue(search: VesselSearch): SearchIssue | null {
  const length = search.text?.length ?? 0;
  if (length > 0 && length < VESSEL_SEARCH_MIN) return 'text_too_short';
  const filtered = length > 0 || search.shippingLinePartyId !== null || search.flagCountryCode !== null || search.ineligible;
  return filtered ? null : 'filter_required';
}

export function productSearchIssue(search: ProductSearch): SearchIssue | null {
  const length = search.text?.length ?? 0;
  if (length > 0 && length < PRODUCT_SEARCH_MIN) return 'text_too_short';
  const filtered = length > 0 || search.productTypeCode !== null || search.withoutProductTypes || search.dangerousGoodsDivisionCode !== null;
  return filtered ? null : 'filter_required';
}

/** Criterios aplicados desde la búsqueda avanzada, sin el texto de la barra: la insignia del botón `tune`. */
export function vesselOptionsCount(search: VesselSearch): number {
  return [search.shippingLinePartyId !== null, search.flagCountryCode !== null, search.ineligible, search.status !== null].filter(Boolean).length;
}

export function productOptionsCount(search: ProductSearch): number {
  return [search.productTypeCode !== null, search.dangerousGoodsDivisionCode !== null, search.withoutProductTypes, search.status !== null].filter(Boolean).length;
}

/** Motivo por el que la barra no acepta lo escrito, o `null`. */
export function textIssue(text: string): 'text_too_short' | null {
  const length = normalizeVesselSearch(text).length;
  return length > 0 && length < VESSEL_SEARCH_MIN ? 'text_too_short' : null;
}

export function vesselQueryOf(search: VesselSearch, cursor: string | null): VesselQuery {
  return {
    search: search.text,
    imoNumber: null,
    shippingLinePartyId: search.shippingLinePartyId,
    flagCountryCode: search.flagCountryCode,
    shippingLineEligibility: search.ineligible ? 'ineligible' : null,
    status: search.status,
    limit: VESSEL_PAGE_DEFAULT,
    cursor,
  };
}

export function productQueryOf(search: ProductSearch, cursor: string | null): ProductQuery {
  return {
    search: search.text,
    productTypeCode: search.productTypeCode,
    withoutProductTypes: search.withoutProductTypes ? true : null,
    hsCode: null,
    dangerousGoodsDivisionCode: search.dangerousGoodsDivisionCode,
    status: search.status,
    limit: PRODUCT_PAGE_DEFAULT,
    cursor,
  };
}

import { SITE_LOCATION_PAGE_SIZE, type SiteLocationQuery } from '@mdm/contracts';

/** Búsqueda de «Ubicaciones» (LO-01): abre vacía y solo consulta con un filtro (ADR-0283). Lo aplicado vive en la dirección. */

export type LocationStatusFilter = 'active' | 'inactive';

export interface LocationSearch {
  /** Código, nombre o un identificador; de 2 a 100 caracteres. */
  readonly text: string | null;
  readonly typeCode: string | null;
  readonly status: LocationStatusFilter | null;
}

export const EMPTY_LOCATION_SEARCH: LocationSearch = { text: null, typeCode: null, status: null };
export const LOCATION_TEXT_MIN = 2;
export const LOCATION_TEXT_MAX = 100;

const TYPE = /^[A-Z][A-Z0-9_]{0,49}$/;
const STATUS_PARAM: Readonly<Record<LocationStatusFilter, string>> = { active: 'activas', inactive: 'inactivas' };

function statusOf(value: string | null): LocationStatusFilter | null {
  if (value === STATUS_PARAM.active) return 'active';
  return value === STATUS_PARAM.inactive ? 'inactive' : null;
}

/** Dirección → búsqueda; lo desconocido se ignora. */
export function parseLocationSearch(params: URLSearchParams): LocationSearch {
  const text = params.get('q')?.trim().slice(0, LOCATION_TEXT_MAX) ?? '';
  const type = params.get('tipo')?.trim() ?? '';
  return { text: text === '' ? null : text, typeCode: TYPE.test(type) ? type : null, status: statusOf(params.get('estado')) };
}

export function locationSearchToParams({ text, typeCode, status }: LocationSearch): URLSearchParams {
  const params = new URLSearchParams();
  if (text !== null) params.set('q', text);
  if (typeCode !== null) params.set('tipo', typeCode);
  if (status !== null) params.set('estado', STATUS_PARAM[status]);
  return params;
}

export function isLocationTextTooShort(text: string): boolean {
  const clean = text.trim();
  return clean !== '' && clean.length < LOCATION_TEXT_MIN;
}

/** Aún no se puede consultar: sin filtros o con un texto demasiado corto. */
export function needsLocationFilter({ text, typeCode, status }: LocationSearch): boolean {
  if (text !== null && isLocationTextTooShort(text)) return true;
  return text === null && typeCode === null && status === null;
}

export function siteLocationQueryOf({ text, typeCode, status }: LocationSearch, cursor: string | null): SiteLocationQuery {
  return {
    search: text,
    locationTypeCode: typeCode,
    countryCode: null,
    geoPlaceId: null,
    status: status === null ? null : status === 'active' ? 'Active' : 'Inactive',
    identifier: null,
    limit: SITE_LOCATION_PAGE_SIZE,
    cursor,
  };
}

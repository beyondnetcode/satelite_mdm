import {
  PORT_INSTITUTION_PAGE_DEFAULT,
  PORT_INSTITUTION_SEARCH_MAX,
  PORT_INSTITUTION_SEARCH_MIN,
  UN_LOCODE_PATTERN,
  normalizePortInstitutionSearch,
  type PortInstitutionQuery,
  type PortInstitutionStatusFilter,
} from '@mdm/contracts';

/**
 * Búsqueda de «Puertos e instituciones» (PROP-MDM-008 §6; ADR-0283 D2): la lista abre vacía y solo consulta con un filtro —
 * texto de 3 a 100 caracteres, puerto, institución o estado—. Lo aplicado vive en la dirección, en español, para que «Atrás»
 * lo devuelva y se pueda enlazar. Funciones puras: la pantalla solo pinta y cambia la dirección.
 */

/** Filas por página de PI-01 (por cursor, sin total): la lista crece con «Cargar más». */
export const PORT_INSTITUTIONS_PER_PAGE = PORT_INSTITUTION_PAGE_DEFAULT;

export interface PortInstitutionSearch {
  /** Código, descripción, UN/LOCODE o código de la institución, tal como se escribió. */
  readonly text: string | null;
  /** UN/LOCODE exacto (PI-01 `unLocode`, sobre la foto al asociar). */
  readonly unLocode: string | null;
  readonly institutionPartyId: string | null;
  readonly status: PortInstitutionStatusFilter | null;
}

export const EMPTY_PORT_INSTITUTION_SEARCH: PortInstitutionSearch = { text: null, unLocode: null, institutionPartyId: null, status: null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Valores de `?estado=` en español. */
const STATUS_PARAM: Readonly<Record<PortInstitutionStatusFilter, string>> = { active: 'activas', inactive: 'inactivas' };

function textOf(value: string | null): string | null {
  const text = value === null ? '' : normalizePortInstitutionSearch(value);
  return text === '' ? null : text.slice(0, PORT_INSTITUTION_SEARCH_MAX);
}

/** Dirección → búsqueda. Lo desconocido o mal formado se ignora (la dirección no es confiable). */
export function parsePortInstitutionSearch(params: URLSearchParams): PortInstitutionSearch {
  const unLocode = params.get('puerto')?.trim().toUpperCase() ?? '';
  const institution = params.get('institucion')?.trim() ?? '';
  const status = params.get('estado');
  return {
    text: textOf(params.get('q')),
    unLocode: UN_LOCODE_PATTERN.test(unLocode) ? unLocode : null,
    institutionPartyId: UUID.test(institution) ? institution.toLowerCase() : null,
    status: status === STATUS_PARAM.active ? 'active' : status === STATUS_PARAM.inactive ? 'inactive' : null,
  };
}

/** Búsqueda → dirección: solo lo aplicado. */
export function portInstitutionSearchToParams(search: PortInstitutionSearch): URLSearchParams {
  const params = new URLSearchParams();
  if (search.text !== null) params.set('q', search.text);
  if (search.unLocode !== null) params.set('puerto', search.unLocode);
  if (search.institutionPartyId !== null) params.set('institucion', search.institutionPartyId);
  if (search.status !== null) params.set('estado', STATUS_PARAM[search.status]);
  return params;
}

/** ¿Hay algo aplicado? Distingue «sin resultados» de «sin buscar». */
export function hasPortInstitutionFilters(search: PortInstitutionSearch): boolean {
  return portInstitutionSearchToParams(search).toString() !== '';
}

/** Criterios aplicados desde la búsqueda avanzada, sin el texto de la barra: la insignia del botón `tune`. */
export function portInstitutionOptionsCount(search: PortInstitutionSearch): number {
  return [search.unLocode !== null, search.institutionPartyId !== null, search.status !== null].filter(Boolean).length;
}

/** Por qué no se consulta todavía; `null`: se puede consultar. */
export type PortInstitutionSearchIssue = 'filter_required' | 'text_too_short';

/** Un texto de 1 o 2 caracteres no acota (PI-01 responde `400`); sin texto, hace falta otro filtro (`422`). */
export function portInstitutionSearchIssue(search: PortInstitutionSearch): PortInstitutionSearchIssue | null {
  const length = search.text?.length ?? 0;
  if (length > 0 && length < PORT_INSTITUTION_SEARCH_MIN) return 'text_too_short';
  const filtered = length > 0 || search.unLocode !== null || search.institutionPartyId !== null || search.status !== null;
  return filtered ? null : 'filter_required';
}

/** Motivo por el que la barra no acepta lo escrito, o `null`. */
export function searchTextIssue(text: string): 'text_too_short' | null {
  const length = normalizePortInstitutionSearch(text).length;
  return length > 0 && length < PORT_INSTITUTION_SEARCH_MIN ? 'text_too_short' : null;
}

/** La consulta PI-01 de la búsqueda aplicada. */
export function portInstitutionQueryOf(search: PortInstitutionSearch, cursor: string | null): PortInstitutionQuery {
  return { search: search.text, unLocode: search.unLocode, institutionPartyId: search.institutionPartyId, status: search.status, limit: PORT_INSTITUTIONS_PER_PAGE, cursor };
}

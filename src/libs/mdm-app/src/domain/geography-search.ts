import { EMPTY_PLACE_CURSOR_QUERY, PLACE_STATUSES, type PlaceCursorQuery, type PlaceStatus } from '@mdm/contracts';

/**
 * Búsqueda de la lista de Geografía (P-GEO-01; D-050, D-051, D-089): todo lo que filtra vive en la dirección, así que
 * «Atrás» la devuelve y se puede enlazar (`?country=` desde la ficha del país, `?country=&parent=` desde la del lugar).
 * Funciones puras: la pantalla solo pinta y cambia la dirección.
 */

/** Lugares por página: la lista crece con «Cargar más», nunca se trae entera (G-773, ADR-0261). */
export const PLACES_PER_PAGE = 25;

/**
 * Tipos que ofrece el chip de tipo. El contrato tiene cuatro; la pantalla busca divisiones y localidades, y `all` los
 * trae todos. Sin elegir nada son divisiones: volcar países y UN/LOCODE (más de 100 000, G-626) no ayuda a nadie.
 */
export type TypeChoice = 'AdministrativeDivision' | 'Locality' | 'all';
export const DEFAULT_TYPE: TypeChoice = 'AdministrativeDivision';

export interface GeographySearch {
  /** Nombre buscado (al menos dos caracteres). */
  readonly name: string | null;
  /** Código oficial buscado (ubigeo, UN/LOCODE, ISO…). */
  readonly code: string | null;
  readonly countryCode: string | null;
  /** Solo vale con país: el nivel es de la escalera de ese país. */
  readonly level: number | null;
  /** Lugar superior: con él se ven todos sus dependientes, sean del tipo que sean. */
  readonly parentId: string | null;
  readonly status: PlaceStatus | null;
  readonly type: TypeChoice;
}

export const EMPTY_GEOGRAPHY_SEARCH: GeographySearch = { name: null, code: null, countryCode: null, level: null, parentId: null, status: null, type: DEFAULT_TYPE };

/** Valores de la dirección: en inglés, como las demás pantallas de MDM (`?role=`, `?status=`). */
const STATUS_PARAM: Readonly<Record<PlaceStatus, string>> = { Active: 'active', Inactive: 'inactive', Historical: 'historical' };
const TYPE_PARAM: Readonly<Record<TypeChoice, string | null>> = { AdministrativeDivision: null, Locality: 'locality', all: 'all' };

const MIN_NAME = 2;
const MAX_LEVEL = 9;

function levelOf(value: string | null): number | null {
  if (value === null) return null;
  const level = Number.parseInt(value, 10);
  return Number.isInteger(level) && level >= 1 && level <= MAX_LEVEL ? level : null;
}

function textOf(value: string | null, min: number): string | null {
  const text = value?.trim() ?? '';
  return text.length >= min ? text : null;
}

/** Dirección → búsqueda. Lo que no vale (nivel sin país, nombre de un carácter, estado desconocido) se ignora. */
export function parseGeographySearch(params: URLSearchParams): GeographySearch {
  const countryCode = textOf(params.get('country'), 2)?.toUpperCase() ?? null;
  const status = PLACE_STATUSES.find((candidate) => STATUS_PARAM[candidate] === params.get('status')) ?? null;
  const type = (Object.keys(TYPE_PARAM) as TypeChoice[]).find((candidate) => TYPE_PARAM[candidate] !== null && TYPE_PARAM[candidate] === params.get('type')) ?? DEFAULT_TYPE;
  return {
    name: textOf(params.get('q'), MIN_NAME),
    code: textOf(params.get('code'), 1),
    countryCode,
    level: countryCode === null ? null : levelOf(params.get('level')),
    parentId: textOf(params.get('parent'), 1),
    status,
    type,
  };
}

/** Búsqueda → dirección: solo lo que se aparta del valor por omisión. */
export function geographySearchToParams(search: GeographySearch): URLSearchParams {
  const params = new URLSearchParams();
  if (search.name !== null) params.set('q', search.name);
  if (search.code !== null) params.set('code', search.code);
  if (search.countryCode !== null) params.set('country', search.countryCode);
  if (search.countryCode !== null && search.level !== null) params.set('level', String(search.level));
  if (search.parentId !== null) params.set('parent', search.parentId);
  if (search.status !== null) params.set('status', STATUS_PARAM[search.status]);
  const type = TYPE_PARAM[search.type];
  if (type !== null) params.set('type', type);
  return params;
}

/**
 * Aplica un cambio. El nivel y el lugar superior pertenecen al país: al cambiarlo (o quitarlo) se sueltan, salvo que el
 * mismo cambio los traiga (el enlace de la ficha de un lugar lleva `?country=&parent=`).
 */
export function changeGeographySearch(current: GeographySearch, change: Partial<GeographySearch>): GeographySearch {
  const countryChanged = change.countryCode !== undefined && change.countryCode !== current.countryCode;
  const base = countryChanged ? { ...current, level: null, parentId: null } : current;
  const next = { ...base, ...change };
  return next.countryCode === null ? { ...next, level: null } : next;
}

/** ¿Hay algún filtro aplicado además de los valores por omisión? Lo que muestra «Limpiar filtros». */
export function hasGeographyFilters(search: GeographySearch): boolean {
  return (
    search.name !== null ||
    search.code !== null ||
    search.countryCode !== null ||
    search.parentId !== null ||
    search.status !== null ||
    search.type !== DEFAULT_TYPE
  );
}

/**
 * ¿Hay un filtro que `mdm-api` acepta como mínimo para listar lugares? Regla de carga vacía (ADR-0283 D2): nombre, código, país o
 * lugar superior. El estado y el tipo SOLOS no bastan: la API responde `422` `validation.filter_required`, así que la pantalla no
 * consulta hasta que haya uno de los otros (los chips de estado y tipo sí cuentan para «Limpiar filtros», no para consultar).
 */
export function hasPlaceMinimumFilter(search: GeographySearch): boolean {
  return search.name !== null || search.code !== null || search.countryCode !== null || search.parentId !== null;
}

/** Búsqueda → consulta PL-01 por cursor. Con un lugar superior el tipo no filtra: se ven todos sus dependientes. */
export function placeQueryOf(search: GeographySearch): PlaceCursorQuery {
  return {
    ...EMPTY_PLACE_CURSOR_QUERY,
    name: search.name,
    code: search.code,
    countryCode: search.countryCode,
    level: search.level,
    parentId: search.parentId,
    type: search.parentId !== null || search.type === 'all' ? null : search.type,
    statuses: search.status === null ? null : [search.status],
    limit: PLACES_PER_PAGE,
  };
}

/** Criterios aplicados distintos de los de omisión, sin el nombre ni el lugar superior: la insignia del botón `tune` (UI-MDM-001 §5.4). */
export function geographyOptionsCount(search: GeographySearch): number {
  return [search.code !== null, search.countryCode !== null, search.level !== null, search.status !== null, search.type !== DEFAULT_TYPE].filter(Boolean).length;
}

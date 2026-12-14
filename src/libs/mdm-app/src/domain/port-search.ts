import {
  TRADE_FUNCTIONS,
  TRADE_LOCATION_ORIGINS,
  TRADE_LOCATION_SEARCH_MIN,
  UNECE_STATUSES,
  USABLE_UNECE_STATUSES,
  normalizeGeoCode,
  type PlaceStatus,
  type TradeFunction,
  type TradeLocationInfo,
  type TradeLocationOrigin,
  type TradeLocationQuery,
  type TradeLocationSummary,
  type UneceStatus,
} from '@mdm/contracts';

/**
 * Búsqueda de Puertos (P-CEX-05, US-CEX-020; ADR-0283 D2 y D4): carga vacía y consulta solo al aplicar un filtro que
 * acota —país, o al menos 3 caracteres de UN/LOCODE o de nombre—. Lo aplicado vive en la dirección, en español, para que
 * «Atrás» lo devuelva y se pueda enlazar. Funciones puras: la pantalla solo pinta y cambia la dirección.
 */

/** Filas por página de TL-01 (`limit`, por cursor): la lista crece con «Cargar más», nunca se trae entera (más de 100 000 lugares, G-626). */
export const PORTS_PER_PAGE = 25;

export interface PortSearch {
  readonly countryCode: string | null;
  /** UN/LOCODE o nombre, tal como se escribió. */
  readonly text: string | null;
  readonly function: TradeFunction | null;
  readonly uneceStatus: UneceStatus | null;
  /** «Solo válidos para documentos»: encendido por omisión (UX-MDM-005 §5.3). */
  readonly usableOnly: boolean;
  readonly origin: TradeLocationOrigin | null;
  readonly includeInactive: boolean;
}

export const EMPTY_PORT_SEARCH: PortSearch = { countryCode: null, text: null, function: null, uneceStatus: null, usableOnly: true, origin: null, includeInactive: false };

/** Valores de la dirección (`?funcion=`): en español y sin tildes, como las demás pantallas de MDM. */
const FUNCTION_PARAM: Readonly<Record<TradeFunction, string>> = {
  SEAPORT: 'puerto',
  RAIL: 'ferrocarril',
  ROAD: 'carretera',
  AIRPORT: 'aeropuerto',
  POSTAL: 'postal',
  MULTIMODAL: 'terminal-interior',
  FIXED_TRANSPORT: 'transporte-fijo',
  INLAND_WATERWAY: 'via-fluvial',
  SPECIAL_ECONOMIC_ZONE: 'zona-economica-especial',
  NOT_OFFICIAL: 'no-oficial',
  BORDER_CROSSING: 'paso-de-frontera',
};
const ORIGIN_PARAM: Readonly<Record<TradeLocationOrigin, string>> = { Unece: 'unece', Manual: 'manual' };

function textOf(value: string | null): string | null {
  const text = value?.trim() ?? '';
  return text.length === 0 ? null : text;
}

/** Dirección → búsqueda. Lo desconocido se ignora. */
export function parsePortSearch(params: URLSearchParams): PortSearch {
  const country = textOf(params.get('pais'))?.toUpperCase() ?? null;
  return {
    countryCode: country !== null && /^[A-Z]{2}$/.test(country) ? country : null,
    text: textOf(params.get('q')),
    function: TRADE_FUNCTIONS.find((item) => FUNCTION_PARAM[item] === params.get('funcion')) ?? null,
    uneceStatus: UNECE_STATUSES.find((item) => item === params.get('estado')?.toUpperCase()) ?? null,
    usableOnly: params.get('validos') !== 'no',
    origin: TRADE_LOCATION_ORIGINS.find((item) => ORIGIN_PARAM[item] === params.get('origen')) ?? null,
    includeInactive: params.get('inactivos') === 'si',
  };
}

/** Búsqueda → dirección: solo lo que se aparta del valor por omisión. */
export function portSearchToParams(search: PortSearch): URLSearchParams {
  const params = new URLSearchParams();
  if (search.countryCode !== null) params.set('pais', search.countryCode);
  if (search.text !== null) params.set('q', search.text);
  if (search.function !== null) params.set('funcion', FUNCTION_PARAM[search.function]);
  if (search.uneceStatus !== null) params.set('estado', search.uneceStatus);
  if (!search.usableOnly) params.set('validos', 'no');
  if (search.origin !== null) params.set('origen', ORIGIN_PARAM[search.origin]);
  if (search.includeInactive) params.set('inactivos', 'si');
  return params;
}

/** Por qué no se consulta todavía: falta el filtro que acota o el texto es corto. `null`: se puede consultar. */
export type PortSearchIssue = 'filter_required' | 'text_too_short';

export function portSearchIssue(search: PortSearch): PortSearchIssue | null {
  const length = search.text?.trim().length ?? 0;
  if (length > 0 && length < TRADE_LOCATION_SEARCH_MIN) return 'text_too_short';
  if (search.countryCode === null && length < TRADE_LOCATION_SEARCH_MIN) return 'filter_required';
  return null;
}

/** ¿Hay algo aplicado además de los valores por omisión? Lo que distingue «sin resultados» de «sin buscar». */
export function hasPortFilters(search: PortSearch): boolean {
  return portSearchToParams(search).toString() !== '';
}

const UN_LOCODE_PREFIX = /^[A-Z]{2}[A-Z2-9]{1,3}$/;

/**
 * El texto se busca por nombre y, si puede ser un UN/LOCODE (dos letras y hasta tres letras o dígitos del 2 al 9, del país
 * elegido si lo hay), también por código. «PECLL» y «callao» encuentran el Callao; el código exacto va primero.
 */
export function codeCandidate(search: PortSearch): string | null {
  const text = search.text === null ? '' : normalizeGeoCode(search.text);
  if (text.length < TRADE_LOCATION_SEARCH_MIN || !UN_LOCODE_PREFIX.test(text)) return null;
  return search.countryCode === null || text.startsWith(search.countryCode) ? text : null;
}

function baseQuery(search: PortSearch, cursor: string | null): TradeLocationQuery {
  return {
    countryCode: search.countryCode,
    unLocode: null,
    name: null,
    functions: search.function === null ? [] : [search.function],
    uneceStatus: search.uneceStatus,
    usableInTradeDocuments: search.usableOnly ? true : null,
    origin: search.origin,
    includeSites: false,
    asOf: null,
    limit: PORTS_PER_PAGE,
    cursor,
  };
}

/** Consulta TL-01 por nombre (o solo por país, sin texto). */
export function nameQueryOf(search: PortSearch, cursor: string | null): TradeLocationQuery {
  const text = search.text?.trim() ?? '';
  return { ...baseQuery(search, cursor), name: text.length >= TRADE_LOCATION_SEARCH_MIN ? text : null };
}

/** Consulta TL-01 por prefijo de UN/LOCODE, si el texto puede serlo. */
export function codeQueryOf(search: PortSearch, cursor: string | null): TradeLocationQuery | null {
  const code = codeCandidate(search);
  return code === null ? null : { ...baseQuery(search, cursor), unLocode: code };
}

/**
 * Une las filas de las dos consultas sin repetir: el código exacto primero, luego las coincidencias por código y después
 * por nombre. TL-01 no filtra por estado: sin «Incluir inactivos», un puerto inactivo solo se ve por su código exacto
 * (US-CEX-024).
 */
export function mergePortRows(byCode: readonly TradeLocationSummary[], byName: readonly TradeLocationSummary[], search: PortSearch): readonly TradeLocationSummary[] {
  const exact = codeCandidate(search);
  const seen = new Set<string>();
  const rows: TradeLocationSummary[] = [];
  for (const row of [...byCode, ...byName]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    rows.push(row);
  }
  const isExact = (row: TradeLocationSummary): boolean => exact !== null && row.tradeLocation.unLocode === exact;
  return rows.filter((row) => search.includeInactive || row.status === 'Active' || isExact(row)).toSorted((a, b) => Number(isExact(b)) - Number(isExact(a)));
}

/** Por qué un puerto no es válido para documentos (US-CEX-021). Lo decide el servidor; esto solo lo explica. */
export type UnusableReason = 'inactive' | 'unece_status' | 'border_only' | 'not_official';

export function unusableReason(status: PlaceStatus, trade: Pick<TradeLocationInfo, 'usableInTradeDocuments' | 'uneceStatus' | 'functions'>): UnusableReason | null {
  if (trade.usableInTradeDocuments) return null;
  if (status !== 'Active') return 'inactive';
  if (trade.uneceStatus === null || !USABLE_UNECE_STATUSES.includes(trade.uneceStatus)) return 'unece_status';
  return trade.functions.includes('BORDER_CROSSING') ? 'border_only' : 'not_official';
}

/** Criterios aplicados distintos de los de omisión, sin el texto: la insignia del botón `tune` (UI-MDM-001 §5.4). */
export function portOptionsCount(search: PortSearch): number {
  return [
    search.countryCode !== null,
    search.function !== null,
    search.uneceStatus !== null,
    search.origin !== null,
    search.usableOnly !== EMPTY_PORT_SEARCH.usableOnly,
    search.includeInactive !== EMPTY_PORT_SEARCH.includeInactive,
  ].filter(Boolean).length;
}

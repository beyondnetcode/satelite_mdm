import type { PlaceStatus, TradeFunction, UneceStatus } from './geography.ts';

/**
 * Reglas de la geografía que el contrato publica (API-MDM-003 §2, §3.6 y §5) y que la interfaz anticipa. El
 * servidor sigue siendo quien decide; aquí solo se evita enviar lo que se sabe inválido.
 */

/** Código oficial normalizado: recorte, mayúsculas invariantes y sin espacios internos (`pe cll` → `PECLL`). */
export function normalizeGeoCode(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Nombre normalizado para buscar: recorte, espacios colapsados, mayúsculas y sin diacríticos (NFD y descarte de
 * marcas): `Áncash` → `ANCASH`, `Ñuñoa` → `NUNOA`. El nombre oficial se guarda y se muestra tal cual (RNF-GEO-03).
 */
export function normalizePlaceName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toUpperCase();
}

/** Largo máximo del segmento de ruta de una localidad, con su sufijo (API-MDM-003 0.14.0, D-1044). */
export const LOCALITY_SEGMENT_MAX = 35;

/** Segmento de una localidad cuyo nombre no deja letras ni dígitos. */
export const LOCALITY_SEGMENT_FALLBACK = 'LOCALIDAD';

function fitSegment(segment: string, length: number): string {
  return segment.slice(0, length).replace(/^-+|-+$/g, '');
}

/**
 * Segmento de ruta de una localidad, que no lleva código canónico (API-MDM-003 0.14.0, D-1044): el nombre sin tildes, en
 * mayúsculas y con un guion entre palabras («San José de Ñaña» → `SAN-JOSE-DE-NANA`), hasta 35 caracteres. Es la misma regla
 * que `PlacePathSegment.ForLocality` de `mdm-api`.
 */
export function localitySegment(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+/, '');
  const fitted = fitSegment(slug, LOCALITY_SEGMENT_MAX);
  return fitted.length === 0 ? LOCALITY_SEGMENT_FALLBACK : fitted;
}

/** El primer segmento libre entre los de los hermanos: el propio o con sufijo `-2`, `-3`…, sin pasar de 35 caracteres. */
export function freeLocalitySegment(segment: string, taken: ReadonlySet<string>): string {
  if (!taken.has(segment)) return segment;
  for (let number = 2; ; number += 1) {
    const suffix = `-${number}`;
    const candidate = fitSegment(segment, LOCALITY_SEGMENT_MAX - suffix.length) + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Longitudes del contrato. */
export const PLACE_NAME_MAX = 200;
export const GEO_REASON_MAX = 500;
export const SEARCH_NAME_MIN = 2;
export const SEARCH_NAME_MAX = 100;
export const MAX_LADDER_LEVELS = 6;

/** Estados UNECE utilizables en documentos. SUPUESTO hasta confirmarlo con operaciones y aduanas (G-628). */
export const USABLE_UNECE_STATUSES: readonly UneceStatus[] = ['AM', 'RL', 'AA', 'AC', 'AF', 'AI', 'AS', 'AQ'];

/** Funciones que no hacen utilizable un lugar en documentos (RN-GEO-08). */
const USABLE_FUNCTION_EXCLUSIONS: readonly TradeFunction[] = ['BORDER_CROSSING', 'NOT_OFFICIAL'];

/** `BORDER_CROSSING` solo llega por importación: no se asigna a mano (`geo.trade_location.function_deprecated`). */
export const ASSIGNABLE_TRADE_FUNCTIONS: readonly TradeFunction[] = [
  'SEAPORT',
  'RAIL',
  'ROAD',
  'AIRPORT',
  'POSTAL',
  'MULTIMODAL',
  'FIXED_TRANSPORT',
  'INLAND_WATERWAY',
  'SPECIAL_ECONOMIC_ZONE',
  'NOT_OFFICIAL',
];

/**
 * «Válido para documentos» (§3.6, RN-GEO-08): `Active`, estado UNECE utilizable y alguna función distinta de paso de
 * frontera y de no oficial. Lo deriva el servidor; la interfaz lo usa solo para explicar.
 */
export function isUsableInTradeDocuments(status: PlaceStatus, uneceStatus: UneceStatus | null, functions: readonly TradeFunction[]): boolean {
  if (status !== 'Active' || uneceStatus === null || !USABLE_UNECE_STATUSES.includes(uneceStatus)) return false;
  return functions.some((item) => !USABLE_FUNCTION_EXCLUSIONS.includes(item));
}

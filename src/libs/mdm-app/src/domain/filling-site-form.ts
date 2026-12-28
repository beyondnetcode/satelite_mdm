import {
  COORDINATE_DECIMALS,
  FILLING_CAPACITY_MAX,
  FILLING_CAPACITY_MIN,
  FILLING_SITE_ACCESS_REFERENCE_MAX,
  FILLING_SITE_CODE_MAX,
  FILLING_SITE_NAME_MAX,
  FILLING_SITE_OBSERVATIONS_MAX,
  FILLING_SITE_SCHEDULE_NOTES_MAX,
  FILLING_ZONE_CODE_MAX,
  FILLING_ZONE_NAME_MAX,
  FILLING_ZONE_OBSERVATIONS_MAX,
  GEOFENCE_RADIUS_MAX,
  GEOFENCE_RADIUS_MIN,
  LATITUDE_LIMIT,
  LONGITUDE_LIMIT,
  isDangerousGoodsSelectable,
  normalizeFillingCode,
  type AddFillingZoneRequest,
  type DangerousGoodsClass,
  type DangerousGoodsDivision,
  type FillingSite,
  type FillingSiteInput,
  type FillingZone,
  type FillingZoneInput,
  type OpenFillingSiteRequest,
} from '@mdm/contracts';
import { checkDate, isCivilDate } from './field-rules.ts';

/**
 * Formularios de lugar de llenado (F-03, F-04) y de zona (F-08, F-09), PROP-MDM-005 §3.4 y §4.2. Las reglas anticipan
 * las del contrato (`INV-PTY-24`, `INV-PTY-26`); el servidor decide igualmente. Devuelven el problema, no el texto.
 * Los números se escriben como texto: la persona puede usar coma o punto decimal.
 */

export interface FillingSiteDraft {
  readonly code: string;
  readonly name: string;
  readonly kindCode: string;
  /** `''`: hoy en Lima. */
  readonly validFrom: string;
  /** `''`: indefinido. */
  readonly validTo: string;
  readonly latitude: string;
  readonly longitude: string;
  readonly geofenceRadiusMeters: string;
  /** Sitio registrado donde está (ADR-MDM-003), `''` ninguno. */
  readonly locationId: string;
  readonly accessReference: string;
  readonly maxSimultaneousContainers: string;
  readonly acceptsReefer: boolean;
  readonly acceptsDangerousGoods: boolean;
  /** IMO admitidos (API-MDM-002 0.26.0 §5.10): vacía = cualquier IMO. Sin la marca, siempre vacía. */
  readonly acceptedDangerousGoodsCodes: readonly string[];
  readonly scheduleNotes: string;
  readonly observations: string;
}

/** Campos con error, en el orden del formulario (el del resumen de errores). */
export const FILLING_SITE_FIELDS = [
  'code',
  'name',
  'kindCode',
  'acceptedDangerousGoodsCodes',
  'maxSimultaneousContainers',
  'scheduleNotes',
  'accessReference',
  'latitude',
  'longitude',
  'geofenceRadiusMeters',
  'locationId',
  'validFrom',
  'validTo',
  'observations',
] as const;
export type FillingSiteField = (typeof FILLING_SITE_FIELDS)[number];

export type FillingIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long' }
  /** No es un número (o no es entero donde se pide uno). */
  | { readonly kind: 'number_format' }
  /** Fuera de `[min, max]`. */
  | { readonly kind: 'out_of_range'; readonly min: number; readonly max: number }
  /** Más de seis decimales (`decimal(9,6)`). */
  | { readonly kind: 'precision' }
  /** Uno de los dos ejes sin el otro (`INV-PTY-24`). */
  | { readonly kind: 'pair_required' }
  /** Radio sin punto (`INV-PTY-24`). */
  | { readonly kind: 'radius_without_point' }
  /** La capacidad del lugar es menor que la de alguna de sus zonas activas (`INV-PTY-26`). */
  | { readonly kind: 'below_zones'; readonly zoneMax: number }
  /** La capacidad de la zona supera la del lugar (`INV-PTY-26`). */
  | { readonly kind: 'exceeds_site'; readonly siteMax: number }
  /** El código ya está usado en lo cargado (`INV-PTY-21`, `INV-PTY-25`). */
  | { readonly kind: 'taken' }
  | { readonly kind: 'date_invalid' }
  | { readonly kind: 'before'; readonly from: string };

export type FillingSiteIssues = Partial<Record<FillingSiteField, FillingIssue>>;

const SITE_DRAFT_KEYS = [
  'code',
  'name',
  'kindCode',
  'validFrom',
  'validTo',
  'latitude',
  'longitude',
  'geofenceRadiusMeters',
  'locationId',
  'accessReference',
  'maxSimultaneousContainers',
  'acceptsReefer',
  'acceptsDangerousGoods',
  'scheduleNotes',
  'observations',
] as const satisfies ReadonlyArray<keyof FillingSiteDraft>;

export function emptyFillingSiteDraft(): FillingSiteDraft {
  return {
    code: '',
    name: '',
    kindCode: '',
    validFrom: '',
    validTo: '',
    latitude: '',
    longitude: '',
    geofenceRadiusMeters: '',
    locationId: '',
    accessReference: '',
    maxSimultaneousContainers: '',
    acceptsReefer: false,
    acceptsDangerousGoods: false,
    acceptedDangerousGoodsCodes: [],
    scheduleNotes: '',
    observations: '',
  };
}

const numberText = (value: number | null): string => (value === null ? '' : String(value));

/** Ubicación como texto de los campos: vacíos si el lugar no tiene punto. */
function locationTexts(location: FillingSite['location']): Pick<FillingSiteDraft, 'latitude' | 'longitude' | 'geofenceRadiusMeters'> {
  if (location === null) return { latitude: '', longitude: '', geofenceRadiusMeters: '' };
  return { latitude: String(location.latitude), longitude: String(location.longitude), geofenceRadiusMeters: numberText(location.geofenceRadiusMeters) };
}

export function draftFromFillingSite(site: FillingSite): FillingSiteDraft {
  return {
    code: site.code,
    name: site.name,
    kindCode: site.kindCode,
    validFrom: site.validFrom,
    validTo: site.validTo ?? '',
    ...locationTexts(site.location),
    locationId: site.locationId ?? '',
    accessReference: site.accessReference ?? '',
    maxSimultaneousContainers: numberText(site.maxSimultaneousContainers),
    acceptsReefer: site.acceptsReefer,
    acceptsDangerousGoods: site.acceptsDangerousGoods,
    acceptedDangerousGoodsCodes: site.acceptedDangerousGoodsCodes,
    scheduleNotes: site.scheduleNotes ?? '',
    observations: site.observations ?? '',
  };
}

export function isFillingSiteDraftDirty(initial: FillingSiteDraft, draft: FillingSiteDraft): boolean {
  return SITE_DRAFT_KEYS.some((key) => initial[key] !== draft[key]) || sortedCodes(initial.acceptedDangerousGoodsCodes).join() !== sortedCodes(draft.acceptedDangerousGoodsCodes).join();
}

const sortedCodes = (codes: readonly string[]): readonly string[] => [...new Set(codes)].toSorted((a, b) => a.localeCompare(b));

// --- IMO admitidos (API-MDM-002 0.26.0 §5.10) ---

/** «Admite carga peligrosa (IMO)»: apagarla vacía la lista, porque sin carga peligrosa no se precisan IMO. */
export function dangerousGoodsFlagChange(accepts: boolean): Pick<FillingSiteDraft, 'acceptsDangerousGoods'> & Partial<Pick<FillingSiteDraft, 'acceptedDangerousGoodsCodes'>> {
  return accepts ? { acceptsDangerousGoods: true } : { acceptsDangerousGoods: false, acceptedDangerousGoodsCodes: [] };
}

/** Una opción de «IMO admitidos»: `código · nombre`, rotulada con su categoría. */
export interface DangerousGoodsOption {
  readonly code: string;
  readonly name: string;
  readonly classCode: string;
  readonly className: string;
  /** `true`: no se ofrece hoy (inactivo o no vigente, él o su categoría); solo aparece si el lugar ya lo tenía. */
  readonly unavailable: boolean;
}

/**
 * Opciones del selector: los IMO activos y vigentes con su categoría activa y vigente (`isDangerousGoodsSelectable`),
 * por código, más los que el lugar ya tenía aunque ya no se ofrezcan (se conservan y se marcan, §5.10). Un código que
 * ya no está en el catálogo se conserva con su código como nombre.
 */
export function dangerousGoodsOptions(divisions: readonly DangerousGoodsDivision[], classes: readonly DangerousGoodsClass[], today: string, current: readonly string[]): readonly DangerousGoodsOption[] {
  const classOf = new Map(classes.map((cls) => [cls.code, cls]));
  const options = divisions.flatMap((division) => {
    const cls = classOf.get(division.classCode);
    const selectable = cls !== undefined && isDangerousGoodsSelectable({ ...division, class: cls }, today);
    if (!selectable && !current.includes(division.code)) return [];
    return [{ code: division.code, name: division.name, classCode: division.classCode, className: cls?.name ?? division.classCode, unavailable: !selectable }];
  });
  const missing = current.filter((code) => !divisions.some((division) => division.code === code)).map((code) => ({ code, name: code, classCode: code.slice(0, 1), className: code.slice(0, 1), unavailable: true }));
  return [...options, ...missing].toSorted((a, b) => a.code.localeCompare(b.code));
}

// --- Números escritos como texto ---

const DECIMAL = /^[+-]?\d+(?:[.,]\d+)?$/;
const INTEGER = /^\d+$/;

/** «-14,0678» o «-14.0678» → -14.0678; vacío → `null`; lo que no es número → `undefined`. */
export function parseDecimal(value: string): number | null | undefined {
  const clean = value.trim().replace(/\s+/g, '');
  if (clean === '') return null;
  return DECIMAL.test(clean) ? Number(clean.replace(',', '.')) : undefined;
}

function decimalsOf(value: string): number {
  const clean = value.trim().replace(',', '.');
  const dot = clean.indexOf('.');
  return dot === -1 ? 0 : clean.length - dot - 1;
}

/** Entero positivo escrito como texto; vacío → `null`; lo demás → `undefined`. */
export function parseWholeNumber(value: string): number | null | undefined {
  const clean = value.trim();
  if (clean === '') return null;
  return INTEGER.test(clean) ? Number(clean) : undefined;
}

function checkLength(value: string, max: number, required: boolean): FillingIssue | undefined {
  const clean = value.trim();
  if (clean === '') return required ? { kind: 'required' } : undefined;
  return clean.length > max ? { kind: 'too_long' } : undefined;
}

function checkWhole(value: string, min: number, max: number): FillingIssue | undefined {
  const parsed = parseWholeNumber(value);
  if (parsed === null) return undefined;
  if (parsed === undefined) return { kind: 'number_format' };
  return parsed < min || parsed > max ? { kind: 'out_of_range', min, max } : undefined;
}

export function checkCoordinate(value: string, limit: number): FillingIssue | undefined {
  const parsed = parseDecimal(value);
  if (parsed === null) return undefined;
  if (parsed === undefined) return { kind: 'number_format' };
  if (Math.abs(parsed) > limit) return { kind: 'out_of_range', min: -limit, max: limit };
  return decimalsOf(value) > COORDINATE_DECIMALS ? { kind: 'precision' } : undefined;
}

/** Ubicación completa o ausente (`INV-PTY-24`): latitud y longitud juntas, en rango; el radio solo con punto. */
function checkLocation(draft: FillingSiteDraft): Readonly<Record<'latitude' | 'longitude' | 'geofenceRadiusMeters', FillingIssue | undefined>> {
  const latitude = checkCoordinate(draft.latitude, LATITUDE_LIMIT);
  const longitude = checkCoordinate(draft.longitude, LONGITUDE_LIMIT);
  const hasLatitude = draft.latitude.trim() !== '';
  const hasLongitude = draft.longitude.trim() !== '';
  const hasRadius = draft.geofenceRadiusMeters.trim() !== '';
  const radius = !hasLatitude && !hasLongitude && hasRadius ? { kind: 'radius_without_point' as const } : checkWhole(draft.geofenceRadiusMeters, GEOFENCE_RADIUS_MIN, GEOFENCE_RADIUS_MAX);
  return {
    latitude: latitude ?? (!hasLatitude && hasLongitude ? { kind: 'pair_required' } : undefined),
    longitude: longitude ?? (hasLatitude && !hasLongitude ? { kind: 'pair_required' } : undefined),
    geofenceRadiusMeters: radius,
  };
}

function checkDates(draft: Pick<FillingSiteDraft, 'validFrom' | 'validTo'>, today: string): Pick<FillingSiteIssues, 'validFrom' | 'validTo'> {
  const from = draft.validFrom === '' ? today : draft.validFrom;
  const validFrom = checkDate(draft.validFrom, { required: false, notBefore: null });
  const validTo = checkDate(draft.validTo, { required: false, notBefore: isCivilDate(from) ? from : null });
  return {
    ...(validFrom === null ? {} : { validFrom: { kind: 'date_invalid' } }),
    ...(validTo === null ? {} : { validTo: validTo.kind === 'before' ? validTo : { kind: 'date_invalid' } }),
  };
}

/** Capacidad del lugar (1..99) y, si la declara, no menor que la de sus zonas activas (`INV-PTY-26`). */
function checkSiteCapacity(value: string, zones: readonly FillingZone[]): FillingIssue | undefined {
  const issue = checkWhole(value, FILLING_CAPACITY_MIN, FILLING_CAPACITY_MAX);
  if (issue !== undefined) return issue;
  const capacity = parseWholeNumber(value);
  const zoneMax = Math.max(0, ...zones.filter((zone) => zone.status === 'Active').map((zone) => zone.maxSimultaneousContainers ?? 0));
  return typeof capacity === 'number' && capacity < zoneMax ? { kind: 'below_zones', zoneMax } : undefined;
}

export interface FillingSiteRules {
  readonly today: string;
  /** Al abrir: códigos ya usados en la Party que están cargados (`INV-PTY-21`). Al editar, el código no se valida. */
  readonly takenCodes: ReadonlySet<string> | null;
  /** Zonas del lugar que se edita (para `INV-PTY-26`); vacío al abrir. */
  readonly zones: readonly FillingZone[];
}

function checkCode(code: string, takenCodes: ReadonlySet<string> | null): FillingIssue | undefined {
  if (takenCodes === null) return undefined;
  return checkLength(code, FILLING_SITE_CODE_MAX, true) ?? (takenCodes.has(normalizeFillingCode(code)) ? { kind: 'taken' } : undefined);
}

export function validateFillingSiteDraft(draft: FillingSiteDraft, rules: FillingSiteRules): FillingSiteIssues {
  const issues: Partial<Record<FillingSiteField, FillingIssue | undefined>> = {
    code: checkCode(draft.code, rules.takenCodes),
    name: checkLength(draft.name, FILLING_SITE_NAME_MAX, true),
    kindCode: draft.kindCode === '' ? { kind: 'required' } : undefined,
    maxSimultaneousContainers: checkSiteCapacity(draft.maxSimultaneousContainers, rules.zones),
    scheduleNotes: checkLength(draft.scheduleNotes, FILLING_SITE_SCHEDULE_NOTES_MAX, false),
    accessReference: checkLength(draft.accessReference, FILLING_SITE_ACCESS_REFERENCE_MAX, false),
    ...checkLocation(draft),
    ...checkDates(draft, rules.today),
    observations: checkLength(draft.observations, FILLING_SITE_OBSERVATIONS_MAX, false),
  };
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue !== undefined));
}

const textOrNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

/** Número ya validado; lo que no lo es viaja como `null` (solo se llama tras validar). */
const numberOrNull = (value: number | null | undefined): number | null => (typeof value === 'number' ? value : null);

/** Cuerpo de F-04 (y base de F-03): lo vacío viaja como `null`; la ubicación, completa o `null`. El sitio registrado solo viaja si cambia. */
export function toFillingSiteInput(draft: FillingSiteDraft, savedLocationId: string | null = null): FillingSiteInput {
  const latitude = numberOrNull(parseDecimal(draft.latitude));
  const longitude = numberOrNull(parseDecimal(draft.longitude));
  return {
    name: draft.name.trim(),
    kindCode: draft.kindCode,
    validFrom: draft.validFrom === '' ? null : draft.validFrom,
    validTo: draft.validTo === '' ? null : draft.validTo,
    location: latitude === null || longitude === null ? null : { latitude, longitude, geofenceRadiusMeters: numberOrNull(parseWholeNumber(draft.geofenceRadiusMeters)) },
    ...(draft.locationId === (savedLocationId ?? '') ? {} : { locationId: textOrNull(draft.locationId) }),
    accessReference: textOrNull(draft.accessReference),
    maxSimultaneousContainers: numberOrNull(parseWholeNumber(draft.maxSimultaneousContainers)),
    acceptsReefer: draft.acceptsReefer,
    acceptsDangerousGoods: draft.acceptsDangerousGoods,
    // Sin la marca la lista va vacía (`422` `filling_site.dangerous_goods_not_accepted`); vacía es «cualquier IMO».
    acceptedDangerousGoodsCodes: draft.acceptsDangerousGoods ? sortedCodes(draft.acceptedDangerousGoodsCodes) : [],
    scheduleNotes: textOrNull(draft.scheduleNotes),
    observations: textOrNull(draft.observations),
  };
}

/** Cuerpo de F-03: el código se envía recortado; el servidor lo normaliza (y la interfaz muestra cómo quedará). */
export function toOpenFillingSiteRequest(draft: FillingSiteDraft): OpenFillingSiteRequest {
  return { code: draft.code.trim(), ...toFillingSiteInput(draft) };
}

// --- Zona ---

export interface FillingZoneDraft {
  readonly code: string;
  readonly name: string;
  readonly maxSimultaneousContainers: string;
  readonly observations: string;
}

export const FILLING_ZONE_FIELDS = ['code', 'name', 'maxSimultaneousContainers', 'observations'] as const;
export type FillingZoneField = (typeof FILLING_ZONE_FIELDS)[number];
export type FillingZoneIssues = Partial<Record<FillingZoneField, FillingIssue>>;

export function emptyFillingZoneDraft(): FillingZoneDraft {
  return { code: '', name: '', maxSimultaneousContainers: '', observations: '' };
}

export function draftFromFillingZone(zone: FillingZone): FillingZoneDraft {
  return { code: zone.code, name: zone.name, maxSimultaneousContainers: numberText(zone.maxSimultaneousContainers), observations: zone.observations ?? '' };
}

export function isFillingZoneDraftDirty(initial: FillingZoneDraft, draft: FillingZoneDraft): boolean {
  return FILLING_ZONE_FIELDS.some((key) => initial[key] !== draft[key]);
}

export interface FillingZoneRules {
  /** Al añadir: códigos de las zonas del lugar (`INV-PTY-25`); al editar, `null` (el código no cambia). */
  readonly takenCodes: ReadonlySet<string> | null;
  /** Capacidad del lugar, si la declara (`INV-PTY-26`). */
  readonly siteMax: number | null;
}

function checkZoneCapacity(value: string, siteMax: number | null): FillingIssue | undefined {
  const issue = checkWhole(value, FILLING_CAPACITY_MIN, FILLING_CAPACITY_MAX);
  if (issue !== undefined) return issue;
  const capacity = parseWholeNumber(value);
  return siteMax !== null && typeof capacity === 'number' && capacity > siteMax ? { kind: 'exceeds_site', siteMax } : undefined;
}

export function validateFillingZoneDraft(draft: FillingZoneDraft, rules: FillingZoneRules): FillingZoneIssues {
  const code =
    rules.takenCodes === null
      ? undefined
      : (checkLength(draft.code, FILLING_ZONE_CODE_MAX, true) ?? (rules.takenCodes.has(normalizeFillingCode(draft.code)) ? { kind: 'taken' as const } : undefined));
  const issues: Partial<Record<FillingZoneField, FillingIssue | undefined>> = {
    code,
    name: checkLength(draft.name, FILLING_ZONE_NAME_MAX, true),
    maxSimultaneousContainers: checkZoneCapacity(draft.maxSimultaneousContainers, rules.siteMax),
    observations: checkLength(draft.observations, FILLING_ZONE_OBSERVATIONS_MAX, false),
  };
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue !== undefined));
}

export function toFillingZoneInput(draft: FillingZoneDraft): FillingZoneInput {
  return { name: draft.name.trim(), maxSimultaneousContainers: numberOrNull(parseWholeNumber(draft.maxSimultaneousContainers)), observations: textOrNull(draft.observations) };
}

export function toAddFillingZoneRequest(draft: FillingZoneDraft): AddFillingZoneRequest {
  return { code: draft.code.trim(), ...toFillingZoneInput(draft) };
}

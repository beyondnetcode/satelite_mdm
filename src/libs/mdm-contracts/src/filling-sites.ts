import type { CatalogPage } from './catalogs.ts';
import type { CreatedResponse, ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import { DANGEROUS_GOODS_DIVISION_CODE_PATTERN } from './dangerous-goods.ts';
import { absentAs, absentAsNull, array, boolean, civilDate, failure, instant, integer, nullable, object, oneOf, success, text, uuid, type Parser } from './parse.ts';
import { actor, auditShape, catalogCode, partyCode, type Audit } from './party.ts';
import type { ReasonRequest } from './requests.ts';

/**
 * Lugares y zonas de llenado del establecimiento (F-01 a F-15 y C-26, API-MDM-002 0.23.0 §3.12), diseño aceptado PROP-MDM-005
 * (D-961): hijos del `Establishment` DENTRO del agregado `Party`. No tienen versión propia: cada escritura lleva el
 * `If-Match` de la Party y la sube. El lugar hereda la dirección del establecimiento (no tiene dirección propia).
 */

export const FILLING_SITE_STATUSES = ['Active', 'Inactive', 'Closed'] as const;
export type FillingSiteStatus = (typeof FILLING_SITE_STATUSES)[number];

export const FILLING_ZONE_STATUSES = ['Active', 'Inactive'] as const;
export type FillingZoneStatus = (typeof FILLING_ZONE_STATUSES)[number];

/** Filtro `status` de F-01 y F-12; `null` (ausente) son todos. */
export const FILLING_SITE_STATUS_FILTERS = ['active', 'inactive', 'closed'] as const;
export type FillingSiteStatusFilter = (typeof FILLING_SITE_STATUS_FILTERS)[number];

/** Longitudes y rangos del contrato (PROP-MDM-005 §3.4). */
export const FILLING_SITE_CODE_MAX = 100;
export const FILLING_SITE_NAME_MAX = 200;
export const FILLING_SITE_ACCESS_REFERENCE_MAX = 300;
export const FILLING_SITE_SCHEDULE_NOTES_MAX = 500;
export const FILLING_SITE_OBSERVATIONS_MAX = 1000;
export const FILLING_ZONE_CODE_MAX = 50;
export const FILLING_ZONE_NAME_MAX = 200;
export const FILLING_ZONE_OBSERVATIONS_MAX = 1000;
/** Contenedores que se pueden llenar a la vez, en el lugar y en la zona. */
export const FILLING_CAPACITY_MIN = 1;
export const FILLING_CAPACITY_MAX = 99;
/** Radio de la geocerca, en metros: solo con punto. */
export const GEOFENCE_RADIUS_MIN = 10;
export const GEOFENCE_RADIUS_MAX = 5000;
/** WGS 84 en grados decimales con hasta seis decimales (`decimal(9,6)`). */
export const LATITUDE_LIMIT = 90;
export const LONGITUDE_LIMIT = 180;
export const COORDINATE_DECIMALS = 6;
/** F-13: como mucho 50 ids por lote (`validation.too_many_ids`). */
export const FILLING_SITE_BATCH_MAX = 50;

/** Código del lugar o de la zona normalizado como el del establecimiento: recorte, mayúsculas y espacios por `_`. */
export function normalizeFillingCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '_');
}

/** ¿Está la latitud dentro de ±90 (`INV-PTY-24`)? */
export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= LATITUDE_LIMIT;
}

/** ¿Está la longitud dentro de ±180 (`INV-PTY-24`)? */
export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= LONGITUDE_LIMIT;
}

/** ¿Cabe el número en `decimal(9,6)`: como mucho seis decimales? */
export function hasCoordinatePrecision(value: number): boolean {
  return Number.isFinite(value) && Math.abs(Math.round(value * 10 ** COORDINATE_DECIMALS) - value * 10 ** COORDINATE_DECIMALS) < 1e-6;
}

/** Tipo de lugar de llenado (catálogo de solo lectura, DA-08): `PACKING_PLANT`, `WAREHOUSE`, `FIELD`, `OTHER`. */
export interface FillingSiteKind {
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
}

/** Punto WGS 84 con su geocerca opcional; los dos ejes o ninguno (`INV-PTY-24`). */
export interface FillingSiteLocation {
  readonly latitude: number;
  readonly longitude: number;
  readonly geofenceRadiusMeters: number | null;
}

/** Zona de llenado: sector físico dentro del lugar (andén, patio, línea). Sin cierre terminal: `Active` ⇄ `Inactive`. */
export interface FillingZone {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: FillingZoneStatus;
  readonly maxSimultaneousContainers: number | null;
  readonly observations: string | null;
}

/** Lugar de llenado en lectura (F-01, F-02), con sus zonas. */
export interface FillingSite extends Audit {
  readonly id: string;
  readonly partyId: string;
  readonly establishmentId: string;
  readonly code: string;
  readonly name: string;
  readonly kindCode: string;
  readonly status: FillingSiteStatus;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** `Active` y dentro de su vigencia hoy (fecha de Lima): la vigencia no es el estado. */
  readonly isCurrent: boolean;
  readonly location: FillingSiteLocation | null;
  /** Ubicación registrada del lugar (ADR-MDM-003); la geocerca sigue siendo del lugar. `null` si no la tiene. */
  readonly locationId: string | null;
  readonly accessReference: string | null;
  readonly maxSimultaneousContainers: number | null;
  readonly acceptsReefer: boolean;
  readonly acceptsDangerousGoods: boolean;
  /**
   * IMO admitidos (0.26.0, §5.10): códigos del catálogo de clases IMO, ordenados y sin repetir. Vacía = «sin precisar»
   * (con `acceptsDangerousGoods`, cualquier IMO). Un código desactivado después se conserva: la interfaz lo marca.
   */
  readonly acceptedDangerousGoodsCodes: readonly string[];
  readonly scheduleNotes: string | null;
  readonly observations: string | null;
  readonly closedAt: string | null;
  readonly closedBy: string | null;
  readonly zones: readonly FillingZone[];
}

/** Cuerpo de F-04 (y base de F-03): todo lo editable; el código y el establecimiento son inmutables. */
export interface FillingSiteInput {
  readonly name: string;
  readonly kindCode: string;
  /** Por defecto, hoy en Lima. */
  readonly validFrom: string | null;
  /** Inclusivo; `null` es indefinido. */
  readonly validTo: string | null;
  readonly location: FillingSiteLocation | null;
  /** Omitida, no cambia; `null`, la quita. */
  readonly locationId?: string | null;
  readonly accessReference: string | null;
  readonly maxSimultaneousContainers: number | null;
  readonly acceptsReefer: boolean;
  readonly acceptsDangerousGoods: boolean;
  /**
   * Opcional (0.26.0, §5.10): ausente o vacía es «sin precisar». Con `acceptsDangerousGoods: false` debe ir vacía
   * (`422` `filling_site.dangerous_goods_not_accepted`); cada código, del catálogo y activo al añadirlo.
   */
  readonly acceptedDangerousGoodsCodes?: readonly string[];
  readonly scheduleNotes: string | null;
  readonly observations: string | null;
}

/** F-03: el código se normaliza en el servidor; único en la Party e inmutable (`INV-PTY-21`). */
export interface OpenFillingSiteRequest extends FillingSiteInput {
  readonly code: string;
}

/** F-09 (y base de F-08). */
export interface FillingZoneInput {
  readonly name: string;
  readonly maxSimultaneousContainers: number | null;
  readonly observations: string | null;
}

/** F-08: el código es único en su lugar e inmutable (`INV-PTY-25`). */
export interface AddFillingZoneRequest extends FillingZoneInput {
  readonly code: string;
}

/** F-12: exige `partyId` o `code` (`422` `validation.filter_required`, ADR-0283). Pagina por cursor (ADR-0261). */
export interface FillingSiteQuery {
  readonly partyId: string | null;
  readonly code: string | null;
  readonly establishmentId: string | null;
  readonly status: FillingSiteStatusFilter | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** F-14: lugares cuyo establecimiento está en el lugar de Geografía o en sus descendientes. */
export interface FillingSiteByPlaceQuery {
  readonly limit: number;
  readonly cursor: string | null;
}

/** Página por cursor (ADR-0261): sin total. */
export interface FillingSitePage {
  readonly items: readonly FillingSite[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** F-13: los ids que no existen se omiten. */
export interface FillingSiteBatch {
  readonly items: readonly FillingSite[];
}

/** Número finito dentro de un rango cerrado (las coordenadas no son enteras). */
function decimal(min: number, max: number): Parser<number> {
  return (input, path) =>
    typeof input === 'number' && Number.isFinite(input) && input >= min && input <= max ? success(input) : failure(path, `número de ${String(min)} a ${String(max)}`);
}

export const parseFillingSiteKind: Parser<FillingSiteKind> = object<FillingSiteKind>({
  code: catalogCode,
  name: text({ min: 1, max: 200 }),
  isActive: boolean,
});

export const parseFillingSiteLocation: Parser<FillingSiteLocation> = object<FillingSiteLocation>({
  latitude: decimal(-LATITUDE_LIMIT, LATITUDE_LIMIT),
  longitude: decimal(-LONGITUDE_LIMIT, LONGITUDE_LIMIT),
  geofenceRadiusMeters: absentAsNull(integer(GEOFENCE_RADIUS_MIN, GEOFENCE_RADIUS_MAX)),
});

const capacity = absentAsNull(integer(FILLING_CAPACITY_MIN, FILLING_CAPACITY_MAX));

export const parseFillingZone: Parser<FillingZone> = object<FillingZone>({
  id: uuid,
  code: text({ min: 1, max: FILLING_ZONE_CODE_MAX }),
  name: text({ min: 1, max: FILLING_ZONE_NAME_MAX }),
  status: oneOf(FILLING_ZONE_STATUSES),
  maxSimultaneousContainers: capacity,
  observations: absentAsNull(text({ max: FILLING_ZONE_OBSERVATIONS_MAX })),
});

/** Lector tolerante: el servidor puede omitir un opcional sin valor (D-053); ausente se lee `null`. */
export const parseFillingSite: Parser<FillingSite> = object<FillingSite>({
  ...auditShape,
  id: uuid,
  partyId: uuid,
  establishmentId: uuid,
  code: partyCode,
  name: text({ min: 1, max: FILLING_SITE_NAME_MAX }),
  kindCode: catalogCode,
  status: oneOf(FILLING_SITE_STATUSES),
  validFrom: civilDate,
  validTo: absentAsNull(civilDate),
  isCurrent: boolean,
  location: absentAsNull(parseFillingSiteLocation),
  locationId: absentAsNull(uuid),
  accessReference: absentAsNull(text({ max: FILLING_SITE_ACCESS_REFERENCE_MAX })),
  maxSimultaneousContainers: capacity,
  acceptsReefer: boolean,
  acceptsDangerousGoods: boolean,
  // Siempre presente en 0.26.0; un servidor anterior la omite y se lee «sin precisar».
  acceptedDangerousGoodsCodes: absentAs(array(text({ min: 1, max: 3, pattern: DANGEROUS_GOODS_DIVISION_CODE_PATTERN })), []),
  scheduleNotes: absentAsNull(text({ max: FILLING_SITE_SCHEDULE_NOTES_MAX })),
  observations: absentAsNull(text({ max: FILLING_SITE_OBSERVATIONS_MAX })),
  closedAt: absentAsNull(instant),
  closedBy: absentAsNull(actor),
  zones: array(parseFillingZone),
});

/** F-01 y F-02 de un establecimiento: además de la forma, que cada lugar sea de esa Party y de ese establecimiento. */
function ownedBy(partyId: string, establishmentId: string): (site: FillingSite) => string | null {
  return (site) => (site.partyId !== partyId ? 'partyId' : site.establishmentId !== establishmentId ? 'establishmentId' : null);
}

export function parseFillingSitesOf(partyId: string, establishmentId: string): Parser<readonly FillingSite[]> {
  const foreignField = ownedBy(partyId, establishmentId);
  return (input, path) => {
    const result = array(parseFillingSite)(input, path);
    if (!result.ok) return result;
    const index = result.value.findIndex((site) => foreignField(site) !== null);
    const site = result.value[index];
    return site === undefined ? result : failure(`${path}[${String(index)}].${foreignField(site) ?? 'id'}`, 'el lugar de esta Party y de este establecimiento');
  };
}

export function parseFillingSiteOf(partyId: string, establishmentId: string): Parser<FillingSite> {
  const foreignField = ownedBy(partyId, establishmentId);
  return (input, path) => {
    const result = parseFillingSite(input, path);
    if (!result.ok) return result;
    const field = foreignField(result.value);
    return field === null ? result : failure(`${path}.${field}`, 'el lugar de esta Party y de este establecimiento');
  };
}

export const parseFillingSitePage: Parser<FillingSitePage> = object<FillingSitePage>({
  items: array(parseFillingSite),
  nextCursor: nullable(text({ min: 1, max: 500 })),
  hasMore: boolean,
});

export const parseFillingSiteBatch: Parser<FillingSiteBatch> = object<FillingSiteBatch>({ items: array(parseFillingSite, FILLING_SITE_BATCH_MAX) });

/** Ruta de un lugar: `/parties/{partyId}/establishments/{establishmentId}/filling-sites/{fillingSiteId}`. */
export interface FillingSiteRef {
  readonly partyId: string;
  readonly establishmentId: string;
  readonly fillingSiteId: string;
}

/** Ruta de una zona: la del lugar y `/zones/{zoneId}`. */
export interface FillingZoneRef extends FillingSiteRef {
  readonly zoneId: string;
}

/**
 * Puerto de los lugares y zonas de llenado. Toda escritura lleva la versión de la Party (`If-Match`) y la sube. Leer
 * exige `party.read`; escribir, `party.maintain` (PROP-MDM-005 §4.4, DA-06; supuesto G-622).
 */
export interface FillingSiteGateway {
  /** F-01: lugares del establecimiento con sus zonas; `null` son todos. */
  listFillingSites(partyId: string, establishmentId: string, status: FillingSiteStatusFilter | null, options?: ReadOptions): Promise<readonly FillingSite[]>;
  /** F-02. */
  getFillingSite(ref: FillingSiteRef, options?: ReadOptions): Promise<FillingSite>;
  /** F-03: exige la Party `Active` y el establecimiento abierto. */
  openFillingSite(partyId: string, establishmentId: string, request: OpenFillingSiteRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  /** F-04: reemplaza lo editable. */
  changeFillingSite(ref: FillingSiteRef, request: FillingSiteInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** F-05: reversible; motivo opcional. */
  deactivateFillingSite(ref: FillingSiteRef, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** F-06: exige la Party `Active` y el establecimiento abierto; motivo opcional. */
  reactivateFillingSite(ref: FillingSiteRef, request: ReasonRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** F-07: cierra (terminal) y desactiva sus zonas. Sin cuerpo, como P-22. */
  closeFillingSite(ref: FillingSiteRef, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** F-08: exige la Party `Active` y el lugar no cerrado. */
  addFillingZone(ref: FillingSiteRef, request: AddFillingZoneRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  /** F-09: nombre, capacidad y observaciones. */
  changeFillingZone(ref: FillingZoneRef, request: FillingZoneInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** F-10. Sin cuerpo: la zona no guarda motivo. */
  deactivateFillingZone(ref: FillingZoneRef, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** F-11: exige el lugar no cerrado. Sin cuerpo. */
  reactivateFillingZone(ref: FillingZoneRef, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** F-15: una zona (destino del `Location` de F-08). */
  getFillingZone(ref: FillingZoneRef, options?: ReadOptions): Promise<FillingZone>;
  /** F-12: búsqueda transversal por cursor; exige `partyId` o `code`. */
  searchFillingSites(query: FillingSiteQuery, options?: ReadOptions): Promise<FillingSitePage>;
  /** F-13: hasta 50 ids. */
  getFillingSitesBatch(ids: readonly string[], options?: ReadOptions): Promise<FillingSiteBatch>;
  /** F-14: `404` si el lugar no existe en Geografía. */
  listFillingSitesByPlace(placeId: string, query: FillingSiteByPlaceQuery, options?: ReadOptions): Promise<FillingSitePage>;
  /** Catálogo de tipos de lugar (solo lectura). */
  listFillingSiteKinds(options?: ReadOptions): Promise<CatalogPage<FillingSiteKind>>;
}

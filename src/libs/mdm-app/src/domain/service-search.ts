import {
  DEFAULT_PAGE_SIZE,
  SERVICE_STATUSES,
  USAGE_KINDS,
  type ServiceQuery,
  type ServiceStatus,
  type ServiceSummary,
  type ServiceUsageAssignmentSearchItem,
  type UsageKind,
} from '@mdm/contracts';

/**
 * Búsqueda de P-SRV-01 como estado de la dirección (UI-MDM-003 §2, como SU-MDM-13): se puede guardar y compartir. Lo
 * que llega por la URL es entrada no confiable: se valida campo a campo y lo desconocido vuelve al valor por defecto.
 * Parámetros y valores en español porque son parte de la URL (D-025).
 */

export const SERVICE_PAGE_SIZES = [10, 20, 50] as const;
export type ServicePageSize = (typeof SERVICE_PAGE_SIZES)[number];

export interface ServiceSearch {
  /** Texto contenido en código o nombre; `''` sin texto. */
  readonly text: string;
  readonly usageKind: UsageKind | null;
  /** `null`: todos menos los descartados. */
  readonly status: ServiceStatus | null;
  readonly categoryCode: string | null;
  /** Unidad de medida del servicio. `null`: no acota. Opcional: el alta puede definir el servicio con una, y el listado la ofrece igual. */
  readonly unitOfMeasureCode: string | null;
  /** «Servicio integral»: `true` solo los SIL, `false` los demás, `null` todos. Cuenta como filtro que acota (ADR-0283). */
  readonly integrated: boolean | null;
  /** Bandeja del aprobador (`activationPending=true`). */
  readonly pendingOnly: boolean;
  /** Empresa interna. Basta ella para pedir sus servicios (S-28). La unidad y la sede, si vienen, acotan. */
  readonly partyId: string | null;
  readonly businessUnitCode: string | null;
  /** Sede de esa empresa. Si viene, deja solo las asociaciones que la listan. */
  readonly establishmentId: string | null;
  /**
   * Sábana: una grilla con todos los servicios. No consulta hasta que el usuario la marca (ADR-0283).
   * Los demás criterios, si vienen, la acotan.
   */
  readonly sheet: boolean;
  readonly page: number;
  readonly pageSize: ServicePageSize;
}

export const EMPTY_SERVICE_SEARCH: ServiceSearch = {
  text: '',
  usageKind: null,
  status: null,
  categoryCode: null,
  unitOfMeasureCode: null,
  integrated: null,
  pendingOnly: false,
  partyId: null,
  businessUnitCode: null,
  establishmentId: null,
  sheet: false,
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

export const USAGE_PARAM: Readonly<Record<UsageKind, string>> = { SALE: 'sale', PURCHASE: 'purchase' };

export const SERVICE_STATUS_PARAM: Readonly<Record<ServiceStatus, string>> = {
  Draft: 'draft',
  Active: 'active',
  Blocked: 'blocked',
  Discontinued: 'discontinued',
  Discarded: 'discarded',
};

const MAX_TEXT = 200;
const CATALOG_CODE = /^[A-Z0-9_-]{1,50}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidOf(value: string | null): string | null {
  return value !== null && UUID.test(value) ? value : null;
}

function catalogCodeOf(value: string | null): string | null {
  return value !== null && CATALOG_CODE.test(value) ? value : null;
}

/** `si` / `no` de la URL; cualquier otro valor es «Todos». */
function yesNoOf(value: string | null): boolean | null {
  if (value === 'yes') return true;
  return value === 'no' ? false : null;
}

function keyOf<K extends string>(keys: readonly K[], record: Readonly<Record<K, string>>, value: string | null): K | null {
  return keys.find((key) => record[key] === value) ?? null;
}

function positiveInteger(value: string | null): number {
  const number = Number(value);
  return value !== null && Number.isInteger(number) && number >= 1 ? number : 1;
}

export function parseServiceSearch(params: URLSearchParams): ServiceSearch {
  return {
    text: (params.get('q') ?? '').trim().slice(0, MAX_TEXT),
    usageKind: keyOf(USAGE_KINDS, USAGE_PARAM, params.get('usage')),
    status: keyOf(SERVICE_STATUSES, SERVICE_STATUS_PARAM, params.get('status')),
    categoryCode: catalogCodeOf(params.get('category')),
    unitOfMeasureCode: catalogCodeOf(params.get('unit-of-measure')),
    integrated: yesNoOf(params.get('integrated')),
    pendingOnly: params.get('pending') === 'yes',
    partyId: uuidOf(params.get('company')),
    businessUnitCode: catalogCodeOf(params.get('business-unit')),
    establishmentId: uuidOf(params.get('establishment')),
    sheet: params.get('sheet') === 'yes',
    page: positiveInteger(params.get('page')),
    pageSize: SERVICE_PAGE_SIZES.find((size) => String(size) === params.get('page-size')) ?? DEFAULT_PAGE_SIZE,
  };
}

function putParam(params: URLSearchParams, key: string, value: string | null): void {
  if (value !== null && value !== '') params.set(key, value);
}

/** Criterios del catálogo que van en la dirección. */
function putCatalogParams(params: URLSearchParams, search: ServiceSearch): void {
  putParam(params, 'q', search.text);
  putParam(params, 'usage', search.usageKind === null ? null : USAGE_PARAM[search.usageKind]);
  putParam(params, 'status', search.status === null ? null : SERVICE_STATUS_PARAM[search.status]);
  putParam(params, 'category', search.categoryCode);
  putParam(params, 'unit-of-measure', search.unitOfMeasureCode);
  putParam(params, 'integrated', search.integrated === null ? null : search.integrated ? 'yes' : 'no');
}

/** Criterios del corte y de la página que van en la dirección. */
function putSliceParams(params: URLSearchParams, search: ServiceSearch): void {
  putParam(params, 'pending', search.pendingOnly ? 'yes' : null);
  putParam(params, 'company', search.partyId);
  putParam(params, 'business-unit', search.businessUnitCode);
  putParam(params, 'establishment', search.establishmentId);
  putParam(params, 'sheet', search.sheet ? 'yes' : null);
  putParam(params, 'page', search.page === 1 ? null : String(search.page));
  putParam(params, 'page-size', search.pageSize === DEFAULT_PAGE_SIZE ? null : String(search.pageSize));
}

/** A la URL solo va lo que difiere del valor por defecto. */
export function toServiceSearchParams(search: ServiceSearch): URLSearchParams {
  const params = new URLSearchParams();
  putCatalogParams(params, search);
  putSliceParams(params, search);
  return params;
}

/** Empresa o unidad: con una basta para pedir S-28. La sede sola no es filtro mínimo. */
export function hasSliceFilters(search: ServiceSearch): boolean {
  return search.partyId !== null || search.businessUnitCode !== null;
}

/** S-28 acepta empresa o unidad. El uso, si viene, va en la petición (AND). Unidad y sede se resuelven en cliente. */
export function isSliceReady(search: ServiceSearch): boolean {
  return hasSliceFilters(search);
}

/**
 * Criterios fijos, todos a la vez (AND): texto, uso, empresa interna y la bandeja de pendientes.
 * Criterios dinámicos, cualquiera de los marcados (OR): estado, categoría, servicio integral, unidad y sede.
 * Las dos familias se aplican juntas: fijos AND (dinámicos OR). Sin dinámicos, el OR no acota.
 */
export interface JointService {
  readonly code: string;
  readonly name: string;
  readonly status: ServiceStatus;
  readonly categoryCode: string;
  readonly integrated: boolean;
  readonly activationPending: boolean;
  readonly usageKinds: readonly UsageKind[];
}

export interface JointAssignment extends JointService {
  readonly usageKind: UsageKind;
  readonly partyId: string;
  readonly businessUnitCode: string;
  readonly establishmentIds: readonly string[];
}

export type DynamicCriterion = 'status' | 'category' | 'integrated' | 'unit' | 'site';

export function dynamicCriteria(search: ServiceSearch): readonly DynamicCriterion[] {
  const criteria: DynamicCriterion[] = [];
  if (search.status !== null) criteria.push('status');
  if (search.categoryCode !== null) criteria.push('category');
  if (search.integrated !== null) criteria.push('integrated');
  if (search.businessUnitCode !== null) criteria.push('unit');
  if (search.establishmentId !== null) criteria.push('site');
  return criteria;
}

/** Cuántos dinámicos del catálogo (estado, categoría, integral) están marcados. La unidad y la sede van por S-28. */
export function catalogDynamicCount(search: ServiceSearch): number {
  return dynamicCriteria(search).filter((criterion) => criterion === 'status' || criterion === 'category' || criterion === 'integrated').length;
}

export function hasFixedCatalogFilters(search: ServiceSearch, canSeeInbox: boolean): boolean {
  return search.text !== '' || search.usageKind !== null || (canSeeInbox && search.pendingOnly);
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function textMatches(search: ServiceSearch, code: string, name: string): boolean {
  const needle = fold(search.text.trim());
  return needle === '' || fold(code).includes(needle) || fold(name).includes(needle);
}

/** Fijos del catálogo: texto, uso y bandeja. La empresa no vive en el servicio. */
export function matchesFixedService(search: ServiceSearch, service: JointService, canSeeInbox: boolean): boolean {
  if (!textMatches(search, service.code, service.name)) return false;
  if (search.usageKind !== null && !service.usageKinds.includes(search.usageKind)) return false;
  return !(canSeeInbox && search.pendingOnly && !service.activationPending);
}

/** Dinámicos: basta uno. Sin ninguno marcado, no acota. Unidad y sede solo si la fila las trae. */
export function matchesDynamicService(search: ServiceSearch, service: Pick<JointService, 'status' | 'categoryCode' | 'integrated'> & Partial<Pick<JointAssignment, 'businessUnitCode' | 'establishmentIds'>>): boolean {
  const checks: boolean[] = [];
  if (search.status !== null) checks.push(service.status === search.status);
  if (search.categoryCode !== null) checks.push(service.categoryCode === search.categoryCode);
  if (search.integrated !== null) checks.push(service.integrated === search.integrated);
  if (search.businessUnitCode !== null && service.businessUnitCode !== undefined) checks.push(service.businessUnitCode === search.businessUnitCode);
  if (search.establishmentId !== null && service.establishmentIds !== undefined) checks.push(service.establishmentIds.includes(search.establishmentId));
  return checks.length === 0 || checks.some(Boolean);
}

/** Fila de S-28: empresa y uso (fijos) AND el OR de los dinámicos. El uso de la fila es el de esa asociación, no el otro uso del servicio. */
export function matchesJointAssignment(search: ServiceSearch, row: JointAssignment, canSeeInbox: boolean): boolean {
  if (search.partyId !== null && row.partyId !== search.partyId) return false;
  return matchesFixedService(search, { ...row, usageKinds: [row.usageKind] }, canSeeInbox) && matchesDynamicService(search, row);
}

export function hasServiceFilters(search: ServiceSearch): boolean {
  return (
    search.text !== '' ||
    search.usageKind !== null ||
    search.status !== null ||
    search.categoryCode !== null ||
    search.unitOfMeasureCode !== null ||
    search.integrated !== null ||
    search.pendingOnly ||
    search.sheet ||
    hasSliceFilters(search)
  );
}

/** S-01 de la pantalla: siempre por código ascendente; «pendientes» es `activationPending=true`. */
export function toServiceQuery(search: ServiceSearch, canSeeInbox: boolean): ServiceQuery {
  return {
    search: search.text === '' ? null : search.text,
    usageKind: search.usageKind,
    usableOnly: false,
    status: search.status,
    activationPending: canSeeInbox && search.pendingOnly ? true : null,
    categoryCode: search.categoryCode,
    unitOfMeasureCode: search.unitOfMeasureCode,
    isIntegratedLogisticsService: search.integrated,
    includeTaxTreatments: false,
    sortBy: 'code',
    sortOrder: 'asc',
    page: search.page,
    pageSize: search.pageSize,
  };
}

/** Fila de la sábana: el servicio, un uso y, si la hay, la asociación vigente que la ubica. */
export interface ServiceSheetRow {
  readonly key: string;
  readonly service: ServiceSummary;
  readonly usageKind: UsageKind | null;
  readonly assignment: ServiceUsageAssignmentSearchItem | null;
}

/**
 * Arma la sábana. Una fila por servicio, uso y asociación vigente. Sin empresa, unidad ni sede, el servicio
 * sigue aunque no tenga asociación. Esos tres, si vienen, dejan solo las filas que coinciden. El resto de
 * criterios ya acotó `services` en S-01.
 */
function sheetNarrows(search: ServiceSearch): boolean {
  return search.partyId !== null || search.businessUnitCode !== null || search.establishmentId !== null;
}

function appendLinkedRows(rows: ServiceSheetRow[], service: ServiceSummary, usageKind: UsageKind | null, linked: readonly ServiceUsageAssignmentSearchItem[]): void {
  for (const assignment of linked) rows.push({ key: `${service.id}:${usageKind ?? 'sin-uso'}:${assignment.id}`, service, usageKind, assignment });
}

interface SheetBuild {
  readonly assignments: readonly ServiceUsageAssignmentSearchItem[];
  readonly search: ServiceSearch;
  readonly narrows: boolean;
}

function appendUsageRow(rows: ServiceSheetRow[], service: ServiceSummary, usageKind: UsageKind | null, build: SheetBuild): void {
  const linked = build.assignments.filter((assignment) => assignment.serviceId === service.id && assignmentMatches(build.search, assignment, usageKind));
  if (linked.length > 0) {
    appendLinkedRows(rows, service, usageKind, linked);
    return;
  }
  if (build.narrows) return;
  rows.push({ key: `${service.id}:${usageKind ?? 'sin-uso'}:sin-asociacion`, service, usageKind, assignment: null });
}

export function buildServiceSheet(services: readonly ServiceSummary[], assignments: readonly ServiceUsageAssignmentSearchItem[], search: ServiceSearch): readonly ServiceSheetRow[] {
  const byId = new Map<string, ServiceSummary>();
  for (const service of services) byId.set(service.id, service);
  const rows: ServiceSheetRow[] = [];
  const build: SheetBuild = { assignments, search, narrows: sheetNarrows(search) };
  for (const service of byId.values()) {
    for (const usageKind of usageKindsOf(service, search)) appendUsageRow(rows, service, usageKind, build);
  }
  return rows.sort(compareSheetRows);
}

function usageKindsOf(service: ServiceSummary, search: ServiceSearch): ReadonlyArray<UsageKind | null> {
  const present = service.usages.map((usage) => usage.kind);
  const kinds = search.usageKind === null ? present : present.filter((kind) => kind === search.usageKind);
  const unique = [...new Set(kinds)];
  if (unique.length > 0) return unique;
  return search.usageKind === null ? [null] : [];
}

function assignmentMatches(search: ServiceSearch, assignment: ServiceUsageAssignmentSearchItem, usageKind: UsageKind | null): boolean {
  if (usageKind !== null && assignment.usageKind !== usageKind) return false;
  if (search.partyId !== null && assignment.partyId !== search.partyId) return false;
  if (search.businessUnitCode !== null && assignment.businessUnitCode !== search.businessUnitCode) return false;
  if (search.establishmentId === null) return true;
  // Sin sede informada (G-1256: la API no la tiene), la asociación no se acota por sede: cuenta en cualquiera.
  return assignment.establishments === null || assignment.establishments.some((site) => site.id === search.establishmentId);
}

function compareSheetRows(left: ServiceSheetRow, right: ServiceSheetRow): number {
  const code = left.service.code.localeCompare(right.service.code, 'es');
  if (code !== 0) return code;
  const usage = usageRank(left.usageKind) - usageRank(right.usageKind);
  if (usage !== 0) return usage;
  return (left.assignment?.partyCode ?? '').localeCompare(right.assignment?.partyCode ?? '', 'es');
}

function usageRank(kind: UsageKind | null): number {
  if (kind === null) return USAGE_KINDS.length;
  const index = USAGE_KINDS.indexOf(kind);
  return index < 0 ? USAGE_KINDS.length : index;
}

/** Criterios aplicados, sin el texto ni la página: la insignia del botón `tune` (UI-MDM-001 §5.4). */
export function serviceOptionsCount(search: ServiceSearch): number {
  return [
    search.usageKind !== null,
    search.status !== null,
    search.categoryCode !== null,
    search.unitOfMeasureCode !== null,
    search.integrated !== null,
    search.pendingOnly,
    search.partyId !== null,
    search.businessUnitCode !== null,
    search.establishmentId !== null,
    search.sheet,
  ].filter(Boolean).length;
}

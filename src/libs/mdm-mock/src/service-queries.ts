import type {
  CountryCatalogFilter,
  DetractionCode,
  Service,
  ServiceCatalogEntry,
  ServiceCatalogFilter,
  ServiceCatalogList,
  ServiceExternalReferenceList,
  ServiceHistoryPage,
  ServiceHistoryQuery,
  ServicePage,
  ServiceQuery,
  TaxAffectationType,
  UnitOfMeasure,
} from '@mdm/contracts';
import type { MockContext } from './context.ts';
import { badRequest, invalid, notFound, unprocessable } from './errors.ts';
import { hasText, LISTING_FILTERS, requireAnyFilter } from './listing-rules.ts';
import type { ServiceRecord } from './service-store.ts';
import { isServiceCurrent, toService, toServiceReference, toServiceSummary } from './service-views.ts';
import { withTodayRate } from './tax-catalog-writes.ts';

/** Lecturas del maestro de servicios (S-01, S-03, S-21, S-22 y SC-01 a SC-05). */

export function findService(context: MockContext, serviceId: string): ServiceRecord {
  return context.store.services.get(serviceId) ?? notFound();
}

/** Comparación sin mayúsculas ni tildes: aproxima la intercalación del servidor (G-662). */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function matchesSearch(service: ServiceRecord, search: string | null): boolean {
  if (search === null) return true;
  const needle = fold(search.trim());
  return needle === '' || fold(service.code).includes(needle) || fold(service.name).includes(needle);
}

/** `usableOnly` (§4): activo, vigente y con el uso pedido (o alguno) `Open`. */
function isUsable(service: ServiceRecord, query: ServiceQuery, asOf: string): boolean {
  if (!isServiceCurrent(service, asOf)) return false;
  return service.usages.some((usage) => usage.status === 'Open' && (query.usageKind === null || usage.kind === query.usageKind));
}

/** Sin `status`, todos menos `Discarded` (§4). */
function matchesStatus(service: ServiceRecord, query: ServiceQuery): boolean {
  return query.status === null ? service.status !== 'Discarded' : service.status === query.status;
}

function matchesFilters(service: ServiceRecord, query: ServiceQuery): boolean {
  const usage = query.usageKind === null || service.usages.some((item) => item.kind === query.usageKind);
  const pending = query.activationPending === null || (service.activationRequest !== null) === query.activationPending;
  const category = query.categoryCode === null || service.categoryCode === query.categoryCode;
  const measure = query.unitOfMeasureCode === null || service.unitOfMeasureCode === query.unitOfMeasureCode;
  const integrated = query.isIntegratedLogisticsService === null || service.isIntegratedLogisticsService === query.isIntegratedLogisticsService;
  return usage && pending && category && measure && integrated;
}

function matches(service: ServiceRecord, query: ServiceQuery, asOf: string): boolean {
  if (!matchesStatus(service, query) || !matchesFilters(service, query)) return false;
  if (query.usableOnly && !isUsable(service, query, asOf)) return false;
  return matchesSearch(service, query.search);
}

function sortKey(service: ServiceRecord, field: ServiceQuery['sortBy']): string {
  switch (field) {
    case 'code':
      return service.code;
    case 'name':
      return fold(service.name);
    case 'createdAt':
      return service.createdAt;
    case 'updatedAt':
      return service.updatedAt ?? service.createdAt;
  }
}

/** Reglas de consulta de S-01 (400 de forma y 422 de filtro); no dependen de cuántas filas haya (G-229). */
export function checkServiceListing(query: ServiceQuery): void {
  if (query.search !== null && query.search.trim().length > 200) invalid('search', 'validation.search_too_long');
  if (!Number.isInteger(query.page) || query.page < 1) invalid('page', 'validation.page_out_of_range');
  if (!Number.isInteger(query.pageSize) || query.pageSize < 1 || query.pageSize > 100) invalid('pageSize', 'validation.page_size_out_of_range');
  // ADR-0283 D2 (G-229): `usableOnly`, `includeTaxTreatments` y el orden no acotan.
  requireAnyFilter(LISTING_FILTERS.services, [
    hasText(query.search),
    query.usageKind !== null,
    query.status !== null,
    query.activationPending !== null,
    hasText(query.categoryCode),
    hasText(query.unitOfMeasureCode),
    query.isIntegratedLogisticsService !== null,
  ]);
}

export function listServices(context: MockContext, query: ServiceQuery): ServicePage {
  checkServiceListing(query);
  const asOf = context.clock.today();
  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const found = [...context.store.services.values()]
    .filter((service) => matches(service, query, asOf))
    .toSorted((a, b) => direction * sortKey(a, query.sortBy).localeCompare(sortKey(b, query.sortBy)) || a.id.localeCompare(b.id));
  const start = (query.page - 1) * query.pageSize;
  return {
    items: found.slice(start, start + query.pageSize).map((service) => toServiceSummary(service, asOf, query.includeTaxTreatments)),
    page: query.page,
    pageSize: query.pageSize,
    totalCount: found.length,
    totalPages: Math.ceil(found.length / query.pageSize),
  };
}

export function getService(context: MockContext, serviceId: string): Service {
  return toService(findService(context, serviceId), context.clock.today());
}

/** Cursor opaco: el servicio y la última versión entregada. */
function encodeCursor(serviceId: string, version: number): string {
  return btoa(`${serviceId}:${version}`);
}

function decoded(cursor: string): string {
  try {
    return atob(cursor);
  } catch {
    return badRequest('validation.cursor_invalid');
  }
}

function decodeCursor(cursor: string, serviceId: string): number {
  const [owner, version] = decoded(cursor).split(':');
  const value = Number(version);
  return owner === serviceId && Number.isInteger(value) && value > 0 ? value : badRequest('validation.cursor_invalid');
}

/** S-21: de la más reciente a la más antigua (`version DESC`), por cursor. */
export function listServiceHistory(context: MockContext, serviceId: string, query: ServiceHistoryQuery): ServiceHistoryPage {
  const service = findService(context, serviceId);
  if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > 200) unprocessable('validation.limit_out_of_range');
  const before = query.cursor === null ? Number.POSITIVE_INFINITY : decodeCursor(query.cursor, serviceId);
  const pending = service.history.filter((entry) => entry.version < before).toSorted((a, b) => b.version - a.version);
  const items = pending.slice(0, query.limit).map((entry) => ({ ...entry }));
  const hasMore = pending.length > items.length;
  const last = items.at(-1);
  return { items, hasMore, nextCursor: hasMore && last !== undefined ? encodeCursor(serviceId, last.version) : null };
}

export function listServiceExternalReferences(context: MockContext, serviceId: string): ServiceExternalReferenceList {
  findService(context, serviceId);
  const items = [...context.store.serviceReferences.values()].filter((reference) => reference.serviceId === serviceId).map((reference) => toServiceReference(reference, [...context.store.externalSystems.values()]));
  return { items };
}

function catalog<T extends { readonly isActive: boolean }>(items: Iterable<T>, filter: ServiceCatalogFilter, keep: (item: T) => boolean = () => true): ServiceCatalogList<T> {
  return { items: [...items].filter((item) => (filter.includeInactive || item.isActive) && keep(item)).map((item) => ({ ...item })) };
}

const COUNTRY = /^[A-Z]{2}$/;

function checkCountry(filter: CountryCatalogFilter): void {
  if (filter.countryCode !== null && !COUNTRY.test(filter.countryCode)) invalid('countryCode', 'validation.country_code_invalid');
}

/** Los del país pedido o, sin país, los de todos. */
const ofCountry = (filter: CountryCatalogFilter) => (item: { readonly countryCode: string }): boolean => filter.countryCode === null || item.countryCode === filter.countryCode;

export function listServiceCategories(context: MockContext, filter: ServiceCatalogFilter): ServiceCatalogList<ServiceCatalogEntry> {
  return catalog(context.store.serviceCategories.values(), filter);
}

export function listUnitsOfMeasure(context: MockContext, filter: ServiceCatalogFilter): ServiceCatalogList<UnitOfMeasure> {
  return catalog(context.store.unitsOfMeasure.values(), filter);
}

export function listTaxAffectationTypes(context: MockContext, filter: CountryCatalogFilter): ServiceCatalogList<TaxAffectationType> {
  checkCountry(filter);
  return catalog(context.store.taxAffectationTypes.values(), filter, ofCountry(filter));
}

export function listDetractionCodes(context: MockContext, filter: CountryCatalogFilter): ServiceCatalogList<DetractionCode> {
  checkCountry(filter);
  const list = catalog(context.store.detractionCodes.values(), filter, ofCountry(filter));
  // 0.10.0: `ratePercent` es la tasa que rige hoy según sus tramos.
  return { items: list.items.map((item) => withTodayRate(context, item)) };
}

export function listAdditionalDataProfiles(context: MockContext, filter: ServiceCatalogFilter): ServiceCatalogList<ServiceCatalogEntry> {
  return catalog(context.store.additionalDataProfiles.values(), filter);
}

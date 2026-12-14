import { filterRequired } from './errors.ts';

/**
 * Regla de carga vacía de las colecciones de búsqueda (ADR-0283 D2, D-090, G-229), idéntica a `ListingPolicy` de `mdm-api`:
 * sin ningún filtro de la lista, `422` `validation.filter_required`. La exención es por colección declarada (los cinco
 * catálogos de D-090 no pasan por aquí), no por volumen: el contrato no depende de cuántas filas haya.
 */
export const LISTING_FILTERS = {
  // `businessUnitCode` (PROP-MDM-006 §5.1) cuenta como filtro mínimo.
  parties: ['search', 'roleTypeCode', 'status', 'type', 'countryCode', 'schemeCode', 'identifierValue', 'updatedSince', 'businessUnitCode'],
  places: ['name', 'code', 'pathPrefix', 'parentId', 'countryCode'],
  // TL-01 (API-MDM-003 0.6.0): `unLocode` y `name` cuentan desde 3 caracteres.
  tradeLocations: ['countryCode', 'unLocode', 'name'],
  services: ['search', 'usageKind', 'status', 'activationPending', 'categoryCode', 'unitOfMeasureCode', 'isIntegratedLogisticsService', 'updatedSince'],
  // PI-01 (PROP-MDM-008 §4.1): la lista de personas sigue ADR-0283; IC-06, la lectura máquina a máquina, se sirve completa.
  portInstitutions: ['search', 'unLocode', 'institutionPartyId', 'status'],
  // R-01 y X-01 (API-MDM-002 0.27.0 §4.3): `currentOnly`, `systemInstance` y `externalObjectType` solo refinan.
  relationships: ['partyId', 'fromPartyId', 'toPartyId', 'kindCode'],
  externalReferences: ['mdmObjectId', 'partyId', 'systemCode', 'externalKey', 'syncStatus', 'reconciled'],
} as const;

/** Catálogos exentos por D-090 (ruta bajo `/api/v1`). Sirve a la documentación y a las pruebas de conformidad. */
export const EXEMPT_CATALOGS = [
  'geo/countries',
  'catalogs/party-role-types',
  'catalogs/identifier-schemes',
  'catalogs/external-systems',
  // PROP-MDM-006 DA-12: el catálogo de unidades de negocio se lista entero.
  'catalogs/business-units',
  'catalogs/service-categories',
  // API-MDM-005 0.2.0 §2: los catálogos de operación logística se listan completos.
  'logistics/operation-types',
  'logistics/operation-regimes',
  // API-MDM-005 0.3.0 §3.3 a §3.5: los catálogos de contenedor, también completos.
  'logistics/container-types',
  'logistics/container-sizes',
  'logistics/container-technologies',
  // API-MDM-005 0.7.0 §3.10 y §3.11 (propuesta): tipos de producto y de embarque, también completos.
  'logistics/product-types',
  'logistics/shipment-types',
] as const;

/** Exige al menos un filtro: `present` es la lista de filtros que el cliente envió. */
export function requireAnyFilter(accepted: readonly string[], present: readonly boolean[]): void {
  if (!present.some(Boolean)) filterRequired(accepted);
}

export const hasText = (value: string | null | undefined): boolean => value !== null && value !== undefined && value.trim().length > 0;

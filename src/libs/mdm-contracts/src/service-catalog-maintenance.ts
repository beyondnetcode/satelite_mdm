import { integer, object, type Parser } from './parse.ts';
import { catalogCode } from './party.ts';
import type { MeasurementSystem, UnitConversion, UnitDimension } from './regional.ts';
import type { CountryTaxCode } from './services.ts';

/**
 * Mantenimiento de dos catálogos del maestro de servicios (API-MDM-004 §3.8, encargo del propietario del 2026-11-04):
 * categorías de servicio (SC-01) y unidades de medida (SC-02). Hasta ahora solo se leían; desde aquí se dan de alta,
 * se corrigen, se activan y se desactivan. Los atributos son los que SC-01 y SC-02 ya devuelven (`code`, `name`,
 * `isActive`, `version` y, en la unidad, `unEce20Code` y `taxCodes`); nada se borra y el código no cambia.
 *
 * PROPUESTA hasta que el contrato lo publique (lo construye `mdm-api` en paralelo): los identificadores de operación
 * SC-06 a SC-15, la forma del cuerpo (el `PUT` repite el código, que `mdm-api` admite opcional e igual al de la ruta) y
 * los `code` de error `service_category.*` y `unit_of_measure.*`, los mismos que emite `mdm-api` (API-MDM-004 0.9.0).
 */

/**
 * Código ya normalizado: empieza por letra; letras, dígitos y `_`; de 2 a 50 caracteres (`PORT_TERMINAL`,
 * `CUBIC_METER`). Es la forma de los códigos sembrados en `mdm-api` y en el mock.
 */
export const SERVICE_CATALOG_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,49}$/;

/** Longitudes del contrato (columna `Name` de 200 y `Code` de 50 en `ServiceConfiguration`). */
export const SERVICE_CATALOG_CODE_MAX = 50;
export const SERVICE_CATALOG_NAME_MAX = 200;

/** UN/ECE Recomendación 20: dos o tres letras o dígitos (`E48`, `TNE`), como `mdm-api`. */
export const UNIT_CODE_PATTERN = /^[A-Z0-9]{2,3}$/;
export const UNIT_CODE_MAX = 3;

/**
 * Normaliza el código a MAYÚSCULAS_CON_GUION_BAJO: recorte, mayúsculas y cada tramo de espacios o guiones por un `_`.
 * «metro cúbico» no cumple el patrón (lleva tilde): lo dice la validación, no se transforma en silencio.
 */
export function normalizeServiceCatalogCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

/** Código UN/ECE normalizado: recorte y mayúsculas; vacío es `null` (opcional). */
export function normalizeUnitCode(value: string): string | null {
  const clean = value.trim().toUpperCase();
  return clean === '' ? null : clean;
}

/**
 * Unidad en la que se expresa la equivalencia de cada magnitud, por su código UN/ECE Rec. 20 (D-109). La fija la magnitud: así dos unidades
 * de la misma siempre se pueden convertir. Lo que se cuenta (un viaje, un contenedor) no se convierte.
 */
export const REFERENCE_UNITS: Readonly<Record<UnitDimension, string | null>> = { mass: 'KGM', volume: 'MTQ', length: 'MTR', time: 'SEC', count: null };

/** Factor de la equivalencia: mayor que cero, con punto decimal, hasta 13 enteros y 15 decimales. */
export const UNIT_FACTOR_PATTERN = /^(?=.*[1-9])\d{1,13}(\.\d{1,15})?$/;
export const UNIT_FACTOR_MAX = 29;

/** Cuerpo del alta (SC-07) y de la corrección (SC-08) de una categoría: el `PUT` repite el código de la ruta. */
export interface ServiceCategoryInput {
  readonly code: string;
  readonly name: string;
}

/** Cuerpo del alta (SC-12) y de la corrección (SC-13) de una unidad de medida: el `PUT` repite el código. */
export interface UnitOfMeasureInput {
  readonly code: string;
  readonly name: string;
  readonly unEce20Code: string | null;
  /** Un código tributario por país; la lista reemplaza a la guardada. */
  readonly taxCodes: readonly CountryTaxCode[];
  /** Lo que mide (0.19.0, D-109). El `PUT` reemplaza: `null` lo quita. */
  readonly dimension: UnitDimension | null;
  readonly measurementSystem: MeasurementSystem | null;
  readonly conversion: UnitConversion | null;
}

/** `201` del alta: el elemento se identifica por su código normalizado. */
export interface ServiceCatalogCreatedResponse {
  readonly code: string;
  readonly version: number;
}

export const parseServiceCatalogCreatedResponse: Parser<ServiceCatalogCreatedResponse> = object<ServiceCatalogCreatedResponse>({
  code: catalogCode,
  version: integer(1),
});

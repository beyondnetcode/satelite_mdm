import type { ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import { integer, object, type Parser } from './parse.ts';
import { catalogCode, countryCode } from './party.ts';
import type { DetractionCode, DetractionRate, TaxAffectationType } from './services.ts';

/**
 * Mantenimiento de los catálogos tributarios por país del maestro de servicios (API-MDM-004 0.10.0 §3.10, SC-16 a SC-27):
 * tipos de afectación del IGV (en Perú, SUNAT catálogo 07) y códigos de detracción (SUNAT catálogo 54), con el patrón
 * de los catálogos administrables de servicio (alta en `Inactive`, edición, activar y desactivar). La clave es
 * (país, código) y va en la ruta `/{countryCode}/{code}`; el código lleva el país como prefijo (`PE-10`), es inmutable y no se reutiliza; país y código oficial quedan fijos desde el alta; nada se
 * borra. La tasa de detracción va por tramos con vigencia (`rates`) y `ratePercent` es la de hoy.
 */

/** Código normalizado: el país, un guion y letras, números o guiones; de 4 a 50 (`PE-10`, `PE-037`). */
export const TAX_CATALOG_CODE_PATTERN = /^[A-Z]{2}-[A-Z0-9][A-Z0-9-]{0,46}$/;
export const TAX_CATALOG_CODE_MAX = 50;

/** Valor de la fuente oficial normalizado (`10`, `037`): letras y números, de 1 a 10. */
export const OFFICIAL_TAX_CODE_PATTERN = /^[A-Z0-9]{1,10}$/;
export const OFFICIAL_TAX_CODE_MAX = 10;

/** Longitud del nombre en el contrato (1 a 200). */
export const TAX_CATALOG_NAME_MAX = 200;

/** Tope de tramos de la tasa por código (`maxItems` del OpenAPI). */
export const DETRACTION_RATES_MAX = 50;

/** Recorte y mayúsculas (sin cambiar los espacios: un código con espacios no cumple el patrón y lo dice la validación). */
export function normalizeTaxCatalogCode(code: string): string {
  return code.trim().toUpperCase();
}

export const normalizeOfficialTaxCode = normalizeTaxCatalogCode;

/** ¿Cumple el patrón y empieza por `{país}-`? */
export function isTaxCatalogCodeOf(code: string, country: string): boolean {
  return TAX_CATALOG_CODE_PATTERN.test(code) && code.startsWith(`${country}-`);
}

/** La tasa de los tramos que rige el día civil `day`, o `null` si ninguno lo cubre. */
export function detractionRateOn(rates: readonly DetractionRate[], day: string): number | null {
  return rates.find((rate) => rate.validFrom <= day && (rate.validTo === null || day <= rate.validTo))?.ratePercent ?? null;
}

/** Ruta de un registro tributario: país y código exactos (sin normalizar). */
export interface TaxCatalogKey {
  readonly countryCode: string;
  readonly code: string;
}

/** SC-16: alta de un tipo de afectación. */
export interface CreateTaxAffectationTypeInput {
  readonly code: string;
  readonly countryCode: string;
  readonly officialCode: string;
  readonly name: string;
  /** Estado inicial, en la misma escritura. Ausente o `null`: `Inactive`. */
  readonly active?: boolean | null;
}

/** SC-18: el `PUT` repite el código de la ruta (`422` `tax_affectation_type.code_immutable` si difiere). */
export interface TaxAffectationTypeInput {
  readonly code: string;
  readonly name: string;
  /** Estado pedido, en la misma escritura y versión. Ausente o `null`: no cambia. */
  readonly active?: boolean | null;
}

/** Un tramo de la tasa tal como se envía. */
export interface DetractionRateInput {
  readonly ratePercent: number;
  readonly validFrom: string;
  readonly validTo: string | null;
}

/** SC-21: alta de un código de detracción, con sus tramos (puede ir vacío). */
export interface CreateDetractionCodeInput extends CreateTaxAffectationTypeInput {
  readonly rates: readonly DetractionRateInput[];
}

/** SC-23: nombre y **todos** los tramos, que reemplazan a los guardados (lista vacía: los borra a propósito). */
export interface DetractionCodeInput extends TaxAffectationTypeInput {
  readonly rates: readonly DetractionRateInput[];
}

/** `201` de SC-16 y SC-21. */
export interface TaxCatalogCreatedResponse {
  readonly countryCode: string;
  readonly code: string;
  readonly version: number;
}

export const parseTaxCatalogCreatedResponse: Parser<TaxCatalogCreatedResponse> = object<TaxCatalogCreatedResponse>({
  countryCode,
  code: catalogCode,
  version: integer(1),
});

/**
 * Puerto de escritura y ficha de los catálogos tributarios (SC-16 a SC-27). Las listas son SC-03 y SC-04 del
 * `ServiceGateway`. Toda escritura sobre un registro existente lleva su versión (`If-Match`); el alta no.
 */
export interface TaxCatalogGateway {
  /** SC-17. */
  getTaxAffectationType(key: TaxCatalogKey, options?: ReadOptions): Promise<TaxAffectationType>;
  /** SC-16: alta en `Inactive`. */
  createTaxAffectationType(request: CreateTaxAffectationTypeInput): Promise<TaxCatalogCreatedResponse>;
  /** SC-18: el nombre. */
  changeTaxAffectationType(key: TaxCatalogKey, request: TaxAffectationTypeInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-19. Sin cuerpo. */
  activateTaxAffectationType(key: TaxCatalogKey, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-20: los tratamientos de los servicios lo conservan. Sin cuerpo. */
  deactivateTaxAffectationType(key: TaxCatalogKey, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-26: quien lo pide lo contrastó con la fuente oficial. Sin cuerpo. */
  verifyTaxAffectationType(key: TaxCatalogKey, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-22: con la tasa de hoy y sus tramos. */
  getDetractionCode(key: TaxCatalogKey, options?: ReadOptions): Promise<DetractionCode>;
  /** SC-21: alta en `Inactive`. */
  createDetractionCode(request: CreateDetractionCodeInput): Promise<TaxCatalogCreatedResponse>;
  /** SC-23: el nombre y los tramos de la tasa. */
  changeDetractionCode(key: TaxCatalogKey, request: DetractionCodeInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-24. Sin cuerpo. */
  activateDetractionCode(key: TaxCatalogKey, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-25. Sin cuerpo. */
  deactivateDetractionCode(key: TaxCatalogKey, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** SC-27: quien lo pide contrastó el nombre y los tramos con la fuente oficial. Sin cuerpo. */
  verifyDetractionCode(key: TaxCatalogKey, ifMatch: ExpectedVersion): Promise<WriteResult>;
}

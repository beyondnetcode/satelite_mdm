import { LOGISTICS_STATUSES, type LogisticsStatus } from './logistics.ts';
import { absentAs, array, boolean, failure, instant, integer, nullable, object, oneOf, success, text, uuid, type Parser } from './parse.ts';
import { actor, version } from './party.ts';

/**
 * Productos de MDM (API-MDM-005 0.8.0 §3.13, PROP-MDM-009 §3.2, organizacion_arch#ADR-0301 D4): agregado propio de logística con su
 * `Guid` (`productId`) y un código inmutable, con sus tipos (0 a 20). Nace activo; PD-01 exige filtro (ADR-0283). Permisos propios
 * `product.read` y `product.maintain` (DA-7). Un tipo que el producto ya tenía se conserva aunque se haya desactivado; el que se
 * quita queda inactivo en la relación.
 */

export const PRODUCT_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,29}$/;
export const PRODUCT_CODE_MAX = 30;
export const PRODUCT_NAME_MAX = 200;
export const PRODUCT_DESCRIPTION_MAX = 1000;
export const PRODUCT_TYPES_MAX = 20;
export const HS_CODE_PATTERN = /^[0-9]{10}$/;
export const UN_NUMBER_PATTERN = /^[0-9]{4}$/;
export const PRODUCT_TEMPERATURE_MIN = -60;
export const PRODUCT_TEMPERATURE_MAX = 60;
export const PRODUCT_WEIGHT_MAX = 100_000;
export const PRODUCT_VOLUME_MAX = 1_000;
export const PRODUCT_SEARCH_MIN = 3;
export const PRODUCT_SEARCH_MAX = 100;
export const PRODUCT_PAGE_DEFAULT = 50;
export const PRODUCT_PAGE_MAX = 200;

export const PRODUCT_STATUS_FILTERS = ['active', 'inactive'] as const;
export type ProductStatusFilter = (typeof PRODUCT_STATUS_FILTERS)[number];

/** Código del producto: recorte y mayúsculas. */
export function normalizeProductCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/** Subpartida NANDINA: la entrada admite puntos y espacios, que se quitan (`0804.40.00.00` → `0804400000`). */
export function normalizeHsCode(raw: string): string {
  return raw.trim().replace(/[.\s]/g, '');
}

/** ¿Un número cabe en `decimals` decimales? (temperatura: 1; peso y volumen: 3). */
export function hasAtMostDecimals(value: number, decimals: number): boolean {
  const factor = 10 ** decimals;
  return Math.abs(Math.round(value * factor) - value * factor) < 1e-6;
}

/** Un tipo del producto: el nombre del catálogo y si la RELACIÓN está activa. */
export interface ProductTypeRef {
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
}

/** Referencia por código con su nombre (unidad, división de peligro). */
export interface CodeName {
  readonly code: string;
  readonly name: string;
}

/** Elemento de PD-01. */
export interface Product {
  readonly productId: string;
  readonly code: string;
  readonly name: string;
  readonly technicalDescription: string | null;
  readonly hsCode: string | null;
  readonly productTypes: readonly ProductTypeRef[];
  readonly unitOfMeasure: CodeName | null;
  readonly storageTemperatureMinC: number | null;
  readonly storageTemperatureMaxC: number | null;
  readonly dangerousGoodsDivision: CodeName | null;
  readonly unNumber: string | null;
  readonly averageWeightKg: number | null;
  readonly averageVolumeM3: number | null;
  readonly status: LogisticsStatus;
  readonly version: number;
}

/** PD-03: la ficha con la auditoría. Sin `304`. */
export interface ProductDetail extends Product {
  readonly createdAt: string | null;
  readonly createdBy: string | null;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
}

/** PD-01: exige `search`, `productTypeCode`, `withoutProductTypes`, `hsCode` o `dangerousGoodsDivisionCode`; `status` solo, no. */
export interface ProductQuery {
  readonly search: string | null;
  readonly productTypeCode: string | null;
  readonly withoutProductTypes: boolean | null;
  readonly hsCode: string | null;
  readonly dangerousGoodsDivisionCode: string | null;
  readonly status: ProductStatusFilter | null;
  readonly limit: number;
  readonly cursor: string | null;
}

export interface ProductPage {
  readonly items: readonly Product[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** Lo editable de PD-02 y PD-04. */
export interface ProductInput {
  readonly name: string;
  readonly technicalDescription: string | null;
  readonly hsCode: string | null;
  readonly productTypeCodes: readonly string[];
  readonly unitOfMeasureCode: string | null;
  readonly storageTemperatureMinC: number | null;
  readonly storageTemperatureMaxC: number | null;
  readonly dangerousGoodsDivisionCode: string | null;
  readonly unNumber: string | null;
  readonly averageWeightKg: number | null;
  readonly averageVolumeM3: number | null;
}

/** PD-02 y PD-04: el `code` va en el cuerpo; en PD-04 debe ser el guardado (`422` `logistics.code_immutable`). */
export interface ProductRequest extends ProductInput {
  readonly code: string;
}

export interface ProductCreatedResponse {
  readonly productId: string;
  readonly version: number;
}

const status: Parser<LogisticsStatus> = oneOf(LOGISTICS_STATUSES);

/** Número finito dentro de su rango (los decimales los fija el servidor). */
function decimal(min: number, max: number): Parser<number> {
  return (input, path) => (typeof input === 'number' && Number.isFinite(input) && input >= min && input <= max ? success(input) : failure(path, `número de ${min} a ${max}`));
}

const codeName: Parser<CodeName> = object<CodeName>({ code: text({ min: 1, max: 50 }), name: text({ max: 200 }) });

const shape = {
  productId: uuid,
  code: text({ min: 1, max: PRODUCT_CODE_MAX, pattern: PRODUCT_CODE_PATTERN }),
  name: text({ min: 1, max: PRODUCT_NAME_MAX }),
  technicalDescription: absentAs(nullable(text({ min: 1, max: PRODUCT_DESCRIPTION_MAX })), null),
  hsCode: absentAs(nullable(text({ min: 10, max: 10, pattern: HS_CODE_PATTERN })), null),
  productTypes: array(object<ProductTypeRef>({ code: text({ min: 1, max: 20 }), name: text({ max: 200 }), isActive: boolean }), PRODUCT_TYPES_MAX * 2),
  unitOfMeasure: absentAs(nullable(codeName), null),
  storageTemperatureMinC: absentAs(nullable(decimal(PRODUCT_TEMPERATURE_MIN, PRODUCT_TEMPERATURE_MAX)), null),
  storageTemperatureMaxC: absentAs(nullable(decimal(PRODUCT_TEMPERATURE_MIN, PRODUCT_TEMPERATURE_MAX)), null),
  dangerousGoodsDivision: absentAs(nullable(codeName), null),
  unNumber: absentAs(nullable(text({ min: 4, max: 4, pattern: UN_NUMBER_PATTERN })), null),
  averageWeightKg: absentAs(nullable(decimal(0, PRODUCT_WEIGHT_MAX)), null),
  averageVolumeM3: absentAs(nullable(decimal(0, PRODUCT_VOLUME_MAX)), null),
  status,
  version,
};

export const parseProduct: Parser<Product> = object<Product>(shape);

export const parseProductDetail: Parser<ProductDetail> = object<ProductDetail>({
  ...shape,
  createdAt: absentAs(nullable(instant), null),
  createdBy: absentAs(nullable(actor), null),
  updatedAt: absentAs(nullable(instant), null),
  updatedBy: absentAs(nullable(actor), null),
});

const cursor: Parser<string | null> = absentAs(nullable(text({ min: 1, max: 2000 })), null);

export const parseProductPage: Parser<ProductPage> = (input, path) => {
  const result = object<ProductPage>({ items: array(parseProduct, PRODUCT_PAGE_MAX), nextCursor: cursor, hasMore: boolean })(input, path);
  if (!result.ok) return result;
  return result.value.hasMore === (result.value.nextCursor !== null) ? result : failure(`${path}.nextCursor`, 'cursor presente si y solo si hasMore');
};

export const parseProductCreated: Parser<ProductCreatedResponse> = object<ProductCreatedResponse>({ productId: uuid, version: integer(1, 1) });

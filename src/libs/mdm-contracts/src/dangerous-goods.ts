import { absentAs, absentAsNull, array, boolean, civilDate, instant, integer, nullable, object, oneOf, text, type Parser } from './parse.ts';
import { actor, version } from './party.ts';
import { LOGISTICS_NAME_MAX, LOGISTICS_STATUSES, isLogisticsSelectable, type LogisticsCatalogItem, type LogisticsCreatedResponse, type LogisticsStatus } from './logistics.ts';

/**
 * Clases IMO de MDM (API-MDM-005 0.6.0 §3.7, §3.8 e IC-07; _propuesta_ pendiente de `organizacion_arch#ADR-0297`): la
 * **categoría IMO** —una de las nueve clases de peligro de la Reglamentación Modelo ONU— y el **IMO** de cada una, que
 * es una división (`2.1`) o, en una clase sin divisiones, la propia clase (`3`). Las categorías no tienen alta a mano:
 * llegan por la siembra o la importación. Como el resto de API-MDM-005, el código es la clave de la ruta, inmutable;
 * todo nace `Inactive` y la primera activación de un sembrado es su validación.
 */

/** §2, excepción de las clases IMO: la categoría es un dígito de 1 a 9; solo se recorta, sin cambiar mayúsculas. */
export const DANGEROUS_GOODS_CLASS_CODE_PATTERN = /^[1-9]$/;

/** §3.8 regla 1: el IMO es la clase (`3`) o una división `n.m` con `m` de 1 a 6 (`2.1`). */
export const DANGEROUS_GOODS_DIVISION_CODE_PATTERN = /^[1-9](\.[1-6])?$/;

/** §3.7: el nombre es obligatorio, de hasta 200; la descripción, opcional, de hasta 500. */
export const DANGEROUS_GOODS_NAME_MAX = LOGISTICS_NAME_MAX;
export const DANGEROUS_GOODS_DESCRIPTION_MAX = 500;

/** Normalización del código de las clases IMO (§2): solo el recorte. */
export function normalizeDangerousGoodsCode(raw: string): string {
  return raw.trim();
}

/** Auditoría que devuelve la ficha (§3.7): quién y cuándo creó y cambió por última vez el registro. */
export interface DangerousGoodsAudit {
  readonly createdAt: string | null;
  readonly createdBy: string | null;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
}

/** DG-01 y DG-02: la categoría IMO. */
export interface DangerousGoodsClass extends LogisticsCatalogItem, DangerousGoodsAudit {
  readonly description: string | null;
  /** Si la clase se divide (1, 2, 4, 5 y 6) o no (3, 7, 8 y 9). Solo lectura y fijo. */
  readonly hasDivisions: boolean;
  /** Solo lectura: cuántos IMO tiene y cuántos están activos. */
  readonly divisionCount: number;
  readonly activeDivisionCount: number;
  /** Motivo de la desactivación (DG-05, opcional); se devuelve mientras siga desactivada. */
  readonly deactivationReason: string | null;
}

/** DD-01 y DD-03: el IMO. */
export interface DangerousGoodsDivision extends LogisticsCatalogItem, DangerousGoodsAudit {
  /** Su categoría, inmutable (§3.8). */
  readonly classCode: string;
  readonly description: string | null;
  readonly deactivationReason: string | null;
}

/** DG-01: lista completa (exenta del filtro mínimo, D-090); `includeInactive` vale `true` por omisión. */
export interface DangerousGoodsClassFilter {
  readonly includeInactive: boolean;
}

/** DD-01: lista completa; `classCode` nulo, de todas las categorías. */
export interface DangerousGoodsDivisionFilter {
  readonly classCode: string | null;
  readonly includeInactive: boolean;
}

/** Cuerpo de DG-03: el código repite el de la ruta; `hasDivisions` no viaja (`400` `validation.field_not_allowed`). */
export interface DangerousGoodsClassChange {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** Estado deseado (API-MDM-005 0.14.0, D-1062): con los datos y la regla propia en una sola escritura, o nada. */
  readonly active?: boolean;
}

/** Cuerpo de DD-02 y DD-04: en el `PUT`, `code` y `classCode` deben coincidir con el registro (`422` `logistics.code_immutable`). */
export interface DangerousGoodsDivisionInput {
  readonly code: string;
  readonly classCode: string;
  readonly name: string;
  readonly description: string | null;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** Estado deseado (API-MDM-005 0.14.0, D-1062): con los datos y la regla propia en una sola escritura, o nada. */
  readonly active?: boolean;
}

export interface DangerousGoodsClassList {
  readonly items: readonly DangerousGoodsClass[];
}

export interface DangerousGoodsDivisionList {
  readonly items: readonly DangerousGoodsDivision[];
}

/** IC-07: cada IMO con su categoría incrustada (lectura de consumidores; no la usa el navegador, §7). */
export interface DangerousGoodsCatalogEntry {
  readonly code: string;
  readonly classCode: string;
  readonly name: string;
  readonly description: string | null;
  readonly status: LogisticsStatus;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly class: {
    readonly code: string;
    readonly name: string;
    readonly status: LogisticsStatus;
    readonly validFrom: string | null;
    readonly validTo: string | null;
  };
}

export interface DangerousGoodsCatalog {
  readonly catalogVersion: number;
  readonly items: readonly DangerousGoodsCatalogEntry[];
}

const classCode = text({ min: 1, max: 1, pattern: DANGEROUS_GOODS_CLASS_CODE_PATTERN });
const divisionCode = text({ min: 1, max: 3, pattern: DANGEROUS_GOODS_DIVISION_CODE_PATTERN });
const name = text({ min: 1, max: DANGEROUS_GOODS_NAME_MAX });
const description = absentAsNull(text({ max: DANGEROUS_GOODS_DESCRIPTION_MAX }));
const date = absentAs(nullable(civilDate), null);
const status = oneOf(LOGISTICS_STATUSES);
const count = integer(0);

/** Lo común de las dos fichas; la auditoría y el motivo se leen con tolerancia (el servidor puede omitir un nulo). */
const common = {
  name,
  description,
  validFrom: date,
  validTo: date,
  status,
  seeded: absentAs(boolean, false),
  firstActivatedAt: absentAs(nullable(instant), null),
  firstActivatedBy: absentAs(nullable(actor), null),
  version,
  deactivationReason: absentAsNull(text({ max: 500 })),
  createdAt: absentAsNull(instant),
  createdBy: absentAsNull(actor),
  updatedAt: absentAsNull(instant),
  updatedBy: absentAsNull(actor),
};

export const parseDangerousGoodsClass: Parser<DangerousGoodsClass> = object<DangerousGoodsClass>({
  ...common,
  code: classCode,
  hasDivisions: boolean,
  divisionCount: count,
  activeDivisionCount: count,
});

export const parseDangerousGoodsDivision: Parser<DangerousGoodsDivision> = object<DangerousGoodsDivision>({
  ...common,
  code: divisionCode,
  classCode,
});

export const parseDangerousGoodsClassList: Parser<DangerousGoodsClassList> = object<DangerousGoodsClassList>({ items: array(parseDangerousGoodsClass) });
export const parseDangerousGoodsDivisionList: Parser<DangerousGoodsDivisionList> = object<DangerousGoodsDivisionList>({ items: array(parseDangerousGoodsDivision) });

/** `201` de DD-02: el código del IMO admite el punto (`2.1`), que el patrón común de §2 no admite. */
export const parseDangerousGoodsCreatedResponse: Parser<LogisticsCreatedResponse> = object<LogisticsCreatedResponse>({ code: divisionCode, version: integer(1) });

const parseEmbeddedClass = object<DangerousGoodsCatalogEntry['class']>({ code: classCode, name, status, validFrom: date, validTo: date });

export const parseDangerousGoodsCatalog: Parser<DangerousGoodsCatalog> = object<DangerousGoodsCatalog>({
  catalogVersion: integer(0),
  items: array(
    object<DangerousGoodsCatalogEntry>({ code: divisionCode, classCode, name, description, status, validFrom: date, validTo: date, class: parseEmbeddedClass }),
  ),
});

type Validity = Pick<LogisticsCatalogItem, 'status' | 'validFrom' | 'validTo'>;

/**
 * ¿Se ofrece este IMO en registros nuevos? (§3.8 e IC-07): él **y** su categoría están `Active` y vigentes «hoy»
 * (fecha civil de `America/Lima`). No se exige que una vigencia quepa en la otra: basta con que las dos cubran hoy.
 */
export function isDangerousGoodsSelectable(division: Validity & { readonly class: Validity }, today: string): boolean {
  return isLogisticsSelectable(division, today) && isLogisticsSelectable(division.class, today);
}

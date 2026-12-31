import { absentAs, array, boolean, civilDate, failure, instant, integer, nullable, object, oneOf, success, text, type Parser } from './parse.ts';
import { actor, catalogCode, version } from './party.ts';

/**
 * Catálogos de operación logística de MDM (API-MDM-005 0.3.0 §3.1 a §3.5; `organizacion_arch#ADR-0292` D1 y D3): el **tipo
 * de operación** (`EXPO`, `IMPO`…) y su **régimen** por país, con su eje aduanero o comercial, y los tres catálogos de
 * **contenedor**: tipo (con «Refrigerado»), tamaño (con sus pies y el TEU que calcula el servidor) y tecnología. El código es la clave de
 * la ruta, inmutable y no reutilizable (0292-D1); nada se borra. Todo nace `Inactive` y se activa en un segundo paso; lo
 * sembrado lleva `seeded` y su primera activación es su validación (decisión del propietario del 2026-11-03).
 *
 * El contrato aún no tiene OpenAPI (G-1021): la forma de la respuesta de mantenimiento es PROPUESTA del cliente sobre
 * §2 y §4 —`status` `Active`/`Inactive` como en IC-01, más `seeded`, `firstActivatedAt`, `firstActivatedBy` y `version`
 * como las categorías de servicio— y se lee con tolerancia lo que el servidor pudiera no emitir todavía.
 */

/** §2: recorte, mayúsculas invariantes; empieza por letra o dígito y sigue con letras, dígitos o guion (1 a 20). */
export const LOGISTICS_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,19}$/;

/** Normalización del código de §2: recorte y mayúsculas invariantes (no cambia espacios: se rechazan). */
export function normalizeLogisticsCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/** El contrato no fija la longitud del nombre; el cliente acepta hasta 200 y la interfaz pide hasta 100 (SU-CEX-04). */
export const LOGISTICS_NAME_MAX = 200;

/** Longitud máxima del código aduanero del tipo de operación (OpenAPI de API-MDM-005: 10). */
export const CUSTOMS_CODE_MAX = 10;

/** §2 «Estados»: nace `Inactive`; «Sin activar» es un `Inactive` sin `firstActivatedAt`. */
export const LOGISTICS_STATUSES = ['Active', 'Inactive'] as const;
export type LogisticsStatus = (typeof LOGISTICS_STATUSES)[number];

/**
 * Ejes del régimen que la interfaz conoce (§3.2). El contrato declara `axis` **enumeración abierta**: el cliente acepta
 * cualquier texto y muestra «Otro eje» para el que no conoce (0292-D3.1), sin fallar.
 */
export const KNOWN_REGIME_AXES = ['CUSTOMS', 'COMMERCIAL'] as const;
export type KnownRegimeAxis = (typeof KNOWN_REGIME_AXES)[number];

export function isKnownRegimeAxis(axis: string): axis is KnownRegimeAxis {
  return (KNOWN_REGIME_AXES as readonly string[]).includes(axis);
}

/** Campos comunes de los catálogos de API-MDM-005 en su respuesta de mantenimiento. */
export interface LogisticsCatalogItem {
  readonly code: string;
  readonly name: string;
  /** Vigencia `[validFrom, validTo]` (fechas civiles, «hoy» en la zona horaria del tenant); `validTo` nulo es indefinido. */
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly status: LogisticsStatus;
  /** Valor de la carga inicial: nace inactivo y pendiente de validar hasta su primera activación (RC-06). */
  readonly seeded: boolean;
  /** `null` hasta la primera activación: distingue «Sin activar» de «Inactivo» (RC-04). */
  readonly firstActivatedAt: string | null;
  readonly firstActivatedBy: string | null;
  /** Versión propia del registro: su `ETag` y el `If-Match` de las escrituras. */
  readonly version: number;
}

/** OT-01 y OT-03. */
export interface OperationType extends LogisticsCatalogItem {
  /**
   * Régimen del catálogo de §3.2. El cuerpo lo exige, pero el sembrado de `TRANSPORTE` y `DISTRIBUCION` lo tiene **por
   * decidir** (G-1020, SU-CEX-05): la respuesta lo admite nulo y la interfaz dice «Régimen por decidir».
   */
  readonly regimeCode: string | null;
  /** Código del trámite en la aduana del país de su régimen; opcional y sin verificar contra la tabla oficial (0292-D3.3, G-1020). */
  readonly customsCode: string | null;
}

/** RG-01 y RG-03. */
export interface OperationRegime extends LogisticsCatalogItem {
  /** ISO 3166-1 alfa-2, validado contra Geografía y fijo desde el alta. */
  readonly countryCode: string;
  /** Enumeración abierta: `CUSTOMS`, `COMMERCIAL` u otro que el cliente no conozca. */
  readonly axis: string;
}

/** OT-01: lista completa (colección exenta del filtro mínimo, D-090). */
export interface OperationTypeFilter {
  readonly includeInactive: boolean;
  /** Fecha civil de vigencia; `null`, sin filtrar por vigencia. */
  readonly asOf: string | null;
}

/** RG-01: lista por país (`null`, todos). */
export interface OperationRegimeFilter {
  readonly includeInactive: boolean;
  readonly countryCode: string | null;
}

/** Cuerpo de OT-02 y OT-04: el `PUT` repite el código, que debe coincidir con el de la ruta (`422` `logistics.code_immutable`). */
export interface OperationTypeInput {
  readonly code: string;
  readonly name: string;
  readonly regimeCode: string;
  readonly customsCode: string | null;
  /** Nulo: vigente desde siempre (D-1062). */
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /**
   * Estado deseado (API-MDM-005 0.14.0, D-1062): se aplica con los datos en una sola escritura, o nada; ausente, no cambia.
   * `409` `logistics.regime_inactive` / `logistics.regime_has_active_types` o `403` si una regla lo impide.
   */
  readonly active?: boolean;
}

/** Cuerpo de RG-02: el país queda fijo desde el alta. */
export interface OperationRegimeInput {
  readonly code: string;
  readonly name: string;
  readonly countryCode: string;
  readonly axis: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /**
   * Estado deseado (API-MDM-005 0.14.0, D-1062): se aplica con los datos en una sola escritura, o nada; ausente, no cambia.
   * `409` `logistics.regime_inactive` / `logistics.regime_has_active_types` o `403` si una regla lo impide.
   */
  readonly active?: boolean;
}

/** Cuerpo de RG-04: nombre, eje y vigencia; el código repite el de la ruta y el país no viaja. */
export interface OperationRegimeChange {
  readonly code: string;
  readonly name: string;
  readonly axis: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /**
   * Estado deseado (API-MDM-005 0.14.0, D-1062): se aplica con los datos en una sola escritura, o nada; ausente, no cambia.
   * `409` `logistics.regime_inactive` / `logistics.regime_has_active_types` o `403` si una regla lo impide.
   */
  readonly active?: boolean;
}

/** Cuerpo de OT-06: motivo opcional. Sin motivo no se envía cuerpo. */
export interface LogisticsDeactivateRequest {
  readonly reason: string | null;
}

/** `201` de OT-02 y RG-02: el registro se identifica por su código normalizado. */
export interface LogisticsCreatedResponse {
  readonly code: string;
  readonly version: number;
}

export interface OperationTypeList {
  readonly items: readonly OperationType[];
}

export interface OperationRegimeList {
  readonly items: readonly OperationRegime[];
}

const common = {
  code: catalogCode,
  name: text({ min: 1, max: LOGISTICS_NAME_MAX }),
  validFrom: absentAs(nullable(civilDate), null),
  validTo: absentAs(nullable(civilDate), null),
  status: oneOf(LOGISTICS_STATUSES),
  seeded: absentAs(boolean, false),
  firstActivatedAt: absentAs(nullable(instant), null),
  firstActivatedBy: absentAs(nullable(actor), null),
  version,
};

export const parseOperationType: Parser<OperationType> = object<OperationType>({
  ...common,
  regimeCode: absentAs(nullable(catalogCode), null),
  customsCode: absentAs(nullable(text({ min: 1, max: CUSTOMS_CODE_MAX })), null),
});

export const parseOperationRegime: Parser<OperationRegime> = object<OperationRegime>({
  ...common,
  countryCode: text({ min: 2, max: 2, pattern: /^[A-Z]{2}$/ }),
  axis: text({ min: 1, max: 50 }),
});

export const parseOperationTypeList: Parser<OperationTypeList> = object<OperationTypeList>({ items: array(parseOperationType) });
export const parseOperationRegimeList: Parser<OperationRegimeList> = object<OperationRegimeList>({ items: array(parseOperationRegime) });

export const parseLogisticsCreatedResponse: Parser<LogisticsCreatedResponse> = object<LogisticsCreatedResponse>({
  code: catalogCode,
  version: integer(1),
});

/** ¿Está vigente en la fecha civil `today`? Sin `validFrom`, desde siempre. */
export function isLogisticsCurrent(item: Pick<LogisticsCatalogItem, 'validFrom' | 'validTo'>, today: string): boolean {
  return (item.validFrom === null || item.validFrom <= today) && (item.validTo === null || today <= item.validTo);
}

/** ¿Se ofrece en registros nuevos? Activo y vigente (RC-04). */
export function isLogisticsSelectable(item: Pick<LogisticsCatalogItem, 'status' | 'validFrom' | 'validTo'>, today: string): boolean {
  return item.status === 'Active' && isLogisticsCurrent(item, today);
}

// --- Catálogos de contenedor (§3.3 a §3.5, 0292-D1.2 a D1.4) ---

/** §3.4: los pies del tamaño son un entero de 10 a 60 (`422` `validation.out_of_range`). */
export const CONTAINER_FEET_MIN = 10;
export const CONTAINER_FEET_MAX = 60;

/** TEU que ocupa un tamaño (§3.4, decisión del propietario del 2026-11-03): 1 hasta 20 pies, 2 por encima. */
export type Teu = 1 | 2;

/**
 * Regla del TEU de §3.4. Lo calcula y lo devuelve el servidor (`teu`, de solo lectura); el cliente la usa solo para
 * anticipar el valor en el formulario, y si difieren manda el del servidor (US-CEX-009).
 */
export function teuOf(feet: number): Teu {
  return feet <= 20 ? 1 : 2;
}

/** CT-01 y CT-03. */
export interface ContainerType extends LogisticsCatalogItem {
  /** «Refrigerado»: SIL decide con él la tecnología obligatoria y el cut-off (0292-D4). Fijo tras la primera activación. */
  readonly isReefer: boolean;
}

/** CZ-01 y CZ-03. */
export interface ContainerSize extends LogisticsCatalogItem {
  /** Entero de 10 a 60, fijo tras la primera activación (`409` `logistics.container_size.feet_locked`). */
  readonly feet: number;
  /** Calculado por el servidor y de solo lectura: enviarlo es `400` `validation.field_not_allowed`. */
  readonly teu: Teu;
}

/** CX-01 y CX-03: sin relación con el tipo; qué tipos la exigen lo decide SIL con `isReefer` (0292-D4). */
export type ContainerTechnology = LogisticsCatalogItem;

/** CT-01, CZ-01 y CX-01: lista completa (colecciones exentas del filtro mínimo, D-090). */
export interface ContainerCatalogFilter {
  readonly includeInactive: boolean;
}

/** Cuerpo de CT-02 y CT-04. Cambiar `isReefer` tras la primera activación: `409` `logistics.container_type.reefer_locked`. */
export interface ContainerTypeInput {
  readonly code: string;
  readonly name: string;
  readonly isReefer: boolean;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** Estado deseado (API-MDM-005 0.14.0, D-1062): con los datos y la regla propia en una sola escritura, o nada. */
  readonly active?: boolean;
}

/** Cuerpo de CZ-02 y CZ-04: sin `teu`, que calcula el servidor. */
export interface ContainerSizeInput {
  readonly code: string;
  readonly name: string;
  readonly feet: number;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** Estado deseado (API-MDM-005 0.14.0, D-1062): con los datos y la regla propia en una sola escritura, o nada. */
  readonly active?: boolean;
}

/** Cuerpo de CX-02 y CX-04. */
export interface ContainerTechnologyInput {
  readonly code: string;
  readonly name: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** Estado deseado (API-MDM-005 0.14.0, D-1062): con los datos y la regla propia en una sola escritura, o nada. */
  readonly active?: boolean;
}

export interface ContainerTypeList {
  readonly items: readonly ContainerType[];
}

export interface ContainerSizeList {
  readonly items: readonly ContainerSize[];
}

export interface ContainerTechnologyList {
  readonly items: readonly ContainerTechnology[];
}

const teu: Parser<Teu> = (input, path) => (input === 1 || input === 2 ? success(input) : failure(path, '1 | 2'));

export const parseContainerType: Parser<ContainerType> = object<ContainerType>({ ...common, isReefer: boolean });

export const parseContainerSize: Parser<ContainerSize> = object<ContainerSize>({
  ...common,
  feet: integer(CONTAINER_FEET_MIN, CONTAINER_FEET_MAX),
  teu,
});

export const parseContainerTechnology: Parser<ContainerTechnology> = object<ContainerTechnology>(common);

export const parseContainerTypeList: Parser<ContainerTypeList> = object<ContainerTypeList>({ items: array(parseContainerType) });
export const parseContainerSizeList: Parser<ContainerSizeList> = object<ContainerSizeList>({ items: array(parseContainerSize) });
export const parseContainerTechnologyList: Parser<ContainerTechnologyList> = object<ContainerTechnologyList>({ items: array(parseContainerTechnology) });

// --- Tipo de producto y tipo de embarque (§3.10 y §3.11, propuesta 0.7.0; trasladados desde SIL, PR #266) ---

/**
 * PT-01 y PT-03: código, nombre y vigencia. Sin marcas: si la carga es peligrosa, refrigerada, a granel, perecible o
 * sobredimensionada es un dato de la carga operativa, no del tipo.
 */
export type ProductType = LogisticsCatalogItem;

/** Las ocho modalidades de un tipo de embarque (§3.11), en el orden del contrato; las mismas que publicaba SIL. */
export const SHIPMENT_MODALITIES = [
  'FCL_FCL',
  'LCL_LCL',
  'FCL_LCL',
  'LCL_FCL',
  'BREAKBULK',
  'RORO',
  'AIR_CONSOLIDATED',
  'LAND_CONSOLIDATED',
] as const;

export type ShipmentModality = (typeof SHIPMENT_MODALITIES)[number];

/** ST-01 y ST-03. La modalidad se puede cambiar; otra que no sea de las ocho es `422` `logistics.shipment_type.modality_invalid`. */
export interface ShipmentType extends LogisticsCatalogItem {
  readonly modality: ShipmentModality;
}

/** Cuerpo de PT-02 y PT-04. */
export type ProductTypeInput = ContainerTechnologyInput;

/** Cuerpo de ST-02 y ST-04. */
export interface ShipmentTypeInput {
  readonly code: string;
  readonly name: string;
  readonly modality: ShipmentModality;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** Estado deseado (API-MDM-005 0.14.0, D-1062): con los datos y la regla propia en una sola escritura, o nada. */
  readonly active?: boolean;
}

export interface ProductTypeList {
  readonly items: readonly ProductType[];
}

export interface ShipmentTypeList {
  readonly items: readonly ShipmentType[];
}

const shipmentModality: Parser<ShipmentModality> = (input, path) =>
  typeof input === 'string' && (SHIPMENT_MODALITIES as readonly string[]).includes(input)
    ? success(input as ShipmentModality)
    : failure(path, SHIPMENT_MODALITIES.join(' | '));

export const parseProductType: Parser<ProductType> = object<ProductType>(common);
export const parseShipmentType: Parser<ShipmentType> = object<ShipmentType>({ ...common, modality: shipmentModality });
export const parseProductTypeList: Parser<ProductTypeList> = object<ProductTypeList>({ items: array(parseProductType) });
export const parseShipmentTypeList: Parser<ShipmentTypeList> = object<ShipmentTypeList>({ items: array(parseShipmentType) });

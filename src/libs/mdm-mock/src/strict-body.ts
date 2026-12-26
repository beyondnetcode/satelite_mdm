import { invalid } from './errors.ts';

/**
 * Cuerpos estrictos (D-053, G-666): como `mdm-api`, el mock rechaza con `400` `validation.failed` y
 * `validation.field_not_allowed` todo campo que el contrato no declara en el cuerpo de una petición de
 * API-MDM-002, también en objetos anidados (`primaryIdentifier.x`, `roles[1].x`, `address.x`).
 */
export interface BodyShape {
  readonly fields: readonly string[];
  /** Campos que son un objeto con su propia forma. */
  readonly objects?: Readonly<Record<string, BodyShape>>;
  /** Campos que son un arreglo de objetos con su propia forma. */
  readonly arrays?: Readonly<Record<string, BodyShape>>;
}

const shape = (fields: readonly string[], more: Omit<BodyShape, 'fields'> = {}): BodyShape => ({ fields, ...more });

export const REASON = shape(['reason']);
export const END_VALIDITY = shape(['validTo', 'reason']);
// 0.33.0 (D-074): `companyPartyId`, la empresa para la que vale el rol.
export const ROLE = shape(['roleTypeCode', 'validFrom', 'validTo', 'companyPartyId']);
export const CLASSIFY_PARTY = shape(['schemeCode', 'value', 'validFrom', 'replacesCurrent']);
const IDENTIFIER_FIELDS = ['countryCode', 'schemeCode', 'value', 'validFrom'] as const;
export const ADD_IDENTIFIER = shape([...IDENTIFIER_FIELDS, 'isPrimary', 'replacesPrimary']);
/** Ubicación propia de la organización (D-1057): país y lugar, sin líneas. */
const PARTY_LOCATION = shape(['countryCode', 'placeId']);
export const REGISTER_PARTY = shape(['type', 'code', 'legalName', 'tradeName', 'primaryIdentifier', 'roles', 'location'], {
  objects: { primaryIdentifier: shape(IDENTIFIER_FIELDS), location: PARTY_LOCATION },
  arrays: { roles: ROLE },
});
export const RENAME_PARTY = shape(['legalName', 'tradeName', 'location'], { objects: { location: PARTY_LOCATION } });
// `geoPlace` es de lectura y «se ignora» en la entrada (§5.5): se admite para no romper el reenvío de lo leído.
const ADDRESS = shape(['line1', 'line2', 'geoPlaceId', 'geoPlace', 'ubigeo', 'department', 'province', 'district', 'postalCode', 'countryCode', 'reference', 'localityText', 'administrativeAreaText', 'formattedLines']);
const ESTABLISHMENT_FIELDS = ['kindCode', 'name', 'taxEstablishmentCode', 'isPrincipal', 'address'] as const;
// 0.33.0 (D-074): los propósitos son del establecimiento de una Party; las sedes propias de un Tenant (T-14, T-16) no los tienen.
const PURPOSES = shape(['purposeCode', 'isDefault']);
// 0.35.0: con `locationId`, sin `address`; las sedes de un Tenant tampoco la tienen.
export const CHANGE_ESTABLISHMENT = shape([...ESTABLISHMENT_FIELDS, 'locationId', 'purposes'], { objects: { address: ADDRESS }, arrays: { purposes: PURPOSES } });
export const OPEN_ESTABLISHMENT = shape(['code', ...ESTABLISHMENT_FIELDS, 'locationId', 'purposes'], { objects: { address: ADDRESS }, arrays: { purposes: PURPOSES } });
export const CHANGE_TENANT_BRANCH = shape(ESTABLISHMENT_FIELDS, { objects: { address: ADDRESS } });
export const OPEN_TENANT_BRANCH = shape(['code', ...ESTABLISHMENT_FIELDS], { objects: { address: ADDRESS } });
// Ubicaciones (API-MDM-007, LO-02, LO-04 y LO-07).
const SITE_LOCATION_FIELDS = ['name', 'locationTypeCode', 'countryCode', 'geoPlaceId', 'address', 'point', 'parentLocationId', 'validFrom', 'validTo'] as const;
const SITE_LOCATION_OBJECTS = {
  address: shape(['line1', 'line2', 'localityText', 'administrativeAreaText', 'postalCode', 'reference']),
  point: shape(['latitude', 'longitude', 'elevationMeters', 'precision', 'source', 'sourceCode', 'capturedAt']),
};
export const CHANGE_SITE_LOCATION = shape(SITE_LOCATION_FIELDS, { objects: SITE_LOCATION_OBJECTS });
export const REGISTER_SITE_LOCATION = shape(['code', ...SITE_LOCATION_FIELDS], { objects: SITE_LOCATION_OBJECTS });
export const POINT_PROPOSAL = shape(['countryCode', 'geoPlaceId', 'address'], { objects: { address: shape(['line1', 'localityText', 'administrativeAreaText', 'postalCode']) } });
export const LOCATION_IDENTIFIER = shape(['scheme', 'value', 'externalSystemId', 'validFrom', 'validTo']);
export const PLACE_LINK = shape(['apply', 'expectedLinkable']);
/** Tenant (API-MDM-001 1.0.0): alta manual o vinculada, datos propios y vinculación posterior. */
const TENANT_IDENTIFIER = shape(['countryCode', 'schemeCode', 'value']);
export const REGISTER_TENANT = shape(['code', 'name', 'partyId', 'identifier'], { objects: { identifier: TENANT_IDENTIFIER } });
export const CHANGE_TENANT = shape(['name', 'identifier'], { objects: { identifier: TENANT_IDENTIFIER } });
export const LINK_TENANT_ORGANIZATION = shape(['partyId']);
export const START_RELATIONSHIP = shape(['fromPartyId', 'toPartyId', 'kindCode', 'validFrom', 'validTo']);
export const RELATIONSHIP_KIND_ROLE_RULES = shape(['fromRoleTypeCodes', 'toRoleTypeCodes']);
export const LINK_EXTERNAL_REFERENCE = shape(['systemCode', 'systemInstance', 'externalObjectType', 'externalKey', 'mdmObjectType', 'mdmObjectId']);
const ROLE_TYPE_FIELDS = ['name', 'description', 'unEdifact3035Code', 'allowedPartyTypes', 'requiresFiscalIdentifier', 'nature'] as const;
export const ROLE_TYPE = shape(ROLE_TYPE_FIELDS);
export const CREATE_ROLE_TYPE = shape(['code', ...ROLE_TYPE_FIELDS]);
/** P-27 y P-28 (0.20.0, §5.9): P-28 reemplaza el contacto entero con el mismo cuerpo. */
export const CONTACT = shape(['contactTypeCode', 'fullName', 'jobTitle', 'email', 'phone', 'establishmentId', 'isPrimary', 'replacesPrimary', 'validFrom', 'validTo']);
/** C-20 y C-21 (0.20.0, §3.11): el código solo en el alta. */
export const CONTACT_TYPE = shape(['name', 'description']);
// Lugares y zonas de llenado (F-03, F-04, F-08 y F-09, PROP-MDM-005 §4.2).
const LOCATION = shape(['latitude', 'longitude', 'geofenceRadiusMeters']);
const FILLING_SITE_FIELDS = [
  'name',
  'kindCode',
  'validFrom',
  'validTo',
  'location',
  'locationId',
  'accessReference',
  'maxSimultaneousContainers',
  'acceptsReefer',
  'acceptsDangerousGoods',
  // 0.26.0 §5.10: IMO admitidos, opcional.
  'acceptedDangerousGoodsCodes',
  'scheduleNotes',
  'observations',
] as const;
export const CHANGE_FILLING_SITE = shape(FILLING_SITE_FIELDS, { objects: { location: LOCATION } });
export const OPEN_FILLING_SITE = shape(['code', ...FILLING_SITE_FIELDS], { objects: { location: LOCATION } });
export const FILLING_ZONE = shape(['name', 'maxSimultaneousContainers', 'observations']);
export const ADD_FILLING_ZONE = shape(['code', 'name', 'maxSimultaneousContainers', 'observations']);
export const CREATE_CONTACT_TYPE = shape(['code', 'name', 'description']);
const EXTERNAL_ENTRY = shape(['code', 'name', 'isActive']);
const EXTERNAL_OBJECT_TYPE = shape(['code', 'name', 'isActive', 'appliesTo']);
const EXTERNAL_SYSTEM_FIELDS = ['name', 'description', 'instances', 'objectTypes'] as const;
// PROP-MDM-006 §3.4 (DA-18): C-11 admite `origin` (solo entre GROUP y CUSTOMER) y `acceptsReferences`, que omitidos conservan su valor.
export const EXTERNAL_SYSTEM = shape([...EXTERNAL_SYSTEM_FIELDS, 'origin', 'acceptsReferences'], { arrays: { instances: EXTERNAL_ENTRY, objectTypes: EXTERNAL_OBJECT_TYPE } });
export const CREATE_EXTERNAL_SYSTEM = shape(['code', 'origin', 'acceptsReferences', ...EXTERNAL_SYSTEM_FIELDS], { arrays: { instances: EXTERNAL_ENTRY, objectTypes: EXTERNAL_OBJECT_TYPE } });
// Unidades de negocio (PROP-MDM-006 §5.2): catálogo C-28 y C-29; asignaciones BU-03 a BU-05.
export const CREATE_BUSINESS_UNIT = shape(['code', 'name', 'description']);
export const BUSINESS_UNIT = shape(['name', 'description']);
const BUSINESS_UNIT_SYSTEM = shape(['systemCode', 'systemInstanceCode', 'addedOn']);
export const ASSIGN_BUSINESS_UNIT = shape(['businessUnitCode', 'validFrom', 'validTo', 'observations', 'systems'], { arrays: { systems: BUSINESS_UNIT_SYSTEM } });
export const CHANGE_BUSINESS_UNIT_ASSIGNMENT = shape(['validTo', 'observations', 'systems', 'removedOn'], { arrays: { systems: BUSINESS_UNIT_SYSTEM } });
export const END_BUSINESS_UNIT_ASSIGNMENT = shape(['validTo', 'reason']);

// Maestro de servicios (API-MDM-004 §5): sin `price`, `currency`, `accountCode` ni `supplierPartyId` (ADR-0267 D3, D4).
export const COMMENT = shape(['comment']);
export const TAX_TREATMENT = shape(['countryCode', 'taxAffectationTypeCode', 'detractionCode', 'validFrom', 'validTo']);
export const USAGE = shape(['kind', 'requiredSupplierRoleTypeCode', 'taxTreatments'], { arrays: { taxTreatments: TAX_TREATMENT } });
export const UPDATE_USAGE = shape(['requiredSupplierRoleTypeCode']);
const SERVICE_FIELDS = ['name', 'invoiceDescription', 'categoryCode', 'unitOfMeasureCode', 'additionalDataProfileCode', 'isIntegratedLogisticsService', 'validFrom', 'validTo'] as const;
export const UPDATE_SERVICE = shape(SERVICE_FIELDS);
export const CREATE_SERVICE = shape(['code', ...SERVICE_FIELDS, 'usages'], { arrays: { usages: USAGE } });
export const LINK_SERVICE_REFERENCE = shape(['systemCode', 'systemInstance', 'externalObjectType', 'externalKey']);
/** Asociación del uso con empresa y unidad (S-26, 0.12.0). S-27 usa `END_VALIDITY`. */
export const ADD_USAGE_ASSIGNMENT = shape(['partyId', 'businessUnitCode', 'validFrom', 'validTo']);
/** Categoría (SC-07 y SC-08, PROPUESTA): el `PUT` repite el código. */
export const SERVICE_CATEGORY = shape(['code', 'name']);
/** Unidad de medida (SC-12 y SC-13, PROPUESTA): el `PUT` repite el código. */
export const UNIT_OF_MEASURE = shape(['code', 'name', 'unEce20Code', 'sunatCode']);
/** SC-16 y SC-21 (0.10.0): país y código oficial solo en el alta. */
export const CREATE_TAX_AFFECTATION_TYPE = shape(['code', 'countryCode', 'officialCode', 'name']);
/** SC-18: el `PUT` repite el código; país y código oficial quedan fijos y no viajan. */
export const TAX_AFFECTATION_TYPE = shape(['code', 'name']);
const DETRACTION_RATE = shape(['ratePercent', 'validFrom', 'validTo']);
export const CREATE_DETRACTION_CODE = shape(['code', 'countryCode', 'officialCode', 'name', 'rates'], { arrays: { rates: DETRACTION_RATE } });
/** SC-23: los tramos reemplazan a los guardados. */
export const DETRACTION_CODE = shape(['code', 'name', 'rates'], { arrays: { rates: DETRACTION_RATE } });
/** OT-02 y OT-04 (API-MDM-005 §3.1): el `PUT` repite el código. */
export const OPERATION_TYPE = shape(['code', 'name', 'regimeCode', 'sunatCode', 'validFrom', 'validTo', 'active']);
/** RG-02 (§3.2): el país solo en el alta. */
export const CREATE_OPERATION_REGIME = shape(['code', 'name', 'countryCode', 'axis', 'validFrom', 'validTo', 'active']);
/** RG-04: el país queda fijo y no viaja. */
export const CHANGE_OPERATION_REGIME = shape(['code', 'name', 'axis', 'validFrom', 'validTo', 'active']);
/** CT-02 y CT-04 (API-MDM-005 0.3.0 §3.3). */
export const CONTAINER_TYPE = shape(['code', 'name', 'isReefer', 'validFrom', 'validTo', 'active']);
/** CZ-02 y CZ-04 (§3.4): `teu` lo calcula el servidor y enviarlo es `validation.field_not_allowed`. */
export const CONTAINER_SIZE = shape(['code', 'name', 'feet', 'validFrom', 'validTo', 'active']);
/** CX-02 y CX-04 (§3.5). */
export const CONTAINER_TECHNOLOGY = shape(['code', 'name', 'validFrom', 'validTo', 'active']);
/** PT-02 y PT-04 (§3.10, propuesta): sin marcas de la carga. */
export const PRODUCT_TYPE = shape(['code', 'name', 'validFrom', 'validTo', 'active']);
/** ST-02 y ST-04 (§3.11, propuesta): el modo de transporte no viaja, se deriva de la modalidad. */
export const SHIPMENT_TYPE = shape(['code', 'name', 'modality', 'validFrom', 'validTo', 'active']);
/** DG-03 (§3.7): `hasDivisions`, `divisionCount` y lo demás de solo lectura no viajan (`validation.field_not_allowed`). */
export const DANGEROUS_GOODS_CLASS = shape(['code', 'name', 'description', 'validFrom', 'validTo', 'active']);
/** DD-02 y DD-04 (§3.8): el `PUT` repite `code` y `classCode`. */
export const DANGEROUS_GOODS_DIVISION = shape(['code', 'classCode', 'name', 'description', 'validFrom', 'validTo', 'active']);
/** PI-02 (PROP-MDM-008 §4.2): `code`, `description` y `gisisNumber` opcionales. */
export const CREATE_PORT_INSTITUTION = shape(['portPlaceId', 'institutionPartyId', 'code', 'description', 'gisisNumber']);
/** PI-04: el puerto y la institución no viajan (INV-PI-09, `validation.field_not_allowed`). */
export const CHANGE_PORT_INSTITUTION = shape(['code', 'description', 'gisisNumber']);
/** VS-02 (API-MDM-005 0.8.0 §3.12): `callSign` y `mmsi` opcionales. */
export const CREATE_VESSEL = shape(['imoNumber', 'name', 'flagCountryCode', 'shippingLinePartyId', 'callSign', 'mmsi']);
/** VS-04: `imoNumber` opcional (si llega distinto, `422` `logistics.vessel.imo_immutable`). */
export const CHANGE_VESSEL = shape(['imoNumber', 'name', 'flagCountryCode', 'shippingLinePartyId', 'callSign', 'mmsi']);
/** VS-07. */
export const CORRECT_VESSEL_IMO = shape(['imoNumber', 'reason']);
/** PD-02 y PD-04 (§3.13). */
export const PRODUCT = shape([
  'code', 'name', 'technicalDescription', 'hsCode', 'productTypeCodes', 'unitOfMeasureCode', 'storageTemperatureMinC', 'storageTemperatureMaxC',
  'dangerousGoodsDivisionCode', 'unNumber', 'averageWeightKg', 'averageVolumeM3',
]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstInObjects(body: Record<string, unknown>, bodyShape: BodyShape, prefix: string): string | null {
  for (const [key, child] of Object.entries(bodyShape.objects ?? {})) {
    const found = firstUndeclared(body[key], child, `${prefix}${key}.`);
    if (found !== null) return found;
  }
  return null;
}

function firstInArrays(body: Record<string, unknown>, bodyShape: BodyShape, prefix: string): string | null {
  for (const [key, child] of Object.entries(bodyShape.arrays ?? {})) {
    const items: unknown = body[key];
    if (!Array.isArray(items)) continue;
    for (const [index, item] of items.entries()) {
      const found = firstUndeclared(item, child, `${prefix}${key}[${String(index)}].`);
      if (found !== null) return found;
    }
  }
  return null;
}

/** Ruta del primer campo no declarado, o `null`. */
export function firstUndeclared(body: unknown, bodyShape: BodyShape, prefix = ''): string | null {
  if (!isObject(body)) return null;
  const extra = Object.keys(body).find((key) => !bodyShape.fields.includes(key));
  if (extra !== undefined) return `${prefix}${extra}`;
  return firstInObjects(body, bodyShape, prefix) ?? firstInArrays(body, bodyShape, prefix);
}

/** `400` si el cuerpo trae un campo que el contrato no declara. */
export function assertDeclared(body: unknown, bodyShape: BodyShape): void {
  const field = firstUndeclared(body, bodyShape);
  if (field !== null) invalid(field, 'validation.field_not_allowed');
}

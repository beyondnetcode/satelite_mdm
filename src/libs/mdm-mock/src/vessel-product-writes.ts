import {
  CALL_SIGN_MAX,
  CALL_SIGN_PATTERN,
  HS_CODE_PATTERN,
  IMO_CORRECTION_REASON_MAX,
  IMO_CORRECTION_REASON_MIN,
  MMSI_PATTERN,
  PRODUCT_CODE_PATTERN,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_SEARCH_MAX,
  PRODUCT_SEARCH_MIN,
  PRODUCT_STATUS_FILTERS,
  PRODUCT_TEMPERATURE_MAX,
  PRODUCT_TEMPERATURE_MIN,
  PRODUCT_TYPES_MAX,
  PRODUCT_VOLUME_MAX,
  PRODUCT_WEIGHT_MAX,
  SHIPPING_LINE_ELIGIBILITY_INELIGIBLE,
  SHIPPING_LINE_ROLE,
  UN_NUMBER_PATTERN,
  VESSEL_NAME_MAX,
  VESSEL_SEARCH_MAX,
  VESSEL_SEARCH_MIN,
  VESSEL_STATUS_FILTERS,
  hasAtMostDecimals,
  isValidImoNumber,
  normalizeHsCode,
  normalizeProductCode,
  normalizeVesselSearch,
  type ChangeVesselRequest,
  type CorrectVesselImoRequest,
  type CreateVesselRequest,
  type Product,
  type ProductCreatedResponse,
  type ProductDetail,
  type ProductPage,
  type ProductQuery,
  type ProductRequest,
  type Vessel,
  type VesselCreatedResponse,
  type VesselDetail,
  type VesselPage,
  type VesselQuery,
  type WriteResult,
} from '@mdm/contracts';
import { found, optionalText, requireText, type MockContext } from './context.ts';
import { cursorPage } from './cursor-page.ts';
import { conflict, invalid, preconditionFailed, unprocessable } from './errors.ts';
import { requireAnyFilter } from './listing-rules.ts';
import { fold, requireIfMatch } from './port-institution-writes.ts';
import { institutionName } from './port-institution-seed.ts';
import type { PartyRecord } from './store.ts';
import type { ProductRecord, VesselRecord } from './vessel-product-seed.ts';
import { isRoleCurrent } from './views.ts';

/*
 * Naves (VS-01 a VS-07) y productos (PD-01 a PD-06) de API-MDM-005 0.8.0 (PROP-MDM-009 §3 y §5), con las mismas reglas y el mismo
 * orden que `mdm-api`: `428` → `400` → `404` → `412` → `422` → `409`. La naviera y la bandera se leen al responder; perder el rol no
 * cambia la nave (DA-9). Filtro mínimo de ADR-0283 en VS-01 y PD-01, con `status` que solo no cuenta.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VESSEL_FILTERS = ['search', 'imoNumber', 'shippingLinePartyId', 'flagCountryCode', 'shippingLineEligibility'] as const;
const PRODUCT_FILTERS = ['search', 'productTypeCode', 'withoutProductTypes', 'hsCode', 'dangerousGoodsDivisionCode'] as const;

/** INV-VS-04: organización `Active` con `SHIPPING_LINE` vigente hoy. */
export function isEligibleShippingLine(party: PartyRecord | undefined, today: string): boolean {
  return party?.type === 'ORGANIZATION' && party.status === 'Active' && party.roles.some((role) => role.roleTypeCode === SHIPPING_LINE_ROLE && isRoleCurrent(role, today));
}

function countryName(context: MockContext, code: string): string | null {
  for (const place of context.store.geoPlaces.values()) if (place.type === 'Country' && place.countryCode === code) return place.officialName;
  return null;
}

function isActiveCountry(context: MockContext, code: string): boolean {
  for (const place of context.store.geoPlaces.values()) if (place.type === 'Country' && place.countryCode === code) return place.status === 'Active';
  return false;
}

function vesselView(context: MockContext, record: VesselRecord): Vessel {
  const party = context.store.parties.get(record.shippingLinePartyId);
  return {
    vesselId: record.vesselId,
    imoNumber: record.imoNumber,
    name: record.name,
    flag: { code: record.flagCountryCode, name: countryName(context, record.flagCountryCode) ?? '' },
    shippingLine: {
      partyId: record.shippingLinePartyId,
      code: record.shippingLinePartyCode,
      name: party === undefined ? '' : institutionName(party),
      isEligible: isEligibleShippingLine(party, context.clock.today()),
    },
    callSign: record.callSign,
    mmsi: record.mmsi,
    status: record.isActive ? 'Active' : 'Inactive',
    version: record.version,
  };
}

function searchOf(raw: string | null, max: number): string | null {
  const search = raw === null ? '' : normalizeVesselSearch(raw);
  if (search.length > max) invalid('search', 'validation.search_too_long');
  return search === '' ? null : search;
}

function statusOk(status: string | null, allowed: readonly string[]): void {
  if (status !== null && !allowed.includes(status)) invalid('status', 'validation.status_invalid');
}

/** La bandera del filtro, en mayúsculas; si viene, son dos letras (`400`). */
function flagFilter(value: string | null): string | null {
  if (value === null) return null;
  const flag = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(flag)) invalid('flagCountryCode', 'validation.pattern_mismatch');
  return flag;
}

/** El filtro de elegibilidad llega de la URL: solo admite `ineligible` (`400`). */
function eligibilityOk(value: string | null): void {
  if (value !== null && value !== SHIPPING_LINE_ELIGIBILITY_INELIGIBLE) invalid('shippingLineEligibility', 'validation.value_invalid');
}

/** Reglas de consulta de VS-01: forma (`400`) y filtro mínimo (`422`); un `search` corto no cuenta. */
export function checkVesselListing(query: VesselQuery): { search: string | null; flag: string | null } {
  const search = searchOf(query.search, VESSEL_SEARCH_MAX);
  if (query.imoNumber !== null && !/^[0-9]{7}$/.test(query.imoNumber.trim())) invalid('imoNumber', 'validation.pattern_mismatch');
  if (query.shippingLinePartyId !== null && !UUID.test(query.shippingLinePartyId)) invalid('shippingLinePartyId', 'validation.id_invalid');
  const flag = flagFilter(query.flagCountryCode);
  eligibilityOk(query.shippingLineEligibility);
  statusOk(query.status, VESSEL_STATUS_FILTERS);
  const counted = search !== null && search.length >= VESSEL_SEARCH_MIN ? search : null;
  requireAnyFilter(VESSEL_FILTERS, [counted !== null, query.imoNumber !== null, query.shippingLinePartyId !== null, flag !== null, query.shippingLineEligibility !== null]);
  return { search: counted, flag };
}

function vesselMatches(record: VesselRecord, search: string): boolean {
  return record.imoNumber.startsWith(search) || fold(record.name).includes(fold(search));
}

/** VS-01: orden por nombre e id, por cursor, sin total. */
export function listVessels(context: MockContext, query: VesselQuery): VesselPage {
  const { search, flag } = checkVesselListing(query);
  const today = context.clock.today();
  const rows = [...context.store.vessels.values()]
    .filter((record) => search === null || vesselMatches(record, search))
    .filter((record) => query.imoNumber === null || record.imoNumber === query.imoNumber.trim())
    .filter((record) => query.shippingLinePartyId === null || record.shippingLinePartyId === query.shippingLinePartyId)
    .filter((record) => flag === null || record.flagCountryCode === flag)
    .filter((record) => query.shippingLineEligibility === null || !isEligibleShippingLine(context.store.parties.get(record.shippingLinePartyId), today))
    .filter((record) => query.status === null || record.isActive === (query.status === 'active'))
    .toSorted((a, b) => a.name.localeCompare(b.name) || a.vesselId.localeCompare(b.vesselId))
    .map((record) => ({ id: record.vesselId, record }));
  const page = cursorPage(rows, query, { ...query, limit: undefined, cursor: undefined });
  return { items: page.items.map((item) => vesselView(context, item.record)), nextCursor: page.nextCursor, hasMore: page.hasMore };
}

/** VS-03: la ficha con la última corrección del IMO, el historial de correcciones (de la más reciente a la más antigua) y la auditoría. */
export function getVessel(context: MockContext, vesselId: string): VesselDetail {
  const record = found(context.store.vessels.get(vesselId));
  return {
    ...vesselView(context, record),
    previousImoNumber: record.previousImoNumber,
    imoCorrectionReason: record.imoCorrectionReason,
    imoCorrections: record.imoCorrections.toReversed(),
    createdAt: record.createdAt,
    createdBy: record.createdBy,
    updatedAt: record.updatedAt,
    updatedBy: record.updatedBy,
  };
}

function imoTaken(context: MockContext, imo: string, except: string | null): boolean {
  for (const record of context.store.vessels.values()) if (record.imoNumber === imo && record.vesselId !== except) return true;
  return false;
}

/** Lo editable de la nave tras la forma (`400`), sin reglas de negocio todavía. */
function vesselShape(request: ChangeVesselRequest) {
  const name = requireText('name', request.name, VESSEL_NAME_MAX, 'name');
  const flag = requireText('flagCountryCode', request.flagCountryCode, 2, 'flag_country_code');
  if (typeof request.shippingLinePartyId !== 'string' || !UUID.test(request.shippingLinePartyId)) invalid('shippingLinePartyId', 'validation.id_invalid');
  const callSign = optionalText('callSign', request.callSign, CALL_SIGN_MAX, 'call_sign')?.toUpperCase() ?? null;
  const mmsi = optionalText('mmsi', request.mmsi, 9, 'mmsi');
  return { name, flag, lineId: request.shippingLinePartyId, callSign, mmsi };
}

function checkVesselRules(context: MockContext, shaped: ReturnType<typeof vesselShape>, checks: { readonly flag: boolean; readonly line: boolean }): PartyRecord | undefined {
  if (checks.flag && !isActiveCountry(context, shaped.flag)) unprocessable('logistics.vessel.flag_unknown');
  const party = context.store.parties.get(shaped.lineId);
  if (checks.line && party?.type !== 'ORGANIZATION') unprocessable('logistics.vessel.shipping_line_unknown');
  if (shaped.callSign !== null && !CALL_SIGN_PATTERN.test(shaped.callSign)) unprocessable('logistics.vessel.call_sign_invalid');
  if (shaped.mmsi !== null && !MMSI_PATTERN.test(shaped.mmsi)) unprocessable('logistics.vessel.mmsi_invalid');
  return party;
}

/** La naviera ya validada por `checkVesselRules`; sin ella no hay nave (`422`). */
function shippingLine(party: PartyRecord | undefined): PartyRecord {
  if (party === undefined) unprocessable('logistics.vessel.shipping_line_unknown');
  return party;
}

/** VS-02: nace activa con versión 1. */
export function createVessel(context: MockContext, request: CreateVesselRequest): VesselCreatedResponse {
  const imo = requireText('imoNumber', request.imoNumber, 7, 'imo_number');
  const shaped = vesselShape(request);
  if (!isValidImoNumber(imo)) unprocessable('logistics.vessel.imo_invalid');
  const party = checkVesselRules(context, shaped, { flag: true, line: true });
  if (imoTaken(context, imo, null)) conflict('logistics.vessel.imo_not_unique');
  if (!isEligibleShippingLine(party, context.clock.today())) conflict('logistics.vessel.shipping_line_not_eligible');
  const vesselId = crypto.randomUUID();
  context.store.vessels.set(vesselId, {
    vesselId,
    imoNumber: imo,
    name: shaped.name,
    flagCountryCode: shaped.flag,
    shippingLinePartyId: shaped.lineId,
    shippingLinePartyCode: shippingLine(party).code,
    callSign: shaped.callSign,
    mmsi: shaped.mmsi,
    previousImoNumber: null,
    imoCorrectionReason: null,
    imoCorrections: [],
    isActive: true,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
  return { vesselId, version: 1 };
}

function locateVessel(context: MockContext, vesselId: string, ifMatch: number): VesselRecord {
  const record = found(context.store.vessels.get(vesselId));
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

function touch(context: MockContext, record: VesselRecord | ProductRecord): WriteResult {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

/** VS-04: la bandera y la naviera solo se validan si cambian (DA-9); el IMO no se edita. */
export function changeVessel(context: MockContext, vesselId: string, request: ChangeVesselRequest & { readonly imoNumber?: string | null }, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const shaped = vesselShape(request);
  const record = locateVessel(context, vesselId, ifMatch);
  if (request.imoNumber !== undefined && request.imoNumber !== null && request.imoNumber.trim() !== record.imoNumber) unprocessable('logistics.vessel.imo_immutable');
  const lineChanged = shaped.lineId !== record.shippingLinePartyId;
  const party = checkVesselRules(context, shaped, { flag: shaped.flag !== record.flagCountryCode, line: lineChanged });
  if (lineChanged && !isEligibleShippingLine(party, context.clock.today())) conflict('logistics.vessel.shipping_line_not_eligible');
  record.name = shaped.name;
  record.flagCountryCode = shaped.flag;
  record.callSign = shaped.callSign;
  record.mmsi = shaped.mmsi;
  if (lineChanged) {
    record.shippingLinePartyId = shaped.lineId;
    record.shippingLinePartyCode = shippingLine(party).code;
  }
  return touch(context, record);
}

/** VS-05: reactiva con la naviera elegible. */
export function activateVessel(context: MockContext, vesselId: string, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const record = locateVessel(context, vesselId, ifMatch);
  if (record.isActive) conflict('logistics.already_active');
  if (!isEligibleShippingLine(context.store.parties.get(record.shippingLinePartyId), context.clock.today())) conflict('logistics.vessel.shipping_line_not_eligible');
  record.isActive = true;
  return touch(context, record);
}

/** VS-06. */
export function deactivateVessel(context: MockContext, vesselId: string, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const record = locateVessel(context, vesselId, ifMatch);
  if (!record.isActive) conflict('logistics.already_inactive');
  record.isActive = false;
  return touch(context, record);
}

/** VS-07: corrige el IMO con un motivo de 10 a 500 caracteres y lo anota en el historial; al mismo IMO no cambia nada ni deja entrada. */
export function correctVesselImo(context: MockContext, vesselId: string, request: CorrectVesselImoRequest, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const imo = requireText('imoNumber', request.imoNumber, 7, 'imo_number');
  const reason = requireText('reason', request.reason, IMO_CORRECTION_REASON_MAX, 'reason');
  if (reason.length < IMO_CORRECTION_REASON_MIN) invalid('reason', 'validation.out_of_range');
  const record = locateVessel(context, vesselId, ifMatch);
  if (!isValidImoNumber(imo)) unprocessable('logistics.vessel.imo_invalid');
  if (imoTaken(context, imo, record.vesselId)) conflict('logistics.vessel.imo_not_unique');
  if (imo === record.imoNumber) return { version: record.version };
  const previous = record.imoNumber;
  record.previousImoNumber = previous;
  record.imoNumber = imo;
  record.imoCorrectionReason = reason;
  const result = touch(context, record);
  // El historial solo se añade: quién y cuándo son los de esta escritura, que la siguiente edición no pisa.
  record.imoCorrections.push({ previousImoNumber: previous, newImoNumber: imo, reason, correctedBy: context.actor, correctedAt: context.clock.now() });
  return result;
}

// --- Productos ---

function typeIsCurrent(context: MockContext, code: string): boolean | null {
  const type = context.store.productTypes.get(code);
  if (type === undefined) return null;
  const today = context.clock.today();
  return type.status === 'Active' && (type.validFrom === null || type.validFrom <= today) && (type.validTo === null || type.validTo >= today);
}

function productView(context: MockContext, record: ProductRecord): Product {
  const division = record.dangerousGoodsDivisionCode === null ? null : context.store.dangerousGoodsDivisions.get(record.dangerousGoodsDivisionCode);
  const unit = record.unitOfMeasureCode === null ? null : context.store.unitsOfMeasure.get(record.unitOfMeasureCode);
  return {
    productId: record.productId,
    code: record.code,
    name: record.name,
    technicalDescription: record.technicalDescription,
    hsCode: record.hsCode,
    productTypes: record.productTypes
      .toSorted((a, b) => a.code.localeCompare(b.code))
      .map((link) => ({ code: link.code, name: context.store.productTypes.get(link.code)?.name ?? '', isActive: link.isActive })),
    unitOfMeasure: record.unitOfMeasureCode === null ? null : { code: record.unitOfMeasureCode, name: unit?.name ?? '' },
    storageTemperatureMinC: record.storageTemperatureMinC,
    storageTemperatureMaxC: record.storageTemperatureMaxC,
    dangerousGoodsDivision: record.dangerousGoodsDivisionCode === null ? null : { code: record.dangerousGoodsDivisionCode, name: division?.name ?? '' },
    unNumber: record.unNumber,
    averageWeightKg: record.averageWeightKg,
    averageVolumeM3: record.averageVolumeM3,
    status: record.isActive ? 'Active' : 'Inactive',
    version: record.version,
  };
}

/** Reglas de consulta de PD-01. */
export function checkProductListing(query: ProductQuery): { search: string | null; hsCode: string | null; type: string | null } {
  const search = searchOf(query.search, PRODUCT_SEARCH_MAX);
  const hsCode = query.hsCode === null ? null : normalizeHsCode(query.hsCode);
  if (hsCode !== null && !HS_CODE_PATTERN.test(hsCode)) invalid('hsCode', 'validation.pattern_mismatch');
  const type = query.productTypeCode === null ? null : query.productTypeCode.trim().toUpperCase();
  statusOk(query.status, PRODUCT_STATUS_FILTERS);
  const counted = search !== null && search.length >= PRODUCT_SEARCH_MIN ? search : null;
  requireAnyFilter(PRODUCT_FILTERS, [counted !== null, type !== null, query.withoutProductTypes === true, hsCode !== null, query.dangerousGoodsDivisionCode !== null]);
  return { search: counted, hsCode, type };
}

function productMatches(record: ProductRecord, search: string): boolean {
  const needle = fold(search);
  return fold(record.code).startsWith(needle) || (record.hsCode ?? '').startsWith(search) || fold(record.name).includes(needle);
}

/** PD-01: orden por nombre e id, por cursor, sin total. */
export function listProducts(context: MockContext, query: ProductQuery): ProductPage {
  const { search, hsCode, type } = checkProductListing(query);
  const rows = [...context.store.products.values()]
    .filter((record) => search === null || productMatches(record, search))
    .filter((record) => type === null || record.productTypes.some((link) => link.isActive && link.code === type))
    .filter((record) => query.withoutProductTypes !== true || !record.productTypes.some((link) => link.isActive))
    .filter((record) => hsCode === null || record.hsCode === hsCode)
    .filter((record) => query.dangerousGoodsDivisionCode === null || record.dangerousGoodsDivisionCode === query.dangerousGoodsDivisionCode.trim())
    .filter((record) => query.status === null || record.isActive === (query.status === 'active'))
    .toSorted((a, b) => a.name.localeCompare(b.name) || a.productId.localeCompare(b.productId))
    .map((record) => ({ id: record.productId, record }));
  const page = cursorPage(rows, query, { ...query, limit: undefined, cursor: undefined });
  return { items: page.items.map((item) => productView(context, item.record)), nextCursor: page.nextCursor, hasMore: page.hasMore };
}

/** PD-03. */
export function getProduct(context: MockContext, productId: string): ProductDetail {
  const record = found(context.store.products.get(productId));
  return { ...productView(context, record), createdAt: record.createdAt, createdBy: record.createdBy, updatedAt: record.updatedAt, updatedBy: record.updatedBy };
}

/** Los tipos pedidos, normalizados; una petición que no los trae no tiene ninguno. */
function typeCodes(codes: readonly string[] | null | undefined): string[] {
  return (codes ?? []).map((code) => code.trim().toUpperCase());
}

/** Lo editable del producto tras la forma (`400`). */
function productShape(request: ProductRequest) {
  return {
    name: requireText('name', request.name, PRODUCT_NAME_MAX, 'name'),
    description: optionalText('technicalDescription', request.technicalDescription, PRODUCT_DESCRIPTION_MAX, 'description'),
    hsCode: optionalText('hsCode', request.hsCode, 20, 'hs_code'),
    types: typeCodes(request.productTypeCodes),
    unit: optionalText('unitOfMeasureCode', request.unitOfMeasureCode, 50, 'unit_of_measure_code'),
    division: optionalText('dangerousGoodsDivisionCode', request.dangerousGoodsDivisionCode, 3, 'dangerous_goods_division_code'),
    unNumber: optionalText('unNumber', request.unNumber, 4, 'un_number'),
  };
}

function inRange(value: number | null, range: { readonly min: number; readonly max: number; readonly decimals: number; readonly exclusiveMin?: boolean }): boolean {
  if (value === null) return true;
  const aboveMin = range.exclusiveMin === true ? value > range.min : value >= range.min;
  return aboveMin && value <= range.max && hasAtMostDecimals(value, range.decimals);
}

function checkHsCode(shaped: ReturnType<typeof productShape>): string | null {
  const hsCode = shaped.hsCode === null ? null : normalizeHsCode(shaped.hsCode);
  if (hsCode !== null && !HS_CODE_PATTERN.test(hsCode)) unprocessable('logistics.product.hs_code_invalid');
  return hsCode;
}

/** Los tipos que el producto ya tenía no se revalidan; los nuevos deben existir y estar vigentes. */
function checkProductTypes(context: MockContext, types: readonly string[], current: ProductRecord | null): void {
  if (types.length > PRODUCT_TYPES_MAX || new Set(types).size !== types.length) unprocessable('logistics.product.product_types_invalid');
  const kept = new Set((current?.productTypes ?? []).filter((link) => link.isActive).map((link) => link.code));
  for (const code of types.filter((item) => !kept.has(item))) {
    const isCurrent = typeIsCurrent(context, code);
    if (isCurrent === null) unprocessable('logistics.product.product_type_unknown');
    if (!isCurrent) unprocessable('logistics.product.product_type_inactive');
  }
}

function checkTemperature(min: number | null, max: number | null): void {
  const temperature = { min: PRODUCT_TEMPERATURE_MIN, max: PRODUCT_TEMPERATURE_MAX, decimals: 1 };
  const ordered = min === null || max === null || min <= max;
  if (!inRange(min, temperature) || !inRange(max, temperature) || !ordered) unprocessable('logistics.product.temperature_invalid');
}

/** La división de peligro solo se valida si cambia: debe existir y estar vigente, ella y su clase. */
function checkDangerousGoods(context: MockContext, code: string | null, current: ProductRecord | null): void {
  if (code === null || code === current?.dangerousGoodsDivisionCode) return;
  const division = context.store.dangerousGoodsDivisions.get(code);
  if (division === undefined) unprocessable('logistics.product.dangerous_goods_division_unknown');
  const category = context.store.dangerousGoodsClasses.get(division.classCode);
  if (division.status !== 'Active' || category?.status !== 'Active') unprocessable('logistics.product.dangerous_goods_division_inactive');
}

function checkMeasures(request: ProductRequest): void {
  if (!inRange(request.averageWeightKg, { min: 0, max: PRODUCT_WEIGHT_MAX, decimals: 3, exclusiveMin: true })) unprocessable('logistics.product.weight_invalid');
  if (!inRange(request.averageVolumeM3, { min: 0, max: PRODUCT_VOLUME_MAX, decimals: 3, exclusiveMin: true })) unprocessable('logistics.product.volume_invalid');
}

/** La unidad solo se valida si cambia: debe existir y estar vigente. */
function checkUnit(context: MockContext, code: string | null, current: ProductRecord | null): void {
  if (code === null || code === current?.unitOfMeasureCode) return;
  const unit = context.store.unitsOfMeasure.get(code);
  if (unit === undefined) unprocessable('logistics.product.unit_unknown');
  if (!unit.isActive) unprocessable('logistics.product.unit_inactive');
}

/** Reglas de §3.13 en su orden; `current` es el guardado (los tipos que ya tenía no se revalidan). */
function checkProductRules(context: MockContext, shaped: ReturnType<typeof productShape>, request: ProductRequest, current: ProductRecord | null): string | null {
  const hsCode = checkHsCode(shaped);
  checkProductTypes(context, shaped.types, current);
  checkTemperature(request.storageTemperatureMinC, request.storageTemperatureMaxC);
  checkDangerousGoods(context, shaped.division, current);
  if (shaped.unNumber !== null && !UN_NUMBER_PATTERN.test(shaped.unNumber)) unprocessable('logistics.product.un_number_invalid');
  checkMeasures(request);
  checkUnit(context, shaped.unit, current);
  return hsCode;
}

function assign(record: ProductRecord, shaped: ReturnType<typeof productShape>, request: ProductRequest, hsCode: string | null): void {
  const wanted = new Set(shaped.types);
  for (const link of record.productTypes) link.isActive = wanted.has(link.code);
  for (const code of shaped.types) if (!record.productTypes.some((link) => link.code === code)) record.productTypes.push({ code, isActive: true });
  record.name = shaped.name;
  record.technicalDescription = shaped.description;
  record.hsCode = hsCode;
  record.unitOfMeasureCode = shaped.unit;
  record.storageTemperatureMinC = request.storageTemperatureMinC;
  record.storageTemperatureMaxC = request.storageTemperatureMaxC;
  record.dangerousGoodsDivisionCode = shaped.division;
  record.unNumber = shaped.unNumber;
  record.averageWeightKg = request.averageWeightKg;
  record.averageVolumeM3 = request.averageVolumeM3;
}

/** PD-02: nace activo con versión 1. */
export function createProduct(context: MockContext, request: ProductRequest): ProductCreatedResponse {
  const rawCode = requireText('code', request.code, 100, 'code');
  const shaped = productShape(request);
  const code = normalizeProductCode(rawCode);
  if (!PRODUCT_CODE_PATTERN.test(code)) unprocessable('logistics.code_invalid');
  const hsCode = checkProductRules(context, shaped, request, null);
  if ([...context.store.products.values()].some((record) => record.code === code)) conflict('logistics.code_not_unique');
  const productId = crypto.randomUUID();
  const record: ProductRecord = {
    productId,
    code,
    name: shaped.name,
    technicalDescription: null,
    hsCode: null,
    productTypes: [],
    unitOfMeasureCode: null,
    storageTemperatureMinC: null,
    storageTemperatureMaxC: null,
    dangerousGoodsDivisionCode: null,
    unNumber: null,
    averageWeightKg: null,
    averageVolumeM3: null,
    isActive: true,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  };
  assign(record, shaped, request, hsCode);
  context.store.products.set(productId, record);
  return { productId, version: 1 };
}

function locateProduct(context: MockContext, productId: string, ifMatch: number): ProductRecord {
  const record = found(context.store.products.get(productId));
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

/** PD-04: todo salvo el código. */
export function changeProduct(context: MockContext, productId: string, request: ProductRequest, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const rawCode = requireText('code', request.code, 100, 'code');
  const shaped = productShape(request);
  const record = locateProduct(context, productId, ifMatch);
  if (normalizeProductCode(rawCode) !== record.code) unprocessable('logistics.code_immutable');
  const hsCode = checkProductRules(context, shaped, request, record);
  assign(record, shaped, request, hsCode);
  return touch(context, record);
}

export function activateProduct(context: MockContext, productId: string, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const record = locateProduct(context, productId, ifMatch);
  if (record.isActive) conflict('logistics.already_active');
  record.isActive = true;
  return touch(context, record);
}

export function deactivateProduct(context: MockContext, productId: string, ifMatch: number): WriteResult {
  requireIfMatch(ifMatch);
  const record = locateProduct(context, productId, ifMatch);
  if (!record.isActive) conflict('logistics.already_inactive');
  record.isActive = false;
  return touch(context, record);
}

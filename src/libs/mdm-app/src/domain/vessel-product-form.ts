import {
  CALL_SIGN_PATTERN,
  HS_CODE_PATTERN,
  IMO_CORRECTION_REASON_MAX,
  IMO_CORRECTION_REASON_MIN,
  MMSI_PATTERN,
  PRODUCT_CODE_PATTERN,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_TEMPERATURE_MAX,
  PRODUCT_TEMPERATURE_MIN,
  PRODUCT_TYPES_MAX,
  PRODUCT_VOLUME_MAX,
  PRODUCT_WEIGHT_MAX,
  UN_NUMBER_PATTERN,
  VESSEL_NAME_MAX,
  hasAtMostDecimals,
  isValidImoNumber,
  normalizeHsCode,
  normalizeProductCode,
  type ChangeVesselRequest,
  type CreateVesselRequest,
  type Product,
  type ProductRequest,
  type Vessel,
} from '@mdm/contracts';

/**
 * Formularios de «Naves» y «Productos» (PROP-MDM-009 §9.1): borradores, validación en el navegador con las mismas reglas que el
 * servidor (el servidor decide igual y sus rechazos se muestran junto al campo) y los cuerpos de VS-02, VS-04, VS-07, PD-02 y PD-04.
 * Las incidencias son códigos; los textos amables viven en la presentación.
 */

/**
 * Cómo se presenta una nave en la lista y en su ficha. Una activa cuya naviera no es elegible no se ofrece en SIL: «No disponible»,
 * no «Activa» (su estado guardado no cambia; se resuelve reasignando la naviera, ADR-0301 D3.7).
 */
export type VesselAvailability = 'active' | 'inactive' | 'unavailable';

export function vesselAvailability(vessel: Pick<Vessel, 'status' | 'shippingLine'>): VesselAvailability {
  if (vessel.status !== 'Active') return 'inactive';
  return vessel.shippingLine.isEligible ? 'active' : 'unavailable';
}

/** La naviera elegida en el combobox. */
export interface PickedShippingLine {
  readonly partyId: string;
  readonly code: string;
  readonly name: string;
}

export const VESSEL_FIELDS = ['imoNumber', 'name', 'flag', 'shippingLine', 'callSign', 'mmsi'] as const;
export type VesselField = (typeof VESSEL_FIELDS)[number];
export type VesselIssue = 'required' | 'tooLong' | 'imoInvalid' | 'callSignInvalid' | 'mmsiInvalid';
export type VesselIssues = Partial<Record<VesselField, VesselIssue>>;

export interface VesselDraft {
  readonly imoNumber: string;
  readonly name: string;
  readonly flagCountryCode: string;
  readonly shippingLine: PickedShippingLine | null;
  readonly callSign: string;
  readonly mmsi: string;
}

export const EMPTY_VESSEL_DRAFT: VesselDraft = { imoNumber: '', name: '', flagCountryCode: '', shippingLine: null, callSign: '', mmsi: '' };

export function vesselDraftOf(vessel: Vessel): VesselDraft {
  return {
    imoNumber: vessel.imoNumber,
    name: vessel.name,
    flagCountryCode: vessel.flag.code,
    shippingLine: { partyId: vessel.shippingLine.partyId, code: vessel.shippingLine.code, name: vessel.shippingLine.name },
    callSign: vessel.callSign ?? '',
    mmsi: vessel.mmsi ?? '',
  };
}

/** INV-VS-01 al salir del campo: `null` si está bien o vacío (la obligatoriedad la dice el envío). */
export function imoIssue(raw: string): VesselIssue | null {
  const imo = raw.trim();
  if (imo === '') return null;
  return isValidImoNumber(imo) ? null : 'imoInvalid';
}

function nameIssue(raw: string, max: number): 'required' | 'tooLong' | null {
  const name = raw.trim();
  if (name === '') return 'required';
  return name.length > max ? 'tooLong' : null;
}

/** Un campo opcional con formato: `null` si está vacío o cumple. */
function optionalPattern<I>(raw: string, pattern: RegExp, issue: I): I | null {
  return raw === '' || pattern.test(raw) ? null : issue;
}

function newImoIssue(raw: string): VesselIssue | null {
  return raw.trim() === '' ? 'required' : imoIssue(raw);
}

/** Validación de la nave; `withImo` en el alta (en la edición el IMO no se edita, INV-VS-06). */
export function validateVessel(draft: VesselDraft, withImo: boolean): VesselIssues {
  const checks: ReadonlyArray<readonly [VesselField, VesselIssue | null]> = [
    ['imoNumber', withImo ? newImoIssue(draft.imoNumber) : null],
    ['name', nameIssue(draft.name, VESSEL_NAME_MAX)],
    ['flag', draft.flagCountryCode === '' ? 'required' : null],
    ['shippingLine', draft.shippingLine === null ? 'required' : null],
    ['callSign', optionalPattern(draft.callSign.trim().toUpperCase(), CALL_SIGN_PATTERN, 'callSignInvalid')],
    ['mmsi', optionalPattern(draft.mmsi.trim(), MMSI_PATTERN, 'mmsiInvalid')],
  ];
  return issuesOf(checks);
}

function issuesOf<F extends string, I>(checks: ReadonlyArray<readonly [F, I | null]>): Partial<Record<F, I>> {
  const issues: Partial<Record<F, I>> = {};
  for (const [field, issue] of checks) if (issue !== null) issues[field] = issue;
  return issues;
}

function optional(text: string): string | null {
  const clean = text.trim();
  return clean === '' ? null : clean;
}

export function createVesselRequestOf(draft: VesselDraft, line: PickedShippingLine): CreateVesselRequest {
  return {
    imoNumber: draft.imoNumber.trim(),
    name: draft.name.trim(),
    flagCountryCode: draft.flagCountryCode,
    shippingLinePartyId: line.partyId,
    callSign: optional(draft.callSign.toUpperCase()),
    mmsi: optional(draft.mmsi),
  };
}

export function changeVesselRequestOf(draft: VesselDraft, line: PickedShippingLine): ChangeVesselRequest {
  return { name: draft.name.trim(), flagCountryCode: draft.flagCountryCode, shippingLinePartyId: line.partyId, callSign: optional(draft.callSign.toUpperCase()), mmsi: optional(draft.mmsi) };
}

export type CorrectionIssue = 'required' | 'imoInvalid' | 'sameImo' | 'reasonShort' | 'reasonLong';

/** VS-07: IMO válido y distinto del actual y motivo de 10 a 500 caracteres. */
export function validateImoCorrection(current: string, draft: { readonly imoNumber: string; readonly reason: string }): Partial<Record<'imoNumber' | 'reason', CorrectionIssue>> {
  const issues: Partial<Record<'imoNumber' | 'reason', CorrectionIssue>> = {};
  const imo = draft.imoNumber.trim();
  if (imo === '') issues.imoNumber = 'required';
  else if (!isValidImoNumber(imo)) issues.imoNumber = 'imoInvalid';
  else if (imo === current) issues.imoNumber = 'sameImo';
  const reason = draft.reason.trim();
  if (reason.length < IMO_CORRECTION_REASON_MIN) issues.reason = reason === '' ? 'required' : 'reasonShort';
  else if (reason.length > IMO_CORRECTION_REASON_MAX) issues.reason = 'reasonLong';
  return issues;
}

export const PRODUCT_FIELDS = ['code', 'name', 'technicalDescription', 'hsCode', 'productTypeCodes', 'unitOfMeasureCode', 'temperature', 'dangerousGoodsDivisionCode', 'unNumber', 'averageWeightKg', 'averageVolumeM3'] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];
export type ProductIssue = 'required' | 'tooLong' | 'codeInvalid' | 'hsInvalid' | 'typesTooMany' | 'temperatureInvalid' | 'unInvalid' | 'numberInvalid' | 'weightInvalid' | 'volumeInvalid';
export type ProductIssues = Partial<Record<ProductField, ProductIssue>>;

/** Los números se escriben como texto (coma o punto decimal) y se convierten al enviar. */
export interface ProductDraft {
  readonly code: string;
  readonly name: string;
  readonly technicalDescription: string;
  readonly hsCode: string;
  readonly productTypeCodes: readonly string[];
  readonly unitOfMeasureCode: string;
  readonly storageTemperatureMinC: string;
  readonly storageTemperatureMaxC: string;
  readonly dangerousGoodsDivisionCode: string;
  readonly unNumber: string;
  readonly averageWeightKg: string;
  readonly averageVolumeM3: string;
}

export const EMPTY_PRODUCT_DRAFT: ProductDraft = {
  code: '',
  name: '',
  technicalDescription: '',
  hsCode: '',
  productTypeCodes: [],
  unitOfMeasureCode: '',
  storageTemperatureMinC: '',
  storageTemperatureMaxC: '',
  dangerousGoodsDivisionCode: '',
  unNumber: '',
  averageWeightKg: '',
  averageVolumeM3: '',
};

const text = (value: number | null): string => (value === null ? '' : String(value));

export function productDraftOf(product: Product): ProductDraft {
  return {
    code: product.code,
    name: product.name,
    technicalDescription: product.technicalDescription ?? '',
    hsCode: product.hsCode ?? '',
    productTypeCodes: product.productTypes.filter((type) => type.isActive).map((type) => type.code),
    unitOfMeasureCode: product.unitOfMeasure?.code ?? '',
    storageTemperatureMinC: text(product.storageTemperatureMinC),
    storageTemperatureMaxC: text(product.storageTemperatureMaxC),
    dangerousGoodsDivisionCode: product.dangerousGoodsDivision?.code ?? '',
    unNumber: product.unNumber ?? '',
    averageWeightKg: text(product.averageWeightKg),
    averageVolumeM3: text(product.averageVolumeM3),
  };
}

/** `"5,5"` o `"5.5"` → 5.5; vacío → `null`; no numérico → `NaN`. */
export function numberOf(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  if (clean === '') return null;
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : Number.NaN;
}

function rangeIssue(value: number | null, range: { readonly min: number; readonly max: number; readonly decimals: number; readonly exclusiveMin?: boolean }): boolean {
  if (value === null) return false;
  if (Number.isNaN(value)) return true;
  const aboveMin = range.exclusiveMin === true ? value > range.min : value >= range.min;
  return !aboveMin || value > range.max || !hasAtMostDecimals(value, range.decimals);
}

function temperatureIssue(draft: ProductDraft): boolean {
  const min = numberOf(draft.storageTemperatureMinC);
  const max = numberOf(draft.storageTemperatureMaxC);
  const range = { min: PRODUCT_TEMPERATURE_MIN, max: PRODUCT_TEMPERATURE_MAX, decimals: 1 };
  return rangeIssue(min, range) || rangeIssue(max, range) || (min !== null && max !== null && min > max);
}

function codeIssue(raw: string): ProductIssue | null {
  const code = normalizeProductCode(raw);
  if (code === '') return 'required';
  return PRODUCT_CODE_PATTERN.test(code) ? null : 'codeInvalid';
}

function measureIssue(raw: string, max: number, issue: ProductIssue): ProductIssue | null {
  return rangeIssue(numberOf(raw), { min: 0, max, decimals: 3, exclusiveMin: true }) ? issue : null;
}

/** Validación del producto; `withCode` en el alta (en la edición el código no cambia). */
export function validateProduct(draft: ProductDraft, withCode: boolean): ProductIssues {
  const checks: ReadonlyArray<readonly [ProductField, ProductIssue | null]> = [
    ['code', withCode ? codeIssue(draft.code) : null],
    ['name', nameIssue(draft.name, PRODUCT_NAME_MAX)],
    ['technicalDescription', draft.technicalDescription.trim().length > PRODUCT_DESCRIPTION_MAX ? 'tooLong' : null],
    ['hsCode', optionalPattern(normalizeHsCode(draft.hsCode), HS_CODE_PATTERN, 'hsInvalid')],
    ['productTypeCodes', draft.productTypeCodes.length > PRODUCT_TYPES_MAX ? 'typesTooMany' : null],
    ['temperature', temperatureIssue(draft) ? 'temperatureInvalid' : null],
    ['unNumber', optionalPattern(draft.unNumber.trim(), UN_NUMBER_PATTERN, 'unInvalid')],
    ['averageWeightKg', measureIssue(draft.averageWeightKg, PRODUCT_WEIGHT_MAX, 'weightInvalid')],
    ['averageVolumeM3', measureIssue(draft.averageVolumeM3, PRODUCT_VOLUME_MAX, 'volumeInvalid')],
  ];
  return issuesOf(checks);
}

export function productRequestOf(draft: ProductDraft, code: string): ProductRequest {
  return {
    code: normalizeProductCode(code),
    name: draft.name.trim(),
    technicalDescription: optional(draft.technicalDescription),
    hsCode: optional(draft.hsCode),
    productTypeCodes: draft.productTypeCodes,
    unitOfMeasureCode: optional(draft.unitOfMeasureCode),
    storageTemperatureMinC: numberOf(draft.storageTemperatureMinC),
    storageTemperatureMaxC: numberOf(draft.storageTemperatureMaxC),
    dangerousGoodsDivisionCode: optional(draft.dangerousGoodsDivisionCode),
    unNumber: optional(draft.unNumber),
    averageWeightKg: numberOf(draft.averageWeightKg),
    averageVolumeM3: numberOf(draft.averageVolumeM3),
  };
}

import { describe, expect, it } from 'vitest';
import {
  EMPTY_PRODUCT_DRAFT,
  EMPTY_VESSEL_DRAFT,
  changeVesselRequestOf,
  createVesselRequestOf,
  imoIssue,
  numberOf,
  productRequestOf,
  validateImoCorrection,
  validateProduct,
  validateVessel,
} from './vessel-product-form.ts';
import { parseProductSearch, parseVesselSearch, productQueryOf, productSearchIssue, productSearchToParams, textIssue, vesselQueryOf, vesselSearchIssue, vesselSearchToParams } from './vessel-product-search.ts';

/** Formularios y búsquedas de «Naves» y «Productos» (PROP-MDM-009 §9.1, API-MDM-005 0.8.0 VS-01 a PD-06). */

const LINE = { partyId: '6c1a3b8e-8c1d-4a52-9f3e-0b1f6b2c1d11', code: 'NAVIERA-PACIFICO', name: 'Navipac' };
const VESSEL = { ...EMPTY_VESSEL_DRAFT, imoNumber: '9811012', name: 'Navipac Callao', flagCountryCode: 'PE', shippingLine: LINE };

describe('nave', () => {
  it('el IMO valida su dígito de control al salir del campo; vacío no es un error todavía', () => {
    expect(imoIssue('')).toBeNull();
    expect(imoIssue('9811012')).toBeNull();
    expect(imoIssue('9811013')).toBe('imoInvalid');
    expect(imoIssue('123')).toBe('imoInvalid');
  });

  it('el alta exige IMO, nombre, bandera y naviera; distintivo y MMSI solo si se escriben', () => {
    expect(validateVessel(EMPTY_VESSEL_DRAFT, true)).toEqual({ imoNumber: 'required', name: 'required', flag: 'required', shippingLine: 'required' });
    expect(validateVessel(VESSEL, true)).toEqual({});
    expect(validateVessel({ ...VESSEL, callSign: 'ab-12', mmsi: '12345' }, true)).toEqual({ callSign: 'callSignInvalid', mmsi: 'mmsiInvalid' });
    expect(validateVessel({ ...VESSEL, name: 'x'.repeat(121) }, true)).toEqual({ name: 'tooLong' });
  });

  it('la edición no valida el IMO (no se edita, INV-VS-06)', () => {
    expect(validateVessel({ ...VESSEL, imoNumber: '' }, false)).toEqual({});
  });

  it('los cuerpos de VS-02 y VS-04 recortan, pasan el distintivo a mayúsculas y vacían lo opcional', () => {
    expect(createVesselRequestOf({ ...VESSEL, name: ' Navipac Callao ', callSign: 'obqa2', mmsi: '' }, LINE)).toEqual({
      imoNumber: '9811012',
      name: 'Navipac Callao',
      flagCountryCode: 'PE',
      shippingLinePartyId: LINE.partyId,
      callSign: 'OBQA2',
      mmsi: null,
    });
    expect(changeVesselRequestOf(VESSEL, LINE)).not.toHaveProperty('imoNumber');
  });

  it('la corrección exige un IMO válido distinto del actual y un motivo de 10 a 500 caracteres', () => {
    expect(validateImoCorrection('9811012', { imoNumber: '', reason: '' })).toEqual({ imoNumber: 'required', reason: 'required' });
    expect(validateImoCorrection('9811012', { imoNumber: '9811012', reason: 'corto' })).toEqual({ imoNumber: 'sameImo', reason: 'reasonShort' });
    expect(validateImoCorrection('9811012', { imoNumber: '9811013', reason: 'x'.repeat(501) })).toEqual({ imoNumber: 'imoInvalid', reason: 'reasonLong' });
    expect(validateImoCorrection('9811012', { imoNumber: '9811024', reason: 'Error de digitación en el alta' })).toEqual({});
  });
});

describe('producto', () => {
  const PRODUCT = { ...EMPTY_PRODUCT_DRAFT, code: 'UVA-FRESCA', name: 'Uva fresca' };

  it('los números admiten coma o punto; lo que no es número es NaN', () => {
    expect(numberOf('')).toBeNull();
    expect(numberOf('5,5')).toBe(5.5);
    expect(numberOf('-0.5')).toBe(-0.5);
    expect(numberOf('abc')).toBeNaN();
  });

  it('el alta exige código y nombre; el resto es opcional', () => {
    expect(validateProduct(EMPTY_PRODUCT_DRAFT, true)).toEqual({ code: 'required', name: 'required' });
    expect(validateProduct(PRODUCT, true)).toEqual({});
    expect(validateProduct({ ...PRODUCT, code: 'Ñandú' }, true)).toEqual({ code: 'codeInvalid' });
  });

  it('valida subpartida, ONU, temperatura, peso y volumen con las reglas del servidor', () => {
    const wrong = { ...PRODUCT, hsCode: '0806.10', unNumber: '12', storageTemperatureMinC: '5', storageTemperatureMaxC: '1', averageWeightKg: '0', averageVolumeM3: '1,2345' };
    expect(validateProduct(wrong, true)).toEqual({ hsCode: 'hsInvalid', unNumber: 'unInvalid', temperature: 'temperatureInvalid', averageWeightKg: 'weightInvalid', averageVolumeM3: 'volumeInvalid' });
    expect(validateProduct({ ...PRODUCT, hsCode: '0806.10.00.00', storageTemperatureMinC: '-0,5', storageTemperatureMaxC: '0.5', averageWeightKg: '8.2' }, true)).toEqual({});
    expect(validateProduct({ ...PRODUCT, storageTemperatureMinC: '1.25' }, true)).toEqual({ temperature: 'temperatureInvalid' });
    expect(validateProduct({ ...PRODUCT, productTypeCodes: Array.from({ length: 21 }, (_, index) => `T${String(index)}`) }, true)).toEqual({ productTypeCodes: 'typesTooMany' });
  });

  it('el cuerpo de PD-02/PD-04 normaliza el código, convierte los números y vacía lo opcional', () => {
    expect(productRequestOf({ ...PRODUCT, storageTemperatureMinC: '-0,5', productTypeCodes: ['REFRIGERADO'] }, 'uva-fresca')).toEqual({
      code: 'UVA-FRESCA',
      name: 'Uva fresca',
      technicalDescription: null,
      hsCode: null,
      productTypeCodes: ['REFRIGERADO'],
      unitOfMeasureCode: null,
      storageTemperatureMinC: -0.5,
      storageTemperatureMaxC: null,
      dangerousGoodsDivisionCode: null,
      unNumber: null,
      averageWeightKg: null,
      averageVolumeM3: null,
    });
  });
});

describe('búsquedas (ADR-0283)', () => {
  it('la nave: dirección en español ida y vuelta; el estado solo no basta', () => {
    const params = new URLSearchParams('q=navipac&shipping-line=6C1A3B8E-8C1D-4A52-9F3E-0B1F6B2C1D11&flag=pe&eligibility=ineligible&status=inactive');
    const search = parseVesselSearch(params);
    expect(search).toEqual({ text: 'navipac', shippingLinePartyId: LINE.partyId, flagCountryCode: 'PE', ineligible: true, status: 'inactive' });
    expect(vesselSearchToParams(search).toString()).toBe('q=navipac&shipping-line=6c1a3b8e-8c1d-4a52-9f3e-0b1f6b2c1d11&flag=PE&eligibility=ineligible&status=inactive');
    expect(vesselSearchIssue(parseVesselSearch(new URLSearchParams('status=active')))).toBe('filter_required');
    expect(vesselSearchIssue(parseVesselSearch(new URLSearchParams('q=na')))).toBe('text_too_short');
    expect(vesselSearchIssue(parseVesselSearch(new URLSearchParams('eligibility=ineligible')))).toBeNull();
    expect(parseVesselSearch(new URLSearchParams('shipping-line=no-es-uuid&flag=PER')).shippingLinePartyId).toBeNull();
    expect(vesselQueryOf(search, 'c1')).toMatchObject({ search: 'navipac', shippingLineEligibility: 'ineligible', status: 'inactive', limit: 50, cursor: 'c1' });
  });

  it('el producto: tipo, IMO y «sin tipo» cuentan como filtro; el estado solo, no', () => {
    const search = parseProductSearch(new URLSearchParams('type=refrigerado&division=2.1&without-type=yes&status=active'));
    expect(search).toEqual({ text: null, productTypeCode: 'REFRIGERADO', withoutProductTypes: true, dangerousGoodsDivisionCode: '2.1', status: 'active' });
    expect(productSearchToParams(search).toString()).toBe('type=REFRIGERADO&without-type=yes&division=2.1&status=active');
    expect(productSearchIssue(parseProductSearch(new URLSearchParams('status=active')))).toBe('filter_required');
    expect(productSearchIssue(parseProductSearch(new URLSearchParams('without-type=yes')))).toBeNull();
    expect(productQueryOf(search, null)).toMatchObject({ productTypeCode: 'REFRIGERADO', withoutProductTypes: true, dangerousGoodsDivisionCode: '2.1', limit: 50 });
    expect(textIssue('ab')).toBe('text_too_short');
    expect(textIssue('')).toBeNull();
  });
});

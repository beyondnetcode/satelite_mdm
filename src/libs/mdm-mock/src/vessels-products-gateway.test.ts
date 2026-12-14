import { MdmProblemError, isValidImoNumber, withResponseValidation, type MdmGateway, type MdmProblem, type MdmRole, type ProductQuery, type ProductRequest, type VesselQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Naves y productos en el mock (API-MDM-005 0.8.0 §3.12 y §3.13, PROP-MDM-009 §3 y §10), con las mismas reglas que `mdm-api`. */

const TODAY = '2026-11-25';

const NO_VESSEL_FILTER: VesselQuery = { search: null, imoNumber: null, shippingLinePartyId: null, flagCountryCode: null, shippingLineEligibility: null, status: null, limit: 50, cursor: null };
const NO_PRODUCT_FILTER: ProductQuery = { search: null, productTypeCode: null, withoutProductTypes: null, hsCode: null, dangerousGoodsDivisionCode: null, status: null, limit: 50, cursor: null };

function setup({ role = null }: { role?: MdmRole | null } = {}) {
  const store = new MdmMockStore();
  const api: MdmGateway = withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(TODAY), actor: 'prueba', role }));
  const partyId = (code: string): string => {
    const party = [...store.parties.values()].find((item) => item.code === code);
    if (party === undefined) throw new Error(`Sin organización ${code}`);
    return party.id;
  };
  const vesselId = (imo: string): string => {
    const vessel = [...store.vessels.values()].find((item) => item.imoNumber === imo);
    if (vessel === undefined) throw new Error(`Sin nave ${imo}`);
    return vessel.vesselId;
  };
  return { store, api, partyId, vesselId };
}

async function failure(promise: Promise<unknown>): Promise<MdmProblem> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof MdmProblemError) return error.problem;
    throw error;
  }
  throw new Error('Se esperaba un error');
}

const product = (overrides: Partial<ProductRequest> = {}): ProductRequest => ({
  code: 'granadilla',
  name: 'Granadilla',
  technicalDescription: null,
  hsCode: '0810.90.30.00',
  productTypeCodes: ['REFRIGERADO'],
  unitOfMeasureCode: null,
  storageTemperatureMinC: 4,
  storageTemperatureMaxC: 7.5,
  dangerousGoodsDivisionCode: null,
  unNumber: null,
  averageWeightKg: null,
  averageVolumeM3: null,
  ...overrides,
});

describe('siembra de §10', () => {
  it('ocho naves con IMO válido y naviera; la de NAVIERA-AUSTRAL no es elegible', async () => {
    const { api, partyId } = setup();
    const austral = await api.listVessels({ ...NO_VESSEL_FILTER, shippingLinePartyId: partyId('NAVIERA-AUSTRAL') });
    expect(austral.items.map((item) => [item.imoNumber, item.shippingLine.isEligible])).toEqual([['9811074', false]]);
    const all = [
      ...(await api.listVessels({ ...NO_VESSEL_FILTER, shippingLinePartyId: partyId('NAVIERA-PACIFICO') })).items,
      ...(await api.listVessels({ ...NO_VESSEL_FILTER, shippingLinePartyId: partyId('LINEA-MARITIMA-ANDINA') })).items,
      ...austral.items,
    ];
    expect(all).toHaveLength(8);
    expect(all.every((item) => isValidImoNumber(item.imoNumber))).toBe(true);
    expect(all.find((item) => item.imoNumber === '9811036')?.status).toBe('Inactive');
    expect(all.find((item) => item.imoNumber === '9811206')).toMatchObject({ shippingLine: { code: 'LINEA-MARITIMA-ANDINA' }, version: 2 });
    expect(all.find((item) => item.imoNumber === '9811050')).toMatchObject({ callSign: 'HPAS7', mmsi: '352001234' });
  });

  it('diez productos: uno sin tipo y uno inactivo', async () => {
    const { api } = setup();
    const without = await api.listProducts({ ...NO_PRODUCT_FILTER, withoutProductTypes: true });
    expect(without.items.map((item) => [item.code, item.dangerousGoodsDivision?.code, item.unNumber])).toEqual([['HARINA-DE-PESCADO', '9', '2216']]);
    const langostino = await api.listProducts({ ...NO_PRODUCT_FILTER, search: 'langos' });
    expect(langostino.items[0]?.productTypes.map((type) => type.code)).toEqual(['CONGELADO', 'REFRIGERADO']);
    expect((await api.listProducts({ ...NO_PRODUCT_FILTER, productTypeCode: 'seco', status: 'inactive' })).items.map((item) => item.code)).toEqual(['QUINUA-PERLADA']);
  });
});

describe('naves (VS-01 a VS-07)', () => {
  it('VS-01 sin filtro y con solo el estado es 422 filter_required; con ineligible lista las de naviera no elegible', async () => {
    const { api } = setup();
    expect(await failure(api.listVessels(NO_VESSEL_FILTER))).toMatchObject({ status: 422, code: 'validation.filter_required' });
    expect(await failure(api.listVessels({ ...NO_VESSEL_FILTER, status: 'active' }))).toMatchObject({ status: 422 });
    expect(await failure(api.listVessels({ ...NO_VESSEL_FILTER, search: 'na' }))).toMatchObject({ status: 422 });
    expect((await api.listVessels({ ...NO_VESSEL_FILTER, shippingLineEligibility: 'ineligible' })).items.map((item) => item.name)).toEqual(['Austral Mollendo']);
    expect((await api.listVessels({ ...NO_VESSEL_FILTER, search: 'andina' })).items.map((item) => item.name)).toEqual(['Andina Chancay', 'Andina Ilo', 'Andina Pisco', 'Andina Salaverry']);
    expect((await api.listVessels({ ...NO_VESSEL_FILTER, search: '981101' })).items.map((item) => item.imoNumber)).toEqual(['9811012']);
  });

  it('VS-02 nace activa; IMO sin dígito de control, repetido, naviera no elegible y bandera desconocida', async () => {
    const { api, partyId } = setup();
    const request = { imoNumber: '9074729', name: 'Navipac Pisco', flagCountryCode: 'PE', shippingLinePartyId: partyId('NAVIERA-PACIFICO'), callSign: 'obqa', mmsi: null };
    const created = await api.createVessel(request);
    expect(created.version).toBe(1);
    expect(await api.getVessel(created.vesselId)).toMatchObject({ status: 'Active', callSign: 'OBQA', createdBy: 'prueba' });
    expect(await failure(api.createVessel({ ...request, imoNumber: '9074720' }))).toMatchObject({ status: 422, code: 'logistics.vessel.imo_invalid' });
    expect(await failure(api.createVessel(request))).toMatchObject({ status: 409, code: 'logistics.vessel.imo_not_unique' });
    expect(await failure(api.createVessel({ ...request, imoNumber: '9811218', shippingLinePartyId: partyId('NAVIERA-AUSTRAL') }))).toMatchObject({
      status: 409,
      code: 'logistics.vessel.shipping_line_not_eligible',
    });
    expect(await failure(api.createVessel({ ...request, imoNumber: '9811218', flagCountryCode: 'XX' }))).toMatchObject({ code: 'logistics.vessel.flag_unknown' });
    expect(await failure(api.createVessel({ ...request, imoNumber: '9811218', mmsi: '123' }))).toMatchObject({ code: 'logistics.vessel.mmsi_invalid' });
  });

  it('VS-04 conservar la naviera que perdió el rol se admite; cambiar a ella no; el IMO no se edita', async () => {
    const { api, partyId, vesselId } = setup();
    const mollendo = vesselId('9811074');
    const austral = partyId('NAVIERA-AUSTRAL');
    await expect(api.changeVessel(mollendo, { name: 'Austral Mollendo II', flagCountryCode: 'CL', shippingLinePartyId: austral, callSign: null, mmsi: null }, 1)).resolves.toEqual({ version: 2 });
    const callao = vesselId('9811012');
    expect(await failure(api.changeVessel(callao, { name: 'Navipac Callao', flagCountryCode: 'PE', shippingLinePartyId: austral, callSign: null, mmsi: null }, 1))).toMatchObject({
      code: 'logistics.vessel.shipping_line_not_eligible',
    });
    expect(await failure(api.changeVessel(callao, { name: 'Navipac Callao', flagCountryCode: 'PE', shippingLinePartyId: austral, callSign: null, mmsi: null }, 9))).toMatchObject({ status: 412 });
  });

  it('VS-05 VS-06 y VS-07 con el permiso del Responsable', async () => {
    const { api, vesselId } = setup();
    const mollendo = vesselId('9811074');
    await expect(api.deactivateVessel(mollendo, 1)).resolves.toEqual({ version: 2 });
    expect(await failure(api.activateVessel(mollendo, 2))).toMatchObject({ code: 'logistics.vessel.shipping_line_not_eligible' });
    const ilo = vesselId('9811036');
    await expect(api.activateVessel(ilo, 2)).resolves.toEqual({ version: 3 });
    await expect(api.correctVesselImo(ilo, { imoNumber: '9811218', reason: 'Error de digitación en el alta.' }, 3)).resolves.toEqual({ version: 4 });
    expect(await api.getVessel(ilo)).toMatchObject({ imoNumber: '9811218', previousImoNumber: '9811036', imoCorrectionReason: 'Error de digitación en el alta.' });
    const analyst = setup({ role: 'ANALISTA_DATOS_MAESTROS' });
    expect(await failure(analyst.api.correctVesselImo(analyst.vesselId('9811012'), { imoNumber: '9811218', reason: 'Error de digitación.' }, 1))).toMatchObject({ status: 403 });
  });

  it('VS-03 lleva el historial de correcciones del IMO, de la más reciente a la más antigua, y VS-07 lo amplía sin tocar lo anterior', async () => {
    const { api, vesselId } = setup();
    const pisco = vesselId('9811062');
    const seeded = await api.getVessel(pisco);
    expect(seeded.version).toBe(3);
    expect(seeded.imoCorrections.map((correction) => [correction.previousImoNumber, correction.newImoNumber])).toEqual([
      ['9811098', '9811062'],
      ['9811086', '9811098'],
    ]);
    expect(seeded.imoCorrections.every((correction) => correction.correctedBy === 'responsable.mdm' && correction.reason.length >= 10)).toBe(true);
    expect(seeded).toMatchObject({ previousImoNumber: '9811098', imoCorrectionReason: seeded.imoCorrections[0]?.reason });
    expect((await api.getVessel(vesselId('9811012'))).imoCorrections).toEqual([]);

    await expect(api.correctVesselImo(pisco, { imoNumber: '9811218', reason: 'Tercera corrección, de prueba.' }, 3)).resolves.toEqual({ version: 4 });
    const after = await api.getVessel(pisco);
    expect(after.imoCorrections[0]).toMatchObject({ previousImoNumber: '9811062', newImoNumber: '9811218', reason: 'Tercera corrección, de prueba.' });
    expect(after.imoCorrections.slice(1)).toEqual(seeded.imoCorrections);

    await expect(api.correctVesselImo(pisco, { imoNumber: '9811218', reason: 'Al mismo número, sin efecto.' }, 4)).resolves.toEqual({ version: 4 });
    expect((await api.getVessel(pisco)).imoCorrections).toHaveLength(3);
  });
});

describe('productos (PD-01 a PD-06)', () => {
  it('PD-01 exige filtro; withoutProductTypes falso no cuenta', async () => {
    const { api } = setup();
    expect(await failure(api.listProducts(NO_PRODUCT_FILTER))).toMatchObject({ status: 422, code: 'validation.filter_required' });
    expect(await failure(api.listProducts({ ...NO_PRODUCT_FILTER, withoutProductTypes: false }))).toMatchObject({ status: 422 });
    expect((await api.listProducts({ ...NO_PRODUCT_FILTER, hsCode: '0804.40.00.00' })).items.map((item) => item.code)).toEqual(['PALTA-HASS']);
  });

  it('PD-02 normaliza el código y la subpartida y valida en el orden del contrato', async () => {
    const { api } = setup();
    const created = await api.createProduct(product());
    expect(await api.getProduct(created.productId)).toMatchObject({ code: 'GRANADILLA', hsCode: '0810903000', productTypes: [{ code: 'REFRIGERADO', isActive: true }] });
    expect(await failure(api.createProduct(product()))).toMatchObject({ status: 409, code: 'logistics.code_not_unique' });
    expect(await failure(api.createProduct(product({ code: 'X1', productTypeCodes: ['GRANEL'] })))).toMatchObject({ code: 'logistics.product.product_type_unknown' });
    expect(await failure(api.createProduct(product({ code: 'X2', productTypeCodes: ['SECO', 'SECO'] })))).toMatchObject({ code: 'logistics.product.product_types_invalid' });
    expect(await failure(api.createProduct(product({ code: 'X3', storageTemperatureMinC: 8, storageTemperatureMaxC: 2 })))).toMatchObject({ code: 'logistics.product.temperature_invalid' });
    expect(await failure(api.createProduct(product({ code: 'X4', unNumber: '22' })))).toMatchObject({ code: 'logistics.product.un_number_invalid' });
    expect(await failure(api.createProduct(product({ code: 'X5', averageWeightKg: 0 })))).toMatchObject({ code: 'logistics.product.weight_invalid' });
    expect(await failure(api.createProduct(product({ code: 'X6', unitOfMeasureCode: 'NO-EXISTE' })))).toMatchObject({ code: 'logistics.product.unit_unknown' });
    expect(await failure(api.createProduct(product({ code: 'X7', dangerousGoodsDivisionCode: '7' })))).toMatchObject({ status: 422 });
  });

  it('PD-04 conserva el tipo que ya tenía aunque se desactive y deja inactivo el que se quita; el código no cambia', async () => {
    const { api, store } = setup();
    const langostino = [...store.products.values()].find((item) => item.code === 'LANGOSTINO')!;
    await api.deactivateProductType('CONGELADO', 2);
    const request = product({ code: 'LANGOSTINO', name: 'Langostino', productTypeCodes: ['CONGELADO'], hsCode: null });
    await expect(api.changeProduct(langostino.productId, request, 1)).resolves.toEqual({ version: 2 });
    expect((await api.getProduct(langostino.productId)).productTypes).toEqual([
      { code: 'CONGELADO', name: 'Congelado', isActive: true },
      { code: 'REFRIGERADO', name: 'Refrigerado', isActive: false },
    ]);
    expect(await failure(api.changeProduct(langostino.productId, { ...request, productTypeCodes: ['CONGELADO', 'REFRIGERADO'], code: 'OTRO' }, 2))).toMatchObject({ code: 'logistics.code_immutable' });
    await expect(api.deactivateProduct(langostino.productId, 2)).resolves.toEqual({ version: 3 });
    expect(await failure(api.deactivateProduct(langostino.productId, 3))).toMatchObject({ code: 'logistics.already_inactive' });
  });
});

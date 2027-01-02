import { MdmProblemError, withResponseValidation, type CreateDetractionCodeInput, type CreateTaxAffectationTypeInput, type MdmErrorCode, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Catálogos tributarios por país en el mock (API-MDM-004 0.10.0 §3.10, SC-16 a SC-25). */

const TODAY = '2026-11-04';

function gateway({ store = new MdmMockStore(), role = null, today = TODAY }: { store?: MdmMockStore; role?: MdmRole | null; today?: string } = {}): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(today), actor: 'prueba', role }));
}

async function failure(promise: Promise<unknown>): Promise<{ readonly status: number; readonly code: MdmErrorCode; readonly errors: Readonly<Record<string, readonly string[]>> }> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof MdmProblemError) return { status: error.problem.status, code: error.problem.code, errors: error.problem.errors };
    throw error;
  }
  throw new Error('Se esperaba un error del contrato');
}

const AFFECTATION: CreateTaxAffectationTypeInput = { code: ' pe-99 ', countryCode: 'PE', officialCode: ' 99 ', name: 'Afectación de prueba' };
const DETRACTION: CreateDetractionCodeInput = {
  code: 'PE-999',
  countryCode: 'PE',
  officialCode: '999',
  name: 'Detracción de prueba',
  rates: [{ ratePercent: 10, validFrom: '2018-04-01', validTo: '2026-11-30' }, { ratePercent: 4, validFrom: '2026-12-01', validTo: null }],
};
const PE99 = { countryCode: 'PE', code: 'PE-99' };
const PE999 = { countryCode: 'PE', code: 'PE-999' };

describe('MockMdmGateway — catálogos tributarios (SC-16 a SC-25)', () => {
  it('SC-16 y SC-17: normaliza, nace Inactive con versión 1 y la ficha es por (país, código) exacto', async () => {
    const api = gateway();
    await expect(api.createTaxAffectationType(AFFECTATION)).resolves.toEqual({ countryCode: 'PE', code: 'PE-99', version: 1 });
    expect(await api.getTaxAffectationType(PE99)).toMatchObject({ isActive: false, officialCode: '99', seeded: false, firstActivatedAt: null, version: 1 });
    expect(await failure(api.getTaxAffectationType({ countryCode: 'CL', code: 'PE-99' }))).toMatchObject({ status: 404 });
    expect(await failure(api.getTaxAffectationType({ countryCode: 'PE', code: 'pe-99' }))).toMatchObject({ status: 404 });
    expect((await api.listTaxAffectationTypes({ countryCode: 'PE', includeInactive: false })).items.some((item) => item.code === 'PE-99')).toBe(false);
  });

  it('SC-16: el código repetido es 409, sin el país o fuera de patrón 422, el oficial inválido 422 y la forma 400', async () => {
    const api = gateway();
    expect(await failure(api.createTaxAffectationType({ ...AFFECTATION, code: 'PE-10' }))).toMatchObject({ status: 409, code: 'tax_affectation_type.code_not_unique' });
    expect(await failure(api.createTaxAffectationType({ ...AFFECTATION, code: 'CL-99' }))).toMatchObject({ status: 422, code: 'tax_affectation_type.code_invalid' });
    expect(await failure(api.createTaxAffectationType({ ...AFFECTATION, officialCode: '1-0' }))).toMatchObject({ status: 422, code: 'tax_affectation_type.official_code_invalid' });
    expect(await failure(api.createTaxAffectationType({ ...AFFECTATION, countryCode: 'pe' }))).toMatchObject({ status: 400, errors: { countryCode: ['validation.country_code_invalid'] } });
    expect(await failure(api.createTaxAffectationType({ ...AFFECTATION, name: ' ' }))).toMatchObject({ status: 400, errors: { name: ['validation.name_required'] } });
    const extra = { ...AFFECTATION, isActive: true } as CreateTaxAffectationTypeInput;
    expect(await failure(api.createTaxAffectationType(extra))).toMatchObject({ status: 400, errors: { isActive: ['validation.field_not_allowed'] } });
  });

  it('active va en el alta y en el PUT, en la misma versión; sin él, el estado no cambia y la primera activación se anota una vez', async () => {
    const api = gateway();
    await api.createTaxAffectationType({ ...AFFECTATION, active: true });
    const born = await api.getTaxAffectationType(PE99);
    expect(born).toMatchObject({ isActive: true, version: 1 });
    expect(born.firstActivatedAt).not.toBeNull();
    await api.changeTaxAffectationType(PE99, { code: 'PE-99', name: 'Otro', active: null }, 1);
    expect(await api.getTaxAffectationType(PE99)).toMatchObject({ isActive: true, version: 2 });
    await api.changeTaxAffectationType(PE99, { code: 'PE-99', name: 'Otro', active: false }, 2);
    expect(await api.getTaxAffectationType(PE99)).toMatchObject({ isActive: false, version: 3, firstActivatedAt: born.firstActivatedAt });

    await api.createDetractionCode({ ...DETRACTION, active: null });
    expect(await api.getDetractionCode(PE999)).toMatchObject({ isActive: false, firstActivatedAt: null });
    await api.changeDetractionCode(PE999, { code: 'PE-999', name: 'Otro', rates: [], active: true }, 1);
    const changed = await api.getDetractionCode(PE999);
    expect(changed).toMatchObject({ isActive: true, version: 2, rates: [] });
    expect(changed.firstActivatedAt).not.toBeNull();
  });

  it('SC-16 y SC-21: el código oficial no se repite en el país; sí entre catálogos y entre países', async () => {
    const api = gateway();
    expect(await failure(api.createTaxAffectationType({ ...AFFECTATION, officialCode: '10' }))).toMatchObject({ status: 409, code: 'tax_affectation_type.official_code_not_unique' });
    expect(await failure(api.createDetractionCode({ ...DETRACTION, officialCode: '037' }))).toMatchObject({ status: 409, code: 'detraction_code.official_code_not_unique' });
    await expect(api.createTaxAffectationType({ ...AFFECTATION, code: 'EC-10', countryCode: 'EC', officialCode: '10' })).resolves.toMatchObject({ code: 'EC-10' });
  });

  it('SC-21 y SC-23: el mismo orden que mdm-api: forma, existencia, versión, código, tasa, solape y repetido', async () => {
    const api = gateway();
    const body = (code: string, ...rates: readonly object[]) => ({ code, name: 'X', rates }) as Parameters<MdmGateway['changeDetractionCode']>[1];
    const bad = { ratePercent: 200, validFrom: '2026-01-01', validTo: null };
    const missing = { countryCode: 'PE', code: 'PE-998' };
    expect(await failure(api.createDetractionCode({ ...DETRACTION, code: 'MAL', rates: [{ ...bad, validTo: '2025-01-01' }] }))).toMatchObject({ status: 400, errors: { 'rates[0].validTo': ['validation.valid_to_before_valid_from'] } });
    expect(await failure(api.createDetractionCode({ ...DETRACTION, code: 'PE-037', rates: [bad] }))).toMatchObject({ status: 422, code: 'detraction_code.rate_invalid' });
    // 8,2 × 100 no es exacto en coma flotante: sigue siendo una tasa de dos decimales.
    await api.createDetractionCode({ ...DETRACTION, rates: [{ ratePercent: 8.2, validFrom: '2026-01-01', validTo: null }] });
    expect(await failure(api.changeDetractionCode(missing, body('PE-1', { validFrom: '2026-01-01' }), 9))).toMatchObject({ status: 400, errors: { 'rates[0].ratePercent': ['validation.required'] } });
    expect(await failure(api.changeDetractionCode(missing, body('PE-1', { ratePercent: 1 }), 9))).toMatchObject({ status: 400, errors: { 'rates[0].validFrom': ['validation.required'] } });
    expect(await failure(api.changeDetractionCode(missing, body('PE-1', bad), 9))).toMatchObject({ status: 404 });
    expect(await failure(api.changeDetractionCode(PE999, body('PE-1', bad), 9))).toMatchObject({ status: 412 });
    expect(await failure(api.changeDetractionCode(PE999, body('PE-1', bad), 1))).toMatchObject({ status: 422, code: 'detraction_code.code_immutable' });
    expect(await failure(api.changeDetractionCode(PE999, body('PE-999', bad, bad), 1))).toMatchObject({ status: 422, code: 'detraction_code.rate_invalid' });
  });

  it('SC-18 a SC-20: If-Match, 422 code_immutable, 409 already_* y la primera activación anotada', async () => {
    const api = gateway();
    await api.createTaxAffectationType(AFFECTATION);
    expect(await failure(api.changeTaxAffectationType(PE99, { code: 'PE-99', name: 'Nuevo' }, 7))).toMatchObject({ status: 412 });
    expect(await failure(api.changeTaxAffectationType(PE99, { code: 'PE-98', name: 'Nuevo' }, 1))).toMatchObject({ status: 422, code: 'tax_affectation_type.code_immutable' });
    const extra = { code: 'PE-99', name: 'Nuevo', officialCode: '11' } as { code: string; name: string };
    expect(await failure(api.changeTaxAffectationType(PE99, extra, 1))).toMatchObject({ status: 400, errors: { officialCode: ['validation.field_not_allowed'] } });
    await expect(api.changeTaxAffectationType(PE99, { code: 'pe-99', name: 'Nombre corregido' }, 1)).resolves.toEqual({ version: 2 });
    expect(await failure(api.deactivateTaxAffectationType(PE99, 2))).toMatchObject({ status: 409, code: 'tax_affectation_type.already_inactive' });
    await expect(api.activateTaxAffectationType(PE99, 2)).resolves.toEqual({ version: 3 });
    expect(await failure(api.activateTaxAffectationType(PE99, 3))).toMatchObject({ status: 409, code: 'tax_affectation_type.already_active' });
    expect(await api.getTaxAffectationType(PE99)).toMatchObject({ name: 'Nombre corregido', isActive: true, firstActivatedBy: 'prueba', version: 3 });
  });

  it('SC-21 a SC-23: tramos ordenados, la tasa de hoy, y 422 por solape o tasa inválida', async () => {
    const store = new MdmMockStore();
    await gateway({ store }).createDetractionCode(DETRACTION);
    expect(await gateway({ store }).getDetractionCode(PE999)).toMatchObject({ ratePercent: 10, rates: [{ validFrom: '2018-04-01' }, { validFrom: '2026-12-01' }] });
    expect((await gateway({ store, today: '2026-12-01' }).getDetractionCode(PE999)).ratePercent).toBe(4);
    const list = await gateway({ store, today: '2017-01-01' }).listDetractionCodes({ countryCode: 'PE', includeInactive: true });
    expect(list.items.find((item) => item.code === 'PE-999')?.ratePercent).toBeNull();
    const api = gateway({ store });
    const overlap = { code: 'PE-999', name: 'X', rates: [{ ratePercent: 10, validFrom: '2018-04-01', validTo: null }, { ratePercent: 4, validFrom: '2026-12-01', validTo: null }] };
    expect(await failure(api.changeDetractionCode(PE999, overlap, 1))).toMatchObject({ status: 422, code: 'detraction_code.rates_overlap' });
    expect(await failure(api.changeDetractionCode(PE999, { code: 'PE-999', name: 'X', rates: [{ ratePercent: 12.345, validFrom: '2018-04-01', validTo: null }] }, 1))).toMatchObject({
      status: 422,
      code: 'detraction_code.rate_invalid',
    });
    const nested = { code: 'PE-999', name: 'X', rates: [{ ratePercent: 1, validFrom: '2018-04-01', validTo: null, tasa: 1 }] };
    expect(await failure(api.changeDetractionCode(PE999, nested, 1))).toMatchObject({ status: 400, errors: { 'rates[0].tasa': ['validation.field_not_allowed'] } });
    expect(await failure(api.changeDetractionCode(PE999, { code: 'PE-999', name: 'X' } as typeof overlap, 1))).toMatchObject({ status: 400, errors: { rates: ['validation.required'] } });
    await expect(api.changeDetractionCode(PE999, { code: 'PE-999', name: 'X', rates: [] }, 1)).resolves.toEqual({ version: 2 });
    expect(await api.getDetractionCode(PE999)).toMatchObject({ rates: [], ratePercent: null });
  });

  it('la carga inicial: activa, sembrada y sin primera activación; el 027 sin tramo y el 037 al 12 % desde 2018-04-01', async () => {
    const api = gateway();
    expect(await api.getTaxAffectationType({ countryCode: 'PE', code: 'PE-10' })).toMatchObject({ isActive: true, seeded: true, firstActivatedAt: null });
    expect(await api.getDetractionCode({ countryCode: 'PE', code: 'PE-027' })).toMatchObject({ ratePercent: null, rates: [] });
    expect(await api.getDetractionCode({ countryCode: 'PE', code: 'PE-037' })).toMatchObject({ ratePercent: 12, rates: [{ ratePercent: 12, validFrom: '2018-04-01', validTo: null }] });
  });

  it('desactivar no toca los servicios: un tratamiento nuevo con el código desactivado es 409', async () => {
    const store = new MdmMockStore();
    const api = gateway({ store });
    const pe10 = await api.getTaxAffectationType({ countryCode: 'PE', code: 'PE-10' });
    await api.deactivateTaxAffectationType({ countryCode: 'PE', code: 'PE-10' }, pe10.version);
    const services = [...store.services.values()].filter((service) => service.usages.some((usage) => usage.taxTreatments.some((t) => t.taxAffectationTypeCode === 'PE-10')));
    expect(services.length).toBeGreaterThan(0);
    const draft = services.find((service) => service.status === 'Draft');
    if (draft === undefined) throw new Error('Falta un borrador sembrado con PE-10');
    const usage = draft.usages[0];
    if (usage === undefined) throw new Error('Sin uso');
    const treatment = { countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: null, validFrom: '2030-01-01', validTo: null };
    expect(await failure(api.addServiceTaxTreatment(draft.id, usage.kind, treatment, draft.version))).toMatchObject({ status: 409, code: 'service.tax_treatment.affectation_inactive' });
  });

  it('sin país, SC-03 y SC-04 devuelven los de todos; un servicio se activa con tributación de cualquier país (G-730, D-097)', async () => {
    const store = new MdmMockStore();
    const api = gateway({ store });
    await api.createTaxAffectationType({ code: 'CL-19', countryCode: 'CL', officialCode: '19', name: 'Afecto a IVA' });
    await api.activateTaxAffectationType({ countryCode: 'CL', code: 'CL-19' }, 1);
    const all = await api.listTaxAffectationTypes({ countryCode: null, includeInactive: false });
    expect(new Set(all.items.map((item) => item.countryCode))).toEqual(new Set(['PE', 'CL']));

    const taxTreatments = [{ countryCode: 'CL', taxAffectationTypeCode: 'CL-19', detractionCode: null, validFrom: '2026-01-01', validTo: null }];
    const base = { name: 'Flete en Chile', invoiceDescription: null, categoryCode: 'TRANSPORT', unitOfMeasureCode: 'TRIP', additionalDataProfileCode: null, isIntegratedLogisticsService: false, validFrom: '2026-01-01', validTo: null };
    const created = await api.createService({ ...base, code: 'FLETE-CL', usages: [{ kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments }] });
    await expect(api.requestServiceActivation(created.id, { comment: null }, created.version)).resolves.toMatchObject({ version: created.version + 1 });
    const bare = await api.createService({ ...base, code: 'FLETE-SIN', usages: [{ kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments: [] }] });
    expect(await failure(api.requestServiceActivation(bare.id, { comment: null }, bare.version))).toMatchObject({ code: 'service.activation.requirements_unmet' });
  });

  it('escribir exige service.approve: la analista recibe 403', async () => {
    const analyst = gateway({ role: 'ANALISTA_DATOS_MAESTROS' });
    expect(await failure(analyst.createDetractionCode(DETRACTION))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    expect(await failure(analyst.deactivateTaxAffectationType({ countryCode: 'PE', code: 'PE-10' }, 1))).toMatchObject({ status: 403 });
    await expect(analyst.getTaxAffectationType({ countryCode: 'PE', code: 'PE-10' })).resolves.toMatchObject({ code: 'PE-10' });
    await expect(gateway({ role: 'RESPONSABLE_MDM' }).createDetractionCode(DETRACTION)).resolves.toMatchObject({ code: 'PE-999' });
  });

  it('SC-26 y SC-27: marcar deja quién y cuándo sin tocar seeded; cambiar el nombre o un tramo quita la marca, el estado no', async () => {
    const api = gateway({ role: 'RESPONSABLE_MDM' });
    const pe037 = { countryCode: 'PE', code: 'PE-037' };
    const read = await api.getDetractionCode(pe037);
    expect(read).toMatchObject({ seeded: true, verifiedAt: null, verifiedBy: null });
    expect(await failure(api.verifyDetractionCode(pe037, read.version + 1))).toMatchObject({ status: 412 });
    const { version } = await api.verifyDetractionCode(pe037, read.version);
    const verified = await api.getDetractionCode(pe037);
    expect(verified).toMatchObject({ seeded: true, verifiedBy: 'prueba' });
    expect(verified.verifiedAt).not.toBeNull();
    expect(await failure(api.verifyDetractionCode(pe037, version))).toMatchObject({ status: 409, code: 'detraction_code.already_verified' });

    const off = await api.deactivateDetractionCode(pe037, version);
    const same = await api.changeDetractionCode(pe037, { code: 'PE-037', name: read.name, rates: read.rates }, off.version);
    expect((await api.getDetractionCode(pe037)).verifiedAt).toBe(verified.verifiedAt);
    await api.changeDetractionCode(pe037, { code: 'PE-037', name: read.name, rates: [{ ratePercent: 10, validFrom: '2018-04-01', validTo: null }] }, same.version);
    expect(await api.getDetractionCode(pe037)).toMatchObject({ seeded: true, verifiedAt: null, verifiedBy: null });

    const pe10 = { countryCode: 'PE', code: 'PE-10' };
    const marked = await api.verifyTaxAffectationType(pe10, (await api.getTaxAffectationType(pe10)).version);
    expect(await failure(api.verifyTaxAffectationType(pe10, marked.version))).toMatchObject({ status: 409, code: 'tax_affectation_type.already_verified' });
    await api.changeTaxAffectationType(pe10, { code: 'PE-10', name: 'Otro nombre' }, marked.version);
    expect(await api.getTaxAffectationType(pe10)).toMatchObject({ verifiedAt: null, verifiedBy: null });
    expect(await failure(gateway({ role: 'ANALISTA_DATOS_MAESTROS' }).verifyTaxAffectationType(pe10, 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
  });
});

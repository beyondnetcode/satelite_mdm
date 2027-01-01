import { MdmProblemError, withResponseValidation, type MdmErrorCode, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Lo que mide una unidad que no se convierte. */
const NO_MEASURE = { dimension: null, measurementSystem: null, conversion: null } as const;

/** Mantenimiento de categorías (SC-06 a SC-10) y unidades de medida (SC-11 a SC-15) en el mock; escritura con `service.catalog_admin` (D-996). */

function gateway({ store = new MdmMockStore(), role = null }: { store?: MdmMockStore; role?: MdmRole | null } = {}): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock('2026-11-04'), actor: 'prueba', role }));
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

describe('categorías de servicio (SC-06 a SC-10)', () => {
  it('alta normalizada en Inactive con versión 1: no se ofrece hasta activarla', async () => {
    const api = gateway();
    await expect(api.createServiceCategory({ code: ' precintos y-sellos ', name: ' Precintos ' })).resolves.toEqual({ code: 'PRECINTOS_Y_SELLOS', version: 1 });
    expect(await api.getServiceCategory('PRECINTOS_Y_SELLOS')).toMatchObject({ code: 'PRECINTOS_Y_SELLOS', name: 'Precintos', isActive: false, version: 1 });
    expect((await api.listServiceCategories({ includeInactive: false })).items.some((item) => item.code === 'PRECINTOS_Y_SELLOS')).toBe(false);
    expect((await api.listServiceCategories({ includeInactive: true })).items.some((item) => item.code === 'PRECINTOS_Y_SELLOS')).toBe(true);
  });

  it('rechaza en orden: forma (400), código mal formado (422), repetido aunque esté inactivo (409) y campo no declarado', async () => {
    const api = gateway();
    expect(await failure(api.createServiceCategory({ code: 'NUEVA', name: '  ' }))).toMatchObject({ status: 400, errors: { name: ['validation.name_required'] } });
    expect(await failure(api.createServiceCategory({ code: '1X', name: 'Mal' }))).toMatchObject({ status: 422, code: 'service_category.code_invalid' });
    expect(await failure(api.createServiceCategory({ code: 'insurance', name: 'Seguros otra vez' }))).toMatchObject({ status: 409, code: 'service_category.code_not_unique' });
    const extra = { code: 'NUEVA', name: 'Nueva', description: 'no' } as unknown as Parameters<MdmGateway['createServiceCategory']>[0];
    expect(await failure(api.createServiceCategory(extra))).toMatchObject({ status: 400, errors: { description: ['validation.field_not_allowed'] } });
  });

  it('corrige el nombre con If-Match; el código del PUT es el de la ruta; 404 y 412', async () => {
    const api = gateway();
    await expect(api.changeServiceCategory('CUSTOMS', { code: 'CUSTOMS', name: 'Aduanas y despacho' }, 1)).resolves.toEqual({ version: 2 });
    expect(await api.getServiceCategory('CUSTOMS')).toMatchObject({ name: 'Aduanas y despacho', version: 2 });
    expect(await failure(api.changeServiceCategory('CUSTOMS', { code: 'OTHER', name: 'X' }, 2))).toMatchObject({ status: 422, code: 'service_category.code_immutable' });
    expect(await failure(api.changeServiceCategory('CUSTOMS', { code: 'CUSTOMS', name: 'X' }, 1))).toMatchObject({ status: 412 });
    expect(await failure(api.getServiceCategory('NOPE'))).toMatchObject({ status: 404 });
  });

  it('activar y desactivar: 409 si ya lo estaba; desactivada deja de elegirse en un servicio', async () => {
    const api = gateway();
    const deactivated = await api.deactivateServiceCategory('WAREHOUSING', 1);
    expect(await failure(api.deactivateServiceCategory('WAREHOUSING', deactivated.version))).toMatchObject({ status: 409, code: 'service_category.already_inactive' });
    expect((await api.listServiceCategories({ includeInactive: false })).items.some((item) => item.code === 'WAREHOUSING')).toBe(false);
    const activated = await api.activateServiceCategory('WAREHOUSING', deactivated.version);
    expect(activated).toEqual({ version: 3 });
    expect(await failure(api.activateServiceCategory('WAREHOUSING', activated.version))).toMatchObject({ status: 409, code: 'service_category.already_active' });
  });

  it('escribir exige service.catalog_admin (D-996): la analista crea, corrige, activa y desactiva; el consultor recibe 403', async () => {
    const store = new MdmMockStore();
    const analyst = gateway({ store, role: 'ANALISTA_DATOS_MAESTROS' });
    await expect(analyst.createServiceCategory({ code: 'NUEVA', name: 'Nueva' })).resolves.toEqual({ code: 'NUEVA', version: 1 });
    await expect(analyst.changeServiceCategory('NUEVA', { code: 'NUEVA', name: 'Nueva corregida' }, 1)).resolves.toEqual({ version: 2 });
    await expect(analyst.activateServiceCategory('NUEVA', 2)).resolves.toEqual({ version: 3 });
    await expect(analyst.deactivateServiceCategory('NUEVA', 3)).resolves.toEqual({ version: 4 });
    await expect(gateway({ store, role: 'RESPONSABLE_MDM' }).activateServiceCategory('NUEVA', 4)).resolves.toEqual({ version: 5 });

    const consultant = gateway({ store, role: 'CONSULTOR' });
    expect(await failure(consultant.createServiceCategory({ code: 'OTRA', name: 'Otra' }))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    expect(await failure(consultant.changeServiceCategory('CUSTOMS', { code: 'CUSTOMS', name: 'X' }, 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    expect(await failure(consultant.activateServiceCategory('WAREHOUSING', 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    expect(await failure(consultant.deactivateServiceCategory('CUSTOMS', 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    await expect(consultant.getServiceCategory('CUSTOMS')).resolves.toMatchObject({ code: 'CUSTOMS' });
  });
});

describe('unidades de medida (SC-11 a SC-15)', () => {
  it('alta con sus código UN/ECE normalizado; vacío es null', async () => {
    const api = gateway();
    await expect(api.createUnitOfMeasure({ ...NO_MEASURE, code: 'kilogram', name: 'Kilogramo', unEce20Code: ' kgm ', taxCodes: [] })).resolves.toEqual({ code: 'KILOGRAM', version: 1 });
    expect(await api.getUnitOfMeasure('KILOGRAM')).toMatchObject({ name: 'Kilogramo', unEce20Code: 'KGM', taxCodes: [], isActive: false });
    await api.createUnitOfMeasure({ ...NO_MEASURE, code: 'BOX', name: 'Caja', unEce20Code: '', taxCodes: [] });
    expect(await api.getUnitOfMeasure('BOX')).toMatchObject({ unEce20Code: null, taxCodes: [] });
  });

  it('lleva un código tributario por país, normalizado y ordenado; repetir el país o escribirlo mal es 400 (G-730)', async () => {
    const api = gateway();
    const box = { ...NO_MEASURE, code: 'BOX', name: 'Caja', unEce20Code: null };
    await api.createUnitOfMeasure({ ...box, taxCodes: [{ countryCode: 'PE', code: ' bx ' }, { countryCode: 'CL', code: '10' }] });
    expect(await api.getUnitOfMeasure('BOX')).toMatchObject({ taxCodes: [{ countryCode: 'CL', code: '10' }, { countryCode: 'PE', code: 'BX' }] });
    const twice = [{ countryCode: 'PE', code: 'BX' }, { countryCode: 'PE', code: 'XX' }];
    expect(await failure(api.changeUnitOfMeasure('BOX', { ...box, taxCodes: twice }, 1))).toMatchObject({ status: 400, errors: { taxCodes: ['validation.tax_codes_duplicate'] } });
    const wrongCountry = [{ countryCode: 'PER', code: 'BX' }];
    expect(await failure(api.changeUnitOfMeasure('BOX', { ...box, taxCodes: wrongCountry }, 1))).toMatchObject({ status: 400, errors: { 'taxCodes[0].countryCode': ['validation.country_code_invalid'] } });
  });

  it('rechaza un código UN/ECE o tributario mal formado (400 en su campo) y un código repetido (409)', async () => {
    const api = gateway();
    expect(await failure(api.createUnitOfMeasure({ ...NO_MEASURE, code: 'BOX', name: 'Caja', unEce20Code: 'K-G', taxCodes: [] }))).toMatchObject({ status: 400, errors: { unEce20Code: ['validation.pattern_mismatch'] } });
    expect(await failure(api.createUnitOfMeasure({ ...NO_MEASURE, code: 'BOX', name: 'Caja', unEce20Code: null, taxCodes: [{ countryCode: 'PE', code: 'A-B' }] }))).toMatchObject({ status: 400, errors: { 'taxCodes[0].code': ['validation.pattern_mismatch'] } });
    expect(await failure(api.createUnitOfMeasure({ ...NO_MEASURE, code: 'pallet', name: 'Paleta', unEce20Code: null, taxCodes: [] }))).toMatchObject({ status: 409, code: 'unit_of_measure.code_not_unique' });
  });

  it('corrige nombre y códigos (quitar uno es no enviarlo) y activa o desactiva con su versión', async () => {
    const api = gateway();
    await expect(api.changeUnitOfMeasure('DAY', { ...NO_MEASURE, code: 'DAY', name: 'Día calendario', unEce20Code: 'DAY', taxCodes: [] }, 1)).resolves.toEqual({ version: 2 });
    expect(await api.getUnitOfMeasure('DAY')).toMatchObject({ name: 'Día calendario', unEce20Code: 'DAY', taxCodes: [], version: 2 });
    expect(await failure(api.changeUnitOfMeasure('DAY', { ...NO_MEASURE, code: 'HOUR', name: 'X', unEce20Code: null, taxCodes: [] }, 2))).toMatchObject({ status: 422, code: 'unit_of_measure.code_immutable' });
    expect(await failure(api.activateUnitOfMeasure('DAY', 2))).toMatchObject({ status: 409, code: 'unit_of_measure.already_active' });
    await expect(api.activateUnitOfMeasure('PALLET', 1)).resolves.toEqual({ version: 2 });
    await expect(api.deactivateUnitOfMeasure('PALLET', 2)).resolves.toEqual({ version: 3 });
    expect(await failure(api.deactivateUnitOfMeasure('PALLET', 2))).toMatchObject({ status: 412 });
  });

  it('guarda lo que mide y su equivalencia en la unidad de su magnitud, y el PUT la quita si no viaja (D-109)', async () => {
    const api = gateway();
    const ounce = { code: 'OUNCE', name: 'Onza', unEce20Code: 'ONZ', taxCodes: [], dimension: 'mass', measurementSystem: 'imperial', conversion: { referenceUnEce20Code: 'KGM', factor: '0.028349523125' } } as const;
    expect(await failure(api.createUnitOfMeasure({ ...ounce, conversion: { ...ounce.conversion, factor: '0' } }))).toMatchObject({ status: 400, errors: { 'conversion.factor': ['validation.unit_factor_invalid'] } });
    expect(await failure(api.createUnitOfMeasure({ ...ounce, dimension: 'count' }))).toMatchObject({ status: 422, code: 'unit_of_measure.not_convertible' });
    expect(await failure(api.createUnitOfMeasure({ ...ounce, dimension: 'length' }))).toMatchObject({ status: 422, code: 'unit_of_measure.reference_mismatch' });
    await api.createUnitOfMeasure(ounce);
    expect(await api.getUnitOfMeasure('OUNCE')).toMatchObject({ dimension: 'mass', measurementSystem: 'imperial', conversion: ounce.conversion });
    await api.changeUnitOfMeasure('OUNCE', { ...ounce, conversion: null }, 1);
    expect(await api.getUnitOfMeasure('OUNCE')).toMatchObject({ dimension: 'mass', conversion: null });
  });

  it('escribir exige service.catalog_admin (D-996): la analista mantiene las unidades; el consultor recibe 403', async () => {
    const store = new MdmMockStore();
    const analyst = gateway({ store, role: 'ANALISTA_DATOS_MAESTROS' });
    await expect(analyst.createUnitOfMeasure({ ...NO_MEASURE, code: 'BOX', name: 'Caja', unEce20Code: null, taxCodes: [] })).resolves.toEqual({ code: 'BOX', version: 1 });
    await expect(analyst.changeUnitOfMeasure('BOX', { ...NO_MEASURE, code: 'BOX', name: 'Caja de cartón', unEce20Code: 'BX', taxCodes: [{ countryCode: 'PE', code: 'BX' }] }, 1)).resolves.toEqual({ version: 2 });
    await expect(analyst.activateUnitOfMeasure('BOX', 2)).resolves.toEqual({ version: 3 });
    await expect(analyst.deactivateUnitOfMeasure('BOX', 3)).resolves.toEqual({ version: 4 });

    const consultant = gateway({ store, role: 'CONSULTOR' });
    expect(await failure(consultant.createUnitOfMeasure({ ...NO_MEASURE, code: 'BAG', name: 'Saco', unEce20Code: null, taxCodes: [] }))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    expect(await failure(consultant.changeUnitOfMeasure('DAY', { ...NO_MEASURE, code: 'DAY', name: 'X', unEce20Code: null, taxCodes: [] }, 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    expect(await failure(consultant.activateUnitOfMeasure('PALLET', 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    expect(await failure(consultant.deactivateUnitOfMeasure('DAY', 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    await expect(consultant.getUnitOfMeasure('DAY')).resolves.toMatchObject({ code: 'DAY' });
  });
});

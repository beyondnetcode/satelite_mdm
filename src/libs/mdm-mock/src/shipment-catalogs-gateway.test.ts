import { MdmProblemError, withResponseValidation, type MdmErrorCode, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Tipo de producto y tipo de embarque en el mock (API-MDM-005 0.7.0 §3.10, §3.11, §5 y §6; propuesta). */

const TODAY = '2026-11-18';

function gateway({ role = null }: { role?: MdmRole | null } = {}): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock(TODAY), actor: 'prueba', role }));
}

async function failure(promise: Promise<unknown>): Promise<{ readonly status: number; readonly code: MdmErrorCode }> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof MdmProblemError) return { status: error.problem.status, code: error.problem.code };
    throw error;
  }
  throw new Error('Se esperaba un error del contrato');
}

describe('carga inicial (los códigos que sembraba SIL, sin activar y pendientes de validar)', () => {
  it('tres tipos de producto y siete tipos de embarque con su modalidad', async () => {
    const api = gateway();
    const products = await api.listProductTypes({ includeInactive: true });
    const shipments = await api.listShipmentTypes({ includeInactive: true });
    expect(products.items.map((item) => item.code)).toEqual(['CONGELADO', 'REFRIGERADO', 'SECO']);
    expect(shipments.items.map((item) => [item.code, item.modality])).toEqual([
      ['BREAKBULK', 'BREAKBULK'],
      ['CONS-AEREO', 'AIR_CONSOLIDATED'],
      ['CONS-TERRESTRE', 'LAND_CONSOLIDATED'],
      ['FCL-FCL', 'FCL_FCL'],
      ['FCL-LCL', 'FCL_LCL'],
      ['LCL-LCL', 'LCL_LCL'],
      ['RORO', 'RORO'],
    ]);
    expect([...products.items, ...shipments.items].every((item) => item.seeded)).toBe(true);
    // PROP-MDM-009 §10: la demostración valida (primera activación) CONGELADO, REFRIGERADO, SECO, FCL-FCL, LCL-LCL, FCL-LCL y BREAKBULK;
    // RORO, CONS-AEREO y CONS-TERRESTRE siguen sin activar, pendientes de validar.
    expect(products.items.every((item) => item.status === 'Active' && item.firstActivatedBy !== null)).toBe(true);
    expect((await api.listShipmentTypes({ includeInactive: false })).items.map((item) => item.code)).toEqual(['BREAKBULK', 'FCL-FCL', 'FCL-LCL', 'LCL-LCL']);
  });
});

describe('tipo de producto (PT-01 a PT-06)', () => {
  it('alta en Inactive, código único aunque esté inactivo, edición y activación con su versión', async () => {
    const api = gateway();
    await expect(api.createProductType({ code: ' granel ', name: 'Granel', validFrom: null, validTo: null })).resolves.toEqual({ code: 'GRANEL', version: 1 });
    expect(await failure(api.createProductType({ code: 'SECO', name: 'Otro', validFrom: null, validTo: null }))).toMatchObject({ status: 409, code: 'logistics.code_not_unique' });
    await expect(api.changeProductType('GRANEL', { code: 'GRANEL', name: 'Carga a granel', validFrom: TODAY, validTo: null }, 1)).resolves.toEqual({ version: 2 });
    expect(await failure(api.changeProductType('GRANEL', { code: 'OTRO', name: 'X', validFrom: TODAY, validTo: null }, 2))).toMatchObject({ status: 422, code: 'logistics.code_immutable' });
    await expect(api.activateProductType('GRANEL', 2)).resolves.toEqual({ version: 3 });
    expect(await api.getProductType('GRANEL')).toMatchObject({ name: 'Carga a granel', status: 'Active', firstActivatedBy: 'prueba' });
    await expect(api.deactivateProductType('GRANEL', 3)).resolves.toEqual({ version: 4 });
  });

  it('un campo que no declara el contrato es 400 (las marcas de la carga no viajan)', async () => {
    const api = gateway();
    const body = { code: 'X', name: 'X', validFrom: null, validTo: null, isDangerous: true } as unknown as Parameters<MdmGateway['createProductType']>[0];
    expect(await failure(api.createProductType(body))).toMatchObject({ status: 400 });
  });
});

describe('tipo de embarque (ST-01 a ST-06)', () => {
  it('la modalidad es una de las ocho (422) y se puede cambiar tras activarse', async () => {
    const api = gateway();
    const bad = { code: 'MAR', name: 'Marítimo', modality: 'SEA', validFrom: null, validTo: null } as unknown as Parameters<MdmGateway['createShipmentType']>[0];
    expect(await failure(api.createShipmentType(bad))).toMatchObject({ status: 422, code: 'logistics.shipment_type.modality_invalid' });
    await expect(api.createShipmentType({ code: 'lcl-fcl', name: 'LCL/FCL', modality: 'LCL_FCL', validFrom: null, validTo: null })).resolves.toEqual({ code: 'LCL-FCL', version: 1 });
    await api.activateShipmentType('LCL-FCL', 1);
    await expect(api.changeShipmentType('LCL-FCL', { code: 'LCL-FCL', name: 'LCL/FCL', modality: 'FCL_FCL', validFrom: TODAY, validTo: null }, 2)).resolves.toEqual({ version: 3 });
    expect(await api.getShipmentType('LCL-FCL')).toMatchObject({ modality: 'FCL_FCL', status: 'Active' });
  });

  it('sin logistics.maintain las escrituras son 403', async () => {
    const api = gateway({ role: 'CONSULTOR' });
    expect(await failure(api.createShipmentType({ code: 'X', name: 'X', modality: 'RORO', validFrom: null, validTo: null }))).toMatchObject({ status: 403 });
  });
});

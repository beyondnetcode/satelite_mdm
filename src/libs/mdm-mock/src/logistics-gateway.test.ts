import { MdmProblemError, withResponseValidation, type MdmErrorCode, type MdmGateway, type MdmRole, type OperationTypeInput } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Catálogos de operación logística en el mock (API-MDM-005 0.2.0 §3.1, §3.2, §5 y §6). */

const TODAY = '2026-11-03';

function gateway({ store = new MdmMockStore(), actor = 'prueba', role = null }: { store?: MdmMockStore; actor?: string; role?: MdmRole | null } = {}): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(TODAY), actor, role }));
}

async function failure(promise: Promise<unknown>): Promise<{ readonly status: number; readonly code: MdmErrorCode; readonly errors: Readonly<Record<string, readonly string[]>>; readonly activeTypes?: readonly string[] }> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof MdmProblemError) return { status: error.problem.status, code: error.problem.code, errors: error.problem.errors, ...(error.problem.activeTypes === undefined ? {} : { activeTypes: error.problem.activeTypes }) };
    throw error;
  }
  throw new Error('Se esperaba un error del contrato');
}

const NEW_TYPE: OperationTypeInput = { code: ' expo-frio ', name: 'Exportación refrigerada', regimeCode: 'EXPORT', customsCode: null, validFrom: null, validTo: null };

async function activateRegime(api: MdmGateway, code: string): Promise<void> {
  const regime = await api.getOperationRegime(code);
  await api.activateOperationRegime(code, regime.version);
}

describe('carga inicial (decisión del propietario del 2026-11-03)', () => {
  it('ocho tipos y cinco regímenes del Perú, todos sin activar y pendientes de validar', async () => {
    const api = gateway();
    const types = await api.listOperationTypes({ includeInactive: true, asOf: null });
    expect(types.items.map((item) => item.code)).toEqual(['BL-DIRECTO', 'CABOTAJE', 'DISTRIBUCION', 'EXPO', 'IMPO', 'TRANSBORDO', 'TRANSITO', 'TRANSPORTE']);
    expect(types.items.every((item) => item.status === 'Inactive' && item.seeded && item.firstActivatedAt === null)).toBe(true);
    expect(types.items.filter((item) => item.regimeCode === null).map((item) => item.code)).toEqual(['DISTRIBUCION', 'TRANSPORTE']);
    const regimes = await api.listOperationRegimes({ includeInactive: true, countryCode: 'PE' });
    expect(regimes.items.map((item) => [item.code, item.axis])).toEqual([
      ['CABOTAGE', 'COMMERCIAL'],
      ['CUSTOMS-TRANSIT', 'CUSTOMS'],
      ['EXPORT', 'CUSTOMS'],
      ['IMPORT', 'CUSTOMS'],
      ['TRANSSHIPMENT', 'CUSTOMS'],
    ]);
    expect((await api.listOperationTypes({ includeInactive: false, asOf: null })).items).toEqual([]);
    expect((await api.listOperationRegimes({ includeInactive: true, countryCode: 'CL' })).items).toEqual([]);
  });

  it('validar es la primera activación: queda con quién y cuándo, y deja de estar pendiente', async () => {
    const api = gateway({ actor: 'carmen.rios' });
    await activateRegime(api, 'EXPORT');
    const expo = await api.getOperationType('EXPO');
    await expect(api.activateOperationType('EXPO', expo.version)).resolves.toEqual({ version: 2 });
    const validated = await api.getOperationType('EXPO');
    expect(validated).toMatchObject({ status: 'Active', firstActivatedBy: 'carmen.rios' });
    expect(validated.firstActivatedAt?.startsWith(TODAY)).toBe(true);
  });
});

describe('tipo de operación (OT-02 a OT-06)', () => {
  it('activar con el régimen inactivo o por decidir es 409 logistics.regime_inactive', async () => {
    const api = gateway();
    expect(await failure(api.activateOperationType('IMPO', 1))).toMatchObject({ status: 409, code: 'logistics.regime_inactive' });
    expect(await failure(api.activateOperationType('TRANSPORTE', 1))).toMatchObject({ status: 409, code: 'logistics.regime_inactive' });
    expect(await failure(api.activateOperationType('IMPO', 9))).toMatchObject({ status: 412 });
  });

  it('alta: normaliza el código, nace Inactive sin sembrar y admite un régimen inactivo (D-1062), que impide activarlo', async () => {
    const api = gateway();
    expect(await failure(api.createOperationType({ ...NEW_TYPE, regimeCode: 'NOPE' }))).toMatchObject({ status: 422, code: 'logistics.regime_unknown' });
    await expect(api.createOperationType(NEW_TYPE)).resolves.toEqual({ code: 'EXPO-FRIO', version: 1 });
    expect(await api.getOperationType('EXPO-FRIO')).toMatchObject({ status: 'Inactive', seeded: false, regimeCode: 'EXPORT', validFrom: null, customsCode: null });
    expect(await failure(api.activateOperationType('EXPO-FRIO', 1))).toMatchObject({ status: 409, code: 'logistics.regime_inactive' });
  });

  it('periodo opcional (D-1062): el PUT con validFrom nulo lo deja «vigente desde siempre», como mdm-api', async () => {
    const api = gateway();
    const expo = await api.getOperationType('EXPO');
    expect(expo.validFrom).not.toBeNull();
    await api.changeOperationType('EXPO', { code: 'EXPO', name: expo.name, regimeCode: 'EXPORT', customsCode: null, validFrom: null, validTo: null }, expo.version);
    expect(await api.getOperationType('EXPO')).toMatchObject({ validFrom: null, validTo: null });
    const regime = await api.getOperationRegime('EXPORT');
    await api.changeOperationRegime('EXPORT', { code: 'EXPORT', name: regime.name, axis: regime.axis, validFrom: null, validTo: null }, regime.version);
    expect(await api.getOperationRegime('EXPORT')).toMatchObject({ validFrom: null });
  });

  it('código: patrón (422), único aunque esté inactivo (409) e inmutable en el PUT (422)', async () => {
    const api = gateway();
    await activateRegime(api, 'EXPORT');
    expect(await failure(api.createOperationType({ ...NEW_TYPE, code: 'expo frio' }))).toMatchObject({ status: 422, code: 'logistics.code_invalid' });
    expect(await failure(api.createOperationType({ ...NEW_TYPE, code: 'expo' }))).toMatchObject({ status: 409, code: 'logistics.code_not_unique' });
    expect(await failure(api.changeOperationType('EXPO', { ...NEW_TYPE, code: 'EXPO2' }, 1))).toMatchObject({ status: 422, code: 'logistics.code_immutable' });
  });

  it('cuerpo estricto, vigencia ordenada y forma (400)', async () => {
    const api = gateway();
    const extra = { ...NEW_TYPE, isReefer: true } as OperationTypeInput;
    expect(await failure(api.createOperationType(extra))).toMatchObject({ status: 400, errors: { isReefer: ['validation.field_not_allowed'] } });
    expect(await failure(api.createOperationType({ ...NEW_TYPE, validFrom: '2026-12-01', validTo: '2026-11-01' }))).toMatchObject({ status: 400, code: 'validation.valid_to_before_valid_from' });
    expect(await failure(api.createOperationType({ ...NEW_TYPE, name: '  ' }))).toMatchObject({ status: 400, errors: { name: ['validation.name_required'] } });
  });

  it('a un tipo inactivo se le asigna un régimen inactivo; a uno activo, cambiarlo a otro inactivo es 409', async () => {
    const api = gateway();
    const input: OperationTypeInput = { code: 'IMPO', name: 'Importación definitiva', regimeCode: 'IMPORT', customsCode: '10', validFrom: '2026-11-01', validTo: null };
    await expect(api.changeOperationType('IMPO', input, 1)).resolves.toEqual({ version: 2 });
    expect(await api.getOperationType('IMPO')).toMatchObject({ name: 'Importación definitiva', customsCode: '10', seeded: true, firstActivatedAt: null });
    await expect(api.changeOperationType('IMPO', { ...input, regimeCode: 'EXPORT' }, 2)).resolves.toEqual({ version: 3 });
    await activateRegime(api, 'EXPORT');
    await api.activateOperationType('IMPO', 3);
    expect(await failure(api.changeOperationType('IMPO', { ...input, regimeCode: 'IMPORT' }, 4))).toMatchObject({ status: 409, code: 'logistics.regime_inactive' });
  });

  it('desactivar con motivo opcional; lo ya inactivo es 409 logistics.already_inactive', async () => {
    const api = gateway();
    await activateRegime(api, 'EXPORT');
    await api.activateOperationType('EXPO', 1);
    await expect(api.deactivateOperationType('EXPO', { reason: null }, 2)).resolves.toEqual({ version: 3 });
    expect(await failure(api.deactivateOperationType('EXPO', { reason: null }, 3))).toMatchObject({ status: 409, code: 'logistics.already_inactive' });
    await expect(api.activateOperationType('EXPO', 3)).resolves.toEqual({ version: 4 });
    expect(await failure(api.activateOperationType('EXPO', 4))).toMatchObject({ status: 409, code: 'logistics.already_active' });
  });
});

describe('régimen (RG-02 a RG-06)', () => {
  it('alta con país de Geografía; un país desconocido es 422 logistics.country_unknown', async () => {
    const api = gateway();
    await expect(api.createOperationRegime({ code: 'cl-import', name: 'Importación', countryCode: 'CL', axis: 'CUSTOMS', validFrom: null, validTo: null })).resolves.toEqual({ code: 'CL-IMPORT', version: 1 });
    expect(await failure(api.createOperationRegime({ code: 'XX-1', name: 'X', countryCode: 'XX', axis: 'CUSTOMS', validFrom: null, validTo: null }))).toMatchObject({ status: 422, code: 'logistics.country_unknown' });
    expect(await failure(api.createOperationRegime({ code: 'import', name: 'X', countryCode: 'PE', axis: 'CUSTOMS', validFrom: null, validTo: null }))).toMatchObject({ status: 409, code: 'logistics.code_not_unique' });
  });

  it('el PUT cambia nombre, eje y vigencia; el país no viaja (400)', async () => {
    const api = gateway();
    await expect(api.changeOperationRegime('CABOTAGE', { code: 'CABOTAGE', name: 'Cabotaje nacional', axis: 'COMMERCIAL', validFrom: '2026-11-01', validTo: null }, 1)).resolves.toEqual({ version: 2 });
    const withCountry = { code: 'CABOTAGE', name: 'X', axis: 'COMMERCIAL', validFrom: null, validTo: null, countryCode: 'PE' };
    expect(await failure(api.changeOperationRegime('CABOTAGE', withCountry, 2))).toMatchObject({ status: 400, errors: { countryCode: ['validation.field_not_allowed'] } });
  });

  it('desactivar un régimen que usan tipos activos es 409 logistics.regime_has_active_types con su lista (D-1062)', async () => {
    const api = gateway();
    await activateRegime(api, 'IMPORT');
    await api.activateOperationType('IMPO', 1);
    expect(await failure(api.deactivateOperationRegime('IMPORT', 2))).toMatchObject({ status: 409, code: 'logistics.regime_has_active_types', activeTypes: ['IMPO'] });
    await api.deactivateOperationType('IMPO', { reason: null }, 2);
    await expect(api.deactivateOperationRegime('IMPORT', 2)).resolves.toEqual({ version: 3 });
  });
});

describe('permisos (§6, supuesto G-1019)', () => {
  it('escriben el analista y el responsable; la consulta recibe 403', async () => {
    expect(await failure(gateway({ role: 'CONSULTOR' }).activateOperationRegime('EXPORT', 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    // D-1062: activar un sembrado pendiente es validarlo, del responsable (`logistics.approve`).
    expect(await failure(gateway({ role: 'ANALISTA_DATOS_MAESTROS' }).activateOperationRegime('EXPORT', 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    await expect(gateway({ role: 'RESPONSABLE_MDM' }).activateOperationRegime('EXPORT', 1)).resolves.toEqual({ version: 2 });
    await expect(gateway({ role: 'RESPONSABLE_MDM' }).listOperationTypes({ includeInactive: true, asOf: null })).resolves.toBeDefined();
  });
});

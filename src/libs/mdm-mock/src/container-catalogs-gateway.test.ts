import { MdmProblemError, withResponseValidation, type MdmErrorCode, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Catálogos de contenedor en el mock (API-MDM-005 0.3.0 §3.3 a §3.5, §5 y §6). */

const TODAY = '2026-11-03';

function gateway({ role = null }: { role?: MdmRole | null } = {}): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock(TODAY), actor: 'prueba', role }));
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

describe('carga inicial (todo sin activar y pendiente de validar)', () => {
  it('tipos DV, HC, RF y RH (RF y RH refrigerados), tamaños 20 y 40 con su TEU y tecnologías CONV, CA y MA', async () => {
    const api = gateway();
    const types = await api.listContainerTypes({ includeInactive: true });
    expect(types.items.map((item) => [item.code, item.isReefer])).toEqual([
      ['DV', false],
      ['HC', false],
      ['RF', true],
      ['RH', true],
    ]);
    const sizes = await api.listContainerSizes({ includeInactive: true });
    expect(sizes.items.map((item) => [item.code, item.feet, item.teu])).toEqual([
      ['20', 20, 1],
      ['40', 40, 2],
    ]);
    const technologies = await api.listContainerTechnologies({ includeInactive: true });
    expect(technologies.items.map((item) => item.code)).toEqual(['CA', 'CONV', 'MA']);
    const all = [...types.items, ...sizes.items, ...technologies.items];
    expect(all.every((item) => item.status === 'Inactive' && item.seeded && item.firstActivatedAt === null)).toBe(true);
    expect((await api.listContainerTypes({ includeInactive: false })).items).toEqual([]);
  });
});

describe('tipo de contenedor (CT-01 a CT-06)', () => {
  it('alta en Inactive con el código normalizado; el código no se reutiliza aunque esté inactivo', async () => {
    const api = gateway();
    await expect(api.createContainerType({ code: ' ot ', name: 'Techo abierto', isReefer: false, validFrom: null, validTo: null })).resolves.toEqual({ code: 'OT', version: 1 });
    expect(await api.getContainerType('OT')).toMatchObject({ status: 'Inactive', seeded: false, validFrom: null, isReefer: false });
    expect(await failure(api.createContainerType({ code: 'RF', name: 'Otro', isReefer: true, validFrom: null, validTo: null }))).toMatchObject({ status: 409, code: 'logistics.code_not_unique' });
    expect(await failure(api.createContainerType({ code: 'R F', name: 'Otro', isReefer: true, validFrom: null, validTo: null }))).toMatchObject({ status: 422, code: 'logistics.code_invalid' });
  });

  it('«Refrigerado» se cambia mientras no se activó nunca; después, 409 reefer_locked (también reactivado)', async () => {
    const api = gateway();
    await expect(api.changeContainerType('DV', { code: 'DV', name: 'Seco estándar', isReefer: true, validFrom: '2026-11-01', validTo: null }, 1)).resolves.toEqual({ version: 2 });
    await api.changeContainerType('DV', { code: 'DV', name: 'Seco estándar', isReefer: false, validFrom: '2026-11-01', validTo: null }, 2);
    await api.activateContainerType('DV', 3);
    await api.deactivateContainerType('DV', 4);
    expect(await failure(api.changeContainerType('DV', { code: 'DV', name: 'Seco', isReefer: true, validFrom: '2026-11-01', validTo: null }, 5))).toMatchObject({ status: 409, code: 'logistics.container_type.reefer_locked' });
    await expect(api.changeContainerType('DV', { code: 'DV', name: 'Seco', isReefer: false, validFrom: '2026-11-01', validTo: null }, 5)).resolves.toEqual({ version: 6 });
    expect(await failure(api.changeContainerType('DV', { code: 'HC', name: 'Seco', isReefer: false, validFrom: null, validTo: null }, 6))).toMatchObject({ status: 422, code: 'logistics.code_immutable' });
  });

  it('activar dos veces es 409 already_active; sin If-Match vigente, 412', async () => {
    const api = gateway();
    await api.activateContainerType('RF', 1);
    expect(await failure(api.activateContainerType('RF', 2))).toMatchObject({ status: 409, code: 'logistics.already_active' });
    expect(await failure(api.deactivateContainerType('RF', 1))).toMatchObject({ status: 412, code: 'precondition.failed' });
  });
});

describe('tamaño de contenedor (CZ-01 a CZ-06)', () => {
  it('el TEU lo calcula el servidor: 1 hasta 20 pies y 2 por encima; enviarlo es 400 field_not_allowed', async () => {
    const api = gateway();
    await api.createContainerSize({ code: '45', name: '45 pies', feet: 45, validFrom: null, validTo: null });
    await api.createContainerSize({ code: '10', name: '10 pies', feet: 10, validFrom: null, validTo: null });
    expect(await api.getContainerSize('45')).toMatchObject({ feet: 45, teu: 2 });
    expect(await api.getContainerSize('10')).toMatchObject({ feet: 10, teu: 1 });
    const withTeu = { code: '53', name: '53 pies', feet: 53, teu: 2, validFrom: null, validTo: null };
    expect(await failure(api.createContainerSize(withTeu))).toMatchObject({ status: 400, errors: { teu: ['validation.field_not_allowed'] } });
  });

  it('pies fuera de 10 a 60 es 422 out_of_range; no enteros, 400', async () => {
    const api = gateway();
    expect(await failure(api.createContainerSize({ code: '70', name: '70 pies', feet: 70, validFrom: null, validTo: null }))).toMatchObject({ status: 422, code: 'validation.out_of_range', errors: { feet: ['validation.out_of_range'] } });
    expect(await failure(api.createContainerSize({ code: '8', name: '8 pies', feet: 8, validFrom: null, validTo: null }))).toMatchObject({ status: 422, code: 'validation.out_of_range' });
    expect(await failure(api.createContainerSize({ code: '40X', name: 'X', feet: 40.5, validFrom: null, validTo: null }))).toMatchObject({ status: 400, code: 'validation.failed', errors: { feet: ['validation.feet_invalid'] } });
  });

  it('los pies se cambian mientras no se activó nunca; después, 409 feet_locked', async () => {
    const api = gateway();
    await expect(api.changeContainerSize('40', { code: '40', name: '40 pies', feet: 45, validFrom: '2026-11-01', validTo: null }, 1)).resolves.toEqual({ version: 2 });
    expect(await api.getContainerSize('40')).toMatchObject({ feet: 45, teu: 2 });
    await api.activateContainerSize('20', 1);
    expect(await failure(api.changeContainerSize('20', { code: '20', name: '20 pies', feet: 24, validFrom: '2026-11-01', validTo: null }, 2))).toMatchObject({ status: 409, code: 'logistics.container_size.feet_locked' });
    await expect(api.changeContainerSize('20', { code: '20', name: 'Veinte pies', feet: 20, validFrom: '2026-11-01', validTo: null }, 2)).resolves.toEqual({ version: 3 });
  });
});

describe('tecnología de contenedor (CX-01 a CX-06)', () => {
  it('alta, corrección del nombre, activación y desactivación', async () => {
    const api = gateway();
    await expect(api.createContainerTechnology({ code: 'ca-plus', name: 'Atmósfera controlada plus', validFrom: null, validTo: null })).resolves.toEqual({ code: 'CA-PLUS', version: 1 });
    await expect(api.changeContainerTechnology('CA', { code: 'CA', name: 'Atmósfera controlada (CA)', validFrom: '2026-11-01', validTo: null }, 1)).resolves.toEqual({ version: 2 });
    await api.activateContainerTechnology('CA', 2);
    await expect(api.deactivateContainerTechnology('CA', 3)).resolves.toEqual({ version: 4 });
    expect(await api.getContainerTechnology('CA')).toMatchObject({ name: 'Atmósfera controlada (CA)', status: 'Inactive', firstActivatedBy: 'prueba' });
    const withType = { code: 'MA', name: 'X', validFrom: null, validTo: null, isReefer: true };
    expect(await failure(api.changeContainerTechnology('MA', withType, 1))).toMatchObject({ status: 400, errors: { isReefer: ['validation.field_not_allowed'] } });
  });
});

describe('permisos (§6, supuesto G-1019)', () => {
  it('escriben el analista y el responsable; la consulta lee y recibe 403 al escribir', async () => {
    const consult = gateway({ role: 'CONSULTOR' });
    await expect(consult.listContainerSizes({ includeInactive: true })).resolves.toBeDefined();
    expect(await failure(consult.activateContainerTechnology('CONV', 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    // D-1062: activar un sembrado pendiente es validarlo: del responsable (`logistics.approve`), no del analista.
    expect(await failure(gateway({ role: 'ANALISTA_DATOS_MAESTROS' }).activateContainerSize('20', 1))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    await expect(gateway({ role: 'RESPONSABLE_MDM' }).activateContainerSize('20', 1)).resolves.toEqual({ version: 2 });
  });

  it('D-1062: alta y edición con active aplican el estado en la misma escritura o nada (regla propia)', async () => {
    const api = gateway();
    await expect(api.createContainerType({ code: 'RA', name: 'Refrigerado activo', isReefer: true, validFrom: null, validTo: null, active: true })).resolves.toEqual({ code: 'RA', version: 1 });
    expect(await api.getContainerType('RA')).toMatchObject({ status: 'Active', version: 1 });
    expect(await failure(api.changeContainerType('RA', { code: 'RA', name: 'Otro', isReefer: false, validFrom: null, validTo: null, active: false }, 1))).toMatchObject({ status: 409, code: 'logistics.container_type.reefer_locked' });
    expect(await api.getContainerType('RA')).toMatchObject({ name: 'Refrigerado activo', status: 'Active', version: 1 });
    await expect(api.changeContainerType('RA', { code: 'RA', name: 'Otro', isReefer: true, validFrom: null, validTo: null, active: false }, 1)).resolves.toEqual({ version: 2 });
    expect(await api.getContainerType('RA')).toMatchObject({ name: 'Otro', status: 'Inactive' });
  });
});

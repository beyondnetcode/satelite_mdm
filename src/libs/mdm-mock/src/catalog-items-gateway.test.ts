import { MdmProblemError, withResponseValidation, type MdmGateway } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/*
 * Fichas C-32 a C-36 (API-MDM-002 0.28.0): un elemento por su código exacto, activo o no, con la forma de su fila del listado; `404`
 * `common.not_found` si no existe. Mismas respuestas que `mdm-api` a las mismas llamadas.
 */

function api(): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-28'), actor: 'prueba', role: null }));
}

async function statusOf(promise: Promise<unknown>): Promise<{ status: number; code: string } | null> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  return error instanceof MdmProblemError ? { status: error.problem.status, code: error.problem.code } : null;
}

describe('fichas de catálogo (C-32 a C-36)', () => {
  it('cada ficha es la misma fila que devuelve su listado', async () => {
    const gateway = api();
    const roleTypes = (await gateway.listRoleTypes({ partyType: null, includeInactive: true })).items;
    const schemes = (await gateway.listIdentifierSchemes({ countryCode: null, partyType: null, includeInactive: true })).items;
    const contactTypes = (await gateway.listContactTypes({ includeInactive: true })).items;
    const systems = (await gateway.listExternalSystems({ includeInactive: true })).items;
    const units = (await gateway.listBusinessUnits({ includeInactive: true })).items;

    expect(await gateway.getRoleType(roleTypes[0]!.code)).toEqual(roleTypes[0]);
    expect(await gateway.getIdentifierScheme(schemes[0]!.code)).toEqual(schemes[0]);
    expect(await gateway.getContactType(contactTypes[0]!.code)).toEqual(contactTypes[0]);
    expect(await gateway.getExternalSystem(systems[0]!.code)).toEqual(systems[0]);
    expect(await gateway.getBusinessUnit(units[0]!.code)).toEqual(units[0]);
  });

  it('devuelve también los desactivados, con su versión nueva', async () => {
    const gateway = api();
    const type = (await gateway.listContactTypes({ includeInactive: true })).items[0]!;
    const unit = (await gateway.listBusinessUnits({ includeInactive: true })).items[0]!;
    await gateway.deactivateContactType(type.code, type.version);
    await gateway.deactivateBusinessUnit(unit.code, unit.version);

    expect(await gateway.getContactType(type.code)).toMatchObject({ isActive: false, version: type.version + 1 });
    expect(await gateway.getBusinessUnit(unit.code)).toMatchObject({ isActive: false, version: unit.version + 1 });
  });

  it('un código que no existe, o con otras mayúsculas, es 404 common.not_found', async () => {
    const gateway = api();
    const system = (await gateway.listExternalSystems({ includeInactive: true })).items[0]!;
    const notFound = { status: 404, code: 'common.not_found' };

    expect(await statusOf(gateway.getRoleType('NO_EXISTE'))).toEqual(notFound);
    expect(await statusOf(gateway.getIdentifierScheme('PE-NO_EXISTE'))).toEqual(notFound);
    expect(await statusOf(gateway.getContactType('NO_EXISTE'))).toEqual(notFound);
    expect(await statusOf(gateway.getExternalSystem(system.code.toLowerCase()))).toEqual(notFound);
    expect(await statusOf(gateway.getBusinessUnit('NO_EXISTE'))).toEqual(notFound);
  });
});

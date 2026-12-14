import { MdmProblemError, type RegisterPartyRequest } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';
import { CREATE_ROLE_TYPE, OPEN_ESTABLISHMENT, REGISTER_PARTY, firstUndeclared } from './strict-body.ts';

/** Cuerpos estrictos (D-053, G-666): el mock responde lo mismo que `mdm-api` ante un campo no declarado. */

function gateway() {
  return new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-24'), actor: 'prueba' });
}

const REGISTRATION: RegisterPartyRequest = {
  type: 'ORGANIZATION',
  code: 'NUEVA',
  legalName: 'NUEVA S.A.C.',
  tradeName: null,
  primaryIdentifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20101010105', validFrom: null },
  roles: [],
};

async function fieldOf(promise: Promise<unknown>): Promise<string | undefined> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(MdmProblemError);
  const problem = (error as MdmProblemError).problem;
  expect(problem.status).toBe(400);
  expect(problem.code).toBe('validation.failed');
  const [field, codes] = Object.entries(problem.errors)[0] ?? [];
  expect(codes).toEqual(['validation.field_not_allowed']);
  return field;
}

describe('cuerpos estrictos', () => {
  it('encuentra el primer campo no declarado, también anidado', () => {
    expect(firstUndeclared(REGISTRATION, REGISTER_PARTY)).toBeNull();
    expect(firstUndeclared({ ...REGISTRATION, extra: 1 }, REGISTER_PARTY)).toBe('extra');
    expect(firstUndeclared({ ...REGISTRATION, primaryIdentifier: { ...REGISTRATION.primaryIdentifier, x: 1 } }, REGISTER_PARTY)).toBe('primaryIdentifier.x');
    expect(firstUndeclared({ ...REGISTRATION, roles: [{ roleTypeCode: 'CUSTOMER', validFrom: null, validTo: null }, { roleTypeCode: 'X', y: 2 }] }, REGISTER_PARTY)).toBe(
      'roles[1].y',
    );
    expect(firstUndeclared({ code: 'A', address: { line1: 'x', countryCode: 'PE', z: 1 } }, OPEN_ESTABLISHMENT)).toBe('address.z');
    // 0.5.0: `geoPlaceId` es entrada; `geoPlace` (solo lectura) se admite y se ignora, para no romper el reenvío de lo leído.
    expect(firstUndeclared({ code: 'A', address: { line1: 'x', countryCode: 'PE', geoPlaceId: null, geoPlace: null } }, OPEN_ESTABLISHMENT)).toBeNull();
    expect(firstUndeclared({ code: 'X', name: 'X' }, CREATE_ROLE_TYPE)).toBeNull();
  });

  it('el alta con un campo no declarado responde 400 con el campo', async () => {
    const body = { ...REGISTRATION, legalname: 'mal escrito' } as RegisterPartyRequest;

    await expect(fieldOf(gateway().registerParty(body))).resolves.toBe('legalname');
  });

  it('una acción con un campo no declarado en el motivo responde 400', async () => {
    const mock = gateway();
    const party = await mock.getParty(ORG_PARTY_ID);

    await expect(fieldOf(mock.suspendParty(ORG_PARTY_ID, { reason: null, motivo: 'x' } as never, party.version))).resolves.toBe('motivo');
  });

  it('cambiar un tipo de rol no admite el código en el cuerpo', async () => {
    const body = { code: 'CUSTOMER', name: 'Cliente', description: null, unEdifact3035Code: null, allowedPartyTypes: ['ORGANIZATION'], requiresFiscalIdentifier: false };

    await expect(fieldOf(gateway().changeRoleType('CUSTOMER', body as never, 1))).resolves.toBe('code');
  });
});

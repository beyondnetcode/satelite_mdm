import { problemFrom, withResponseValidation, type MdmGateway, type Party, type RegisterPartyRequest } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';

// D-1057: la organización guarda su ubicación propia (país y lugar, sin líneas) y el mock valida como el API.

function setup() {
  const store = new MdmMockStore();
  const mock = new MockMdmGateway({ store, clock: fixedClock('2026-11-26'), actor: 'prueba' });
  // Lo que sale del mock cumple el contrato de lectura (`parseParty`), también `location`.
  const gateway: MdmGateway = withResponseValidation(mock);
  return { store, gateway };
}

/** Lugar del UBIGEO-INEI en el catálogo geográfico del almacén. */
function placeIdOf(store: MdmMockStore, ubigeo: string): string {
  const place = [...store.geoPlaces.values()].find((item) => item.canonicalCode?.schemeCode === 'UBIGEO-INEI' && item.canonicalCode.value === ubigeo);
  if (place === undefined) throw new Error(`No existe el ubigeo ${ubigeo}`);
  return place.id;
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  return problemFrom(error)?.code;
}

async function partyByCode(gateway: MdmGateway, store: MdmMockStore, code: string): Promise<Party> {
  const record = [...store.parties.values()].find((party) => party.code === code);
  if (record === undefined) throw new Error(`No existe ${code}`);
  return gateway.getParty(record.id);
}

const REGISTRATION: RegisterPartyRequest = {
  type: 'ORGANIZATION',
  code: 'NUEVA-UBICADA',
  legalName: 'NUEVA UBICADA S.A.C.',
  tradeName: null,
  primaryIdentifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20101010105', validFrom: null },
  roles: [],
};

describe('semilla de la ubicación (D-1057)', () => {
  it('ORG está en el distrito de su sede principal, con la ruta del nivel 1 al distrito', async () => {
    const { gateway } = setup();
    const party = await gateway.getParty(ORG_PARTY_ID);
    expect(party.location).toMatchObject({ countryCode: 'PE', countryName: 'Perú' });
    expect(party.location?.path.map((step) => [step.level, step.code, step.name])).toEqual([
      [1, '07', 'Callao'],
      [2, '0701', 'Callao'],
      [3, '070101', 'Callao'],
    ]);
    expect(party.location?.placeId).toBe(party.location?.path.at(-1)?.placeId);
  });

  it('la semilla es la de mdm-api: 66 en Lima y Callao, 5 de Chile o Ecuador sin lugar y 3 sin ubicación declarada', async () => {
    const { gateway, store } = setup();
    const parties = await Promise.all([...store.parties.keys()].map((id) => gateway.getParty(id)));
    const located = parties.filter((party) => party.location !== null);
    const limaCallao = located.filter((party) => ['15', '07'].includes(party.location?.path[0]?.code ?? ''));
    expect(limaCallao).toHaveLength(66);
    expect(located.filter((party) => party.location?.placeId === null)).toHaveLength(5);
    expect(parties.some((party) => party.location === null)).toBe(true);
    expect((await partyByCode(gateway, store, 'AGRICOLA-ACONCAGUA')).location).toEqual({ countryCode: 'CL', countryName: 'Chile', placeId: null, path: [] });
    expect((await partyByCode(gateway, store, 'EXPORTADORA-GUAYAS')).location).toEqual({ countryCode: 'EC', countryName: 'Ecuador', placeId: null, path: [] });
  });
});

describe('escritura de la ubicación (P-02 y P-04, D-1057)', () => {
  it('P-04 la cambia; sin el campo no la toca; con null la quita', async () => {
    const { gateway, store } = setup();
    const miraflores = placeIdOf(store, '150122');
    let party = await gateway.getParty(ORG_PARTY_ID);
    const names = { legalName: party.legalName, tradeName: party.tradeName };
    await gateway.renameParty(ORG_PARTY_ID, { ...names, location: { countryCode: 'PE', placeId: miraflores } }, party.version);
    party = await gateway.getParty(ORG_PARTY_ID);
    expect(party.location?.path.map((step) => step.name)).toEqual(['Lima', 'Lima', 'Miraflores']);
    await gateway.renameParty(ORG_PARTY_ID, { ...names, legalName: 'ORG S.A. (nuevo)' }, party.version);
    party = await gateway.getParty(ORG_PARTY_ID);
    expect(party.location?.placeId).toBe(miraflores);
    await gateway.renameParty(ORG_PARTY_ID, { ...names, location: null }, party.version);
    expect((await gateway.getParty(ORG_PARTY_ID)).location).toBeNull();
  });

  it('país sin escalera: basta el país', async () => {
    const { gateway } = setup();
    const party = await gateway.getParty(ORG_PARTY_ID);
    await gateway.renameParty(ORG_PARTY_ID, { legalName: party.legalName, tradeName: party.tradeName, location: { countryCode: 'CL' } }, party.version);
    expect((await gateway.getParty(ORG_PARTY_ID)).location).toEqual({ countryCode: 'CL', countryName: 'Chile', placeId: null, path: [] });
  });

  it.each([
    ['un país que Geografía no conoce', 'ZZ', null, 'address.country_unknown'],
    ['un lugar de otro país', 'CL', '150101', 'address.geo_place.country_mismatch'],
    ['Perú sin lugar (su escalera llega al distrito)', 'PE', null, 'address.geo_place.required'],
    ['un lugar que no es del nivel de dirección', 'PE', '15', 'address.geo_place.not_address_level'],
  ] as const)('422 con %s', async (_, countryCode, ubigeo, code) => {
    const { gateway, store } = setup();
    const input = ubigeo === null ? { countryCode } : { countryCode, placeId: placeIdOf(store, ubigeo) };
    const party = await gateway.getParty(ORG_PARTY_ID);
    await expect(codeOf(gateway.renameParty(ORG_PARTY_ID, { legalName: party.legalName, tradeName: party.tradeName, location: input }, party.version))).resolves.toBe(code);
    await expect(codeOf(gateway.registerParty({ ...REGISTRATION, location: input }))).resolves.toBe(code);
  });

  it('el 412 va antes que el 422 de la ubicación', async () => {
    const { gateway } = setup();
    const party = await gateway.getParty(ORG_PARTY_ID);
    const stale = party.version - 1;
    await expect(codeOf(gateway.renameParty(ORG_PARTY_ID, { legalName: party.legalName, tradeName: null, location: { countryCode: 'ZZ' } }, stale))).resolves.toBe('precondition.failed');
  });

  it('P-02 la admite opcional: sin ella la organización nace sin ubicación', async () => {
    const { gateway, store } = setup();
    const withLocation = await gateway.registerParty({ ...REGISTRATION, location: { countryCode: 'PE', placeId: placeIdOf(store, '070101') } });
    expect((await gateway.getParty(withLocation.id)).location?.path.at(-1)?.name).toBe('Callao');
    // 0.32.0: el 201 de P-02 devuelve la ubicación resuelta (null sin ella).
    expect(withLocation.location?.path.at(-1)?.code).toBe('070101');
    const without = await gateway.registerParty({ ...REGISTRATION, code: 'SIN-UBICACION', primaryIdentifier: { ...REGISTRATION.primaryIdentifier, value: '20525252524' } });
    expect((await gateway.getParty(without.id)).location).toBeNull();
    expect(without.location).toBeNull();
  });

  it('un campo no declarado dentro de location es 400', async () => {
    const { gateway } = setup();
    const party = await gateway.getParty(ORG_PARTY_ID);
    const body = { legalName: party.legalName, tradeName: null, location: { countryCode: 'PE', line1: 'Av. Siempre Viva' } };
    await expect(codeOf(gateway.renameParty(ORG_PARTY_ID, body as never, party.version))).resolves.toBe('validation.failed');
  });
});

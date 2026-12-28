import { MdmProblemError, withResponseValidation, type EstablishmentInput, type MdmErrorCode, type MdmGateway, type MdmRole, type Party } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';

/** Socio de negocio (0.33.0, D-074): rol por empresa, clasificación, propósito de la dirección y naturaleza del rol. */

const TODAY = '2026-12-25';

function harness(role: MdmRole | null = null) {
  const store = new MdmMockStore();
  const api: MdmGateway = withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(TODAY), actor: 'prueba', role }));
  const idOf = (code: string): string => {
    const party = [...store.parties.values()].find((item) => item.code === code);
    if (party === undefined) throw new Error(`La semilla no tiene ${code}`);
    return party.id;
  };
  return { store, api, idOf, read: (code: string): Promise<Party> => api.getParty(idOf(code)) };
}

async function expectProblem(promise: Promise<unknown>, status: number, code: MdmErrorCode): Promise<void> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error instanceof MdmProblemError ? { status: error.problem.status, code: error.problem.code } : error).toEqual({ status, code });
}

describe('rol por empresa del grupo (P-12, INV-PTY-05 e INV-PTY-34)', () => {
  const role = (companyPartyId: string | null, roleTypeCode = 'CUSTOMER') => ({ roleTypeCode, validFrom: TODAY, validTo: null, companyPartyId });

  it('la semilla trae un cliente de dos empresas, con el nombre de cada una', async () => {
    const { read } = harness();
    const customer = (await read('TEXTILES-INCA')).roles.filter((item) => item.roleTypeCode === 'CUSTOMER');
    expect(customer.map((item) => item.companyParty?.code)).toEqual(['ORG', 'UNILOG']);
  });

  it('el mismo rol para otra empresa convive; para la misma, o para todo el tenant, se solapa', async () => {
    const { api, idOf, read } = harness();
    const party = await read('TEXTILES-INCA');
    const added = await api.assignRole(party.id, role(idOf('ORG-TRANSPORTES')), party.version);
    expect((await read('TEXTILES-INCA')).roles.find((item) => item.roleId === added.id)).toMatchObject({ companyPartyId: idOf('ORG-TRANSPORTES'), isCurrent: true });
    await expectProblem(api.assignRole(party.id, role(idOf('ORG')), added.version), 409, 'party.role.overlap');
    await expectProblem(api.assignRole(party.id, role(null), added.version), 409, 'party.role.overlap');
  });

  it('un rol de todo el tenant tampoco convive con uno de una empresa', async () => {
    const { api, idOf, read } = harness();
    const acme = await read('ACME');
    expect(acme.roles.find((item) => item.roleTypeCode === 'CUSTOMER')?.companyPartyId).toBeNull();
    await expectProblem(api.assignRole(acme.id, role(idOf('ORG')), acme.version), 409, 'party.role.overlap');
  });

  it('422: la empresa ha de ser otra, y del grupo; el rol de empresa del grupo no lleva empresa', async () => {
    const { api, idOf, read } = harness();
    const acme = await read('ACME');
    await expectProblem(api.assignRole(acme.id, role(idOf('TEXTILES-INCA'), 'CARRIER'), acme.version), 422, 'party.role.company_invalid');
    await expectProblem(api.assignRole(acme.id, role('00000000-0000-4000-8000-000000000000', 'CARRIER'), acme.version), 422, 'party.role.company_invalid');
    await expectProblem(api.assignRole(acme.id, role(idOf('ORG'), 'INTERNAL_COMPANY'), acme.version), 422, 'party.role.company_not_allowed');
    const org = await read('ORG');
    await expectProblem(api.assignRole(org.id, role(ORG_PARTY_ID, 'CARRIER'), org.version), 422, 'party.role.company_invalid');
  });

  it('una referencia externa puede apuntar a un rol', async () => {
    const { api, store, read } = harness();
    const [customer] = (await read('TEXTILES-INCA')).roles;
    if (customer === undefined) throw new Error('TEXTILES-INCA tiene roles');
    await api.createExternalSystem({
      code: 'ERP_CUENTAS',
      name: 'ERP de cuentas',
      description: null,
      instances: [],
      objectTypes: [{ code: 'CUSTOMER_ACCOUNT', name: 'Cuenta de cliente', isActive: true, appliesTo: ['PARTY_ROLE'] }],
    });
    const link = { systemCode: 'ERP_CUENTAS', systemInstance: null, externalObjectType: 'CUSTOMER_ACCOUNT', externalKey: 'C-001' };
    await api.linkExternalReference({ ...link, mdmObjectType: 'PARTY_ROLE', mdmObjectId: customer.roleId });
    expect([...store.externalReferences.values()].some((item) => item.mdmObjectId === customer.roleId)).toBe(true);
    await expectProblem(
      api.linkExternalReference({ ...link, externalKey: 'C-002', mdmObjectType: 'PARTY_ROLE', mdmObjectId: '00000000-0000-4000-8000-000000000000' }),
      422,
      'external_reference.target_not_found',
    );
  });
});

describe('clasificación (P-30, P-31 y C-37; INV-PTY-35)', () => {
  const form = (value: string, validFrom: string, replacesCurrent = false) => ({ schemeCode: 'LEGAL_FORM', value, validFrom, replacesCurrent });

  it('añade, exige pedir el reemplazo y termina la anterior el día antes', async () => {
    const { api, read } = harness();
    const acme = await read('ACME');
    const first = await api.classifyParty(acme.id, form('PE-SAC', '2026-12-01'), acme.version);
    await expectProblem(api.classifyParty(acme.id, form('PE-SA', TODAY), first.version), 409, 'party.classification.overlap');
    await api.classifyParty(acme.id, form('PE-SA', TODAY, true), first.version);
    expect((await read('ACME')).classifications.map(({ value, validFrom, validTo, isCurrent }) => [value, validFrom, validTo, isCurrent])).toEqual([
      ['PE-SAC', '2026-12-01', '2026-12-24', false],
      ['PE-SA', TODAY, null, true],
    ]);
  });

  it('el mismo día corrige el valor sin crear otra; una posterior no se reemplaza', async () => {
    const { api, read } = harness();
    const acme = await read('ACME');
    const first = await api.classifyParty(acme.id, form('PE-SAC', TODAY), acme.version);
    const fixed = await api.classifyParty(acme.id, form('PE-SRL', TODAY, true), first.version);
    expect(fixed.id).toBe(first.id);
    expect((await read('ACME')).classifications.map((item) => item.value)).toEqual(['PE-SRL']);
    await expectProblem(api.classifyParty(acme.id, form('PE-SA', '2026-12-01', true), fixed.version), 409, 'party.classification.overlap');
  });

  it('422 fuera del catálogo; terminar es una vez; el consultor no clasifica', async () => {
    const { api, read } = harness();
    const acme = await read('ACME');
    await expectProblem(api.classifyParty(acme.id, { ...form('X', TODAY), schemeCode: 'NOPE' }, acme.version), 422, 'party.classification.scheme_unknown');
    await expectProblem(api.classifyParty(acme.id, form('NOPE', TODAY), acme.version), 422, 'party.classification.value_unknown');
    const added = await api.classifyParty(acme.id, form('PE-SAC', '2026-12-01'), acme.version);
    const ended = await api.endClassification(acme.id, added.id, { validTo: null, reason: null }, added.version);
    expect((await read('ACME')).classifications[0]).toMatchObject({ validTo: TODAY, isCurrent: true });
    await expectProblem(api.endClassification(acme.id, added.id, { validTo: null, reason: null }, ended.version), 409, 'party.classification.already_ended');
    const reader = harness('CONSULTOR');
    await expectProblem(reader.api.classifyParty(acme.id, form('PE-SAC', TODAY), acme.version), 403, 'auth.forbidden');
    expect((await reader.api.listClassificationSchemes()).items.map((scheme) => scheme.code)).toEqual(['LEGAL_FORM', 'INDUSTRY', 'PUBLIC_ENTITY']);
  });
});

describe('propósito de la dirección (P-18 y P-19; INV-PTY-36)', () => {
  const asInput = (party: Party, index: number, purposes: EstablishmentInput['purposes']): { id: string; input: EstablishmentInput } => {
    const site = party.establishments[index];
    if (site?.address === undefined) throw new Error('Sin sede');
    const { kindCode, name, taxEstablishmentCode, isPrincipal, address } = site;
    return { id: site.id, input: { kindCode, name, taxEstablishmentCode, isPrincipal, address, ...(purposes === undefined ? {} : { purposes }) } };
  };

  it('una sola sede activa por omisión en cada uso; sin omisión no hay límite', async () => {
    const { api, read } = harness();
    const org = await read('ORG');
    const taken = asInput(org, 1, [{ purposeCode: 'FISCAL', isDefault: true }]);
    await expectProblem(api.changeEstablishment(org.id, taken.id, taken.input, org.version), 409, 'establishment.purpose_default_exists');
    const shared = asInput(org, 1, [{ purposeCode: 'FISCAL', isDefault: false }]);
    await api.changeEstablishment(org.id, shared.id, shared.input, org.version);
    expect((await read('ORG')).establishments[1]?.purposes).toEqual([{ purposeCode: 'FISCAL', isDefault: false }]);
  });

  it('omitido al editar no cambia; repetido es 400', async () => {
    const { api, read } = harness();
    const org = await read('ORG');
    const before = org.establishments[0]?.purposes;
    const same = asInput(org, 0, undefined);
    const { version } = await api.changeEstablishment(org.id, same.id, same.input, org.version);
    expect((await read('ORG')).establishments[0]?.purposes).toEqual(before);
    const twice = asInput(org, 0, [{ purposeCode: 'PICKUP', isDefault: false }, { purposeCode: 'PICKUP', isDefault: true }]);
    await expectProblem(api.changeEstablishment(org.id, twice.id, twice.input, version), 400, 'validation.failed');
  });
});

describe('naturaleza del tipo de rol (C-05 y C-06)', () => {
  it('estable si se omite; al editar, omitirla la conserva', async () => {
    const { api } = harness();
    const base = { name: 'Rol de prueba', description: null, unEdifact3035Code: null, allowedPartyTypes: ['ORGANIZATION'] as const, requiresFiscalIdentifier: false };
    const natureOf = async (code: string) => (await api.listRoleTypes({ partyType: null, includeInactive: true })).items.find((item) => item.code === code)?.nature;
    await api.createRoleType({ ...base, code: 'ESTABLE' });
    expect(await natureOf('ESTABLE')).toBe('STANDING');
    const created = await api.createRoleType({ ...base, code: 'DE_OPERACION', nature: 'TRANSACTIONAL' });
    await api.changeRoleType('DE_OPERACION', { ...base, name: 'Otro nombre' }, created.version);
    expect(await natureOf('DE_OPERACION')).toBe('TRANSACTIONAL');
  });
});

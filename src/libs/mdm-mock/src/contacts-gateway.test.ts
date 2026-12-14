import { MdmProblemError, withResponseValidation, type ContactInput, type MdmErrorCode, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';

/** Contactos de la organización (P-26 a P-29) y tipos de contacto (C-19 a C-23), API-MDM-002 0.20.0 (ADR-0294). */

function gateway(role: MdmRole | null = null, store = new MdmMockStore()): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock('2026-11-04'), actor: 'prueba', role }));
}

async function problemOf(promise: Promise<unknown>): Promise<{ status: number; code: MdmErrorCode; errors: unknown } | null> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  return error instanceof MdmProblemError ? { status: error.problem.status, code: error.problem.code, errors: error.problem.errors } : null;
}

async function expectProblem(promise: Promise<unknown>, status: number, code: MdmErrorCode): Promise<void> {
  expect(await problemOf(promise)).toMatchObject({ status, code });
}

const ALL = { status: null, contactTypeCode: null } as const;

function input(overrides: Partial<ContactInput> = {}): ContactInput {
  return {
    contactTypeCode: 'CUSTOMS',
    fullName: 'Persona de Ejemplo',
    jobTitle: null,
    email: 'aduanas@ejemplo.pe',
    phone: null,
    establishmentId: null,
    isPrimary: false,
    replacesPrimary: false,
    validFrom: null,
    validTo: null,
    ...overrides,
  };
}

async function version(api: MdmGateway, partyId = ORG_PARTY_ID): Promise<number> {
  return (await api.getParty(partyId)).version;
}

function partyId(store: MdmMockStore, code: string): string {
  const party = [...store.parties.values()].find((item) => item.code === code);
  if (party === undefined) throw new Error(code);
  return party.id;
}

describe('C-19 a C-23: catálogo de tipos de contacto', () => {
  it('siembra los cuatro tipos del propietario, activos y con versión 1', async () => {
    const page = await gateway().listContactTypes({ includeInactive: true });
    expect(page.items.map((type) => [type.code, type.name])).toEqual([
      ['BILLING', 'Cobranza'],
      ['COMMERCIAL', 'Comercial'],
      ['CUSTOMS', 'Aduanas'],
      ['OPERATIONS', 'Operaciones'],
    ]);
    expect(page.items.every((type) => type.isActive && type.version === 1)).toBe(true);
  });

  it('alta normalizada, código no reutilizable, cambio y ciclo con su versión', async () => {
    const api = gateway();
    await expect(api.createContactType({ code: 'legal  y-cumplimiento', name: 'Legal', description: null })).resolves.toEqual({ code: 'LEGAL_Y_CUMPLIMIENTO', version: 1 });
    await expectProblem(api.createContactType({ code: 'LEGAL_Y_CUMPLIMIENTO', name: 'Otro', description: null }), 409, 'contact_type.code_duplicate');
    await expectProblem(api.createContactType({ code: '1X', name: 'Mal', description: null }), 422, 'contact_type.code_invalid');
    await expect(api.changeContactType('LEGAL_Y_CUMPLIMIENTO', { name: 'Legal y cumplimiento', description: 'Contratos' }, 1)).resolves.toEqual({ version: 2 });
    await expectProblem(api.changeContactType('LEGAL_Y_CUMPLIMIENTO', { name: 'x', description: null }, 1), 412, 'precondition.failed');
    await expect(api.deactivateContactType('LEGAL_Y_CUMPLIMIENTO', 2)).resolves.toEqual({ version: 3 });
    await expectProblem(api.deactivateContactType('LEGAL_Y_CUMPLIMIENTO', 3), 409, 'contact_type.already_inactive');
    expect((await api.listContactTypes({ includeInactive: false })).items.map((type) => type.code)).not.toContain('LEGAL_Y_CUMPLIMIENTO');
    await expect(api.activateContactType('LEGAL_Y_CUMPLIMIENTO', 3)).resolves.toEqual({ version: 4 });
    await expectProblem(api.activateContactType('LEGAL_Y_CUMPLIMIENTO', 4), 409, 'contact_type.already_active');
  });

  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP'])('%s no administra el catálogo (403), pero lo lee', async (role) => {
    const api = gateway(role);
    await expectProblem(api.createContactType({ code: 'LEGAL', name: 'Legal', description: null }), 403, 'auth.forbidden');
    expect((await api.listContactTypes({ includeInactive: true })).items).toHaveLength(4);
  });
});

describe('P-26: lectura con su propio permiso', () => {
  it('trae los contactos ficticios de ORG, con vigencia y estado, y filtra', async () => {
    const api = gateway('RESPONSABLE_MDM');
    const all = await api.listContacts(ORG_PARTY_ID, ALL);
    expect(all.map((contact) => [contact.contactTypeCode, contact.status, contact.isCurrent])).toEqual([
      ['BILLING', 'Inactive', false],
      ['COMMERCIAL', 'Active', true],
      ['OPERATIONS', 'Active', true],
    ]);
    expect(all.every((contact) => contact.email === null || contact.email.endsWith('ejemplo.pe'))).toBe(true);
    expect((await api.listContacts(ORG_PARTY_ID, { status: 'active', contactTypeCode: null })).map((contact) => contact.contactTypeCode)).toEqual(['COMMERCIAL', 'OPERATIONS']);
    expect(await api.listContacts(ORG_PARTY_ID, { status: null, contactTypeCode: 'CUSTOMS' })).toEqual([]);
  });

  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP', 'RESPONSABLE_GEOGRAFIA'])('%s lee la lista sin el detalle personal (redactedFields, ADR-0294 D4.1)', async (role) => {
    const [first] = await gateway(role).listContacts(ORG_PARTY_ID, ALL);
    expect(first).toMatchObject({ contactTypeCode: 'BILLING', fullName: null, jobTitle: null, email: null, phone: null, redactedFields: ['fullName', 'jobTitle', 'email', 'phone'] });
  });

  it('orden: tipo, el principal activo primero y nombre', async () => {
    const api = gateway();
    await api.addContact(ORG_PARTY_ID, input({ contactTypeCode: 'COMMERCIAL', fullName: 'Ana Primera' }), await version(api));
    const commercial = await api.listContacts(ORG_PARTY_ID, { status: null, contactTypeCode: 'COMMERCIAL' });
    expect(commercial.map((contact) => contact.fullName)).toEqual(['Lucía Ejemplo Ramos', 'Ana Primera']);
  });

  it('la ficha (P-03) no incluye los contactos', async () => {
    expect(Object.keys(await gateway().getParty(ORG_PARTY_ID))).not.toContain('contacts');
  });

  it('una Party que no existe es 404', async () => {
    await expectProblem(gateway().listContacts('00000000-0000-4000-8000-000000000999', ALL), 404, 'common.not_found');
  });
});

describe('P-27 a P-29: alta, cambio y desactivación', () => {
  it('alta: sube la versión de la Party y nace activo y vigente', async () => {
    const api = gateway('ANALISTA_DATOS_MAESTROS');
    const before = await version(api);
    const created = await api.addContact(ORG_PARTY_ID, input({ phone: '+51900000099' }), before);
    expect(created.version).toBe(before + 1);
    const contact = (await api.listContacts(ORG_PARTY_ID, ALL)).find((item) => item.id === created.id);
    expect(contact).toMatchObject({ status: 'Active', isCurrent: true, validFrom: '2026-11-04', createdBy: 'prueba', phone: '+51900000099' });
  });

  it.each([
    [{ email: null, phone: null }, 'email', 'validation.contact_channel_required'],
    [{ email: 'sin-arroba' }, 'email', 'validation.email_invalid'],
    [{ email: 'a@b' }, 'email', 'validation.email_invalid'],
    [{ phone: '999 999 999' }, 'phone', 'validation.phone_invalid'],
    [{ phone: '+0123' }, 'phone', 'validation.phone_invalid'],
    [{ replacesPrimary: true }, 'replacesPrimary', 'validation.replaces_primary_requires_primary'],
    [{ fullName: '  ' }, 'fullName', 'validation.full_name_required'],
  ] as const)('forma inválida %j: 400 en %s', async (overrides, field, rule) => {
    const api = gateway();
    expect(await problemOf(api.addContact(ORG_PARTY_ID, input(overrides), await version(api)))).toEqual({ status: 400, code: 'validation.failed', errors: { [field]: [rule] } });
  });

  it('tipo inexistente 422; tipo desactivado 409 hasta reactivarlo', async () => {
    const api = gateway();
    await expectProblem(api.addContact(ORG_PARTY_ID, input({ contactTypeCode: 'NOPE' }), await version(api)), 422, 'party_contact.type_unknown');
    await api.deactivateContactType('CUSTOMS', 1);
    await expectProblem(api.addContact(ORG_PARTY_ID, input(), await version(api)), 409, 'party_contact.type_inactive');
    await api.activateContactType('CUSTOMS', 2);
    await expect(api.addContact(ORG_PARTY_ID, input(), await version(api))).resolves.toMatchObject({ id: expect.any(String) as unknown });
  });

  it('sede de otra Party: 422 con el mismo código que una inexistente', async () => {
    const store = new MdmMockStore();
    const api = gateway(null, store);
    const foreign = store.parties.get(partyId(store, 'ACME'))?.establishments[0]?.id ?? null;
    expect(foreign).not.toBeNull();
    await expectProblem(api.addContact(ORG_PARTY_ID, input({ establishmentId: foreign }), await version(api)), 422, 'party_contact.establishment_not_found');
  });

  it('principal único por tipo: 409 sin reemplazo; con reemplazo el anterior deja de serlo', async () => {
    const api = gateway();
    const existing = (await api.listContacts(ORG_PARTY_ID, ALL)).find((item) => item.contactTypeCode === 'COMMERCIAL');
    await expectProblem(api.addContact(ORG_PARTY_ID, input({ contactTypeCode: 'COMMERCIAL', isPrimary: true }), await version(api)), 409, 'party_contact.primary_exists');
    const created = await api.addContact(ORG_PARTY_ID, input({ contactTypeCode: 'COMMERCIAL', isPrimary: true, replacesPrimary: true }), await version(api));
    const after = await api.listContacts(ORG_PARTY_ID, { status: null, contactTypeCode: 'COMMERCIAL' });
    expect(after.find((item) => item.id === existing?.id)?.isPrimary).toBe(false);
    expect(after.find((item) => item.id === created.id)?.isPrimary).toBe(true);
  });

  it('cambio con la versión vieja: 412; con la vigente reemplaza el contacto', async () => {
    const api = gateway();
    const [contact] = await api.listContacts(ORG_PARTY_ID, { status: 'active', contactTypeCode: 'OPERATIONS' });
    if (contact === undefined) throw new Error('Sin contacto de operaciones');
    const current = await version(api);
    await expectProblem(api.changeContact(ORG_PARTY_ID, contact.id, input({ contactTypeCode: 'OPERATIONS' }), current - 1), 412, 'precondition.failed');
    await expect(api.changeContact(ORG_PARTY_ID, contact.id, input({ contactTypeCode: 'OPERATIONS', jobTitle: 'Supervisor' }), current)).resolves.toEqual({ version: current + 1 });
    const [changed] = await api.listContacts(ORG_PARTY_ID, { status: 'active', contactTypeCode: 'OPERATIONS' });
    expect(changed).toMatchObject({ id: contact.id, jobTitle: 'Supervisor', email: 'aduanas@ejemplo.pe', phone: null, establishmentId: null });
  });

  it('desactivar: sin reactivación; cambiar o desactivar un inactivo es 409', async () => {
    const api = gateway();
    const [contact] = await api.listContacts(ORG_PARTY_ID, { status: 'active', contactTypeCode: 'COMMERCIAL' });
    if (contact === undefined) throw new Error('Sin contacto comercial');
    await api.deactivateContact(ORG_PARTY_ID, contact.id, { reason: ' Dejó el cargo ' }, await version(api));
    const [inactive] = await api.listContacts(ORG_PARTY_ID, { status: 'inactive', contactTypeCode: 'COMMERCIAL' });
    expect(inactive).toMatchObject({ status: 'Inactive', isCurrent: false, deactivatedBy: 'prueba', deactivationReason: 'Dejó el cargo' });
    await expectProblem(api.deactivateContact(ORG_PARTY_ID, contact.id, { reason: null }, await version(api)), 409, 'party_contact.already_inactive');
    await expectProblem(api.changeContact(ORG_PARTY_ID, contact.id, input(), await version(api)), 409, 'party_contact.inactive');
  });

  it('organización suspendida: no admite altas (409 party.not_active)', async () => {
    const store = new MdmMockStore();
    const api = gateway(null, store);
    const id = partyId(store, 'TRANSLIM');
    await expectProblem(api.addContact(id, input(), await version(api, id)), 409, 'party.not_active');
  });

  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP'])('%s no escribe contactos (403)', async (role) => {
    const api = gateway(role);
    await expectProblem(api.addContact(ORG_PARTY_ID, input(), await version(api)), 403, 'auth.forbidden');
  });

  it('cuerpo estricto: un campo no declarado es 400', async () => {
    const api = gateway();
    const body = { ...input(), contacts: [] } as ContactInput;
    expect(await problemOf(api.addContact(ORG_PARTY_ID, body, await version(api)))).toMatchObject({ status: 400, code: 'validation.failed' });
  });
});

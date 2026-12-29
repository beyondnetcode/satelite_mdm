import { MdmProblemError, withResponseValidation, type MdmErrorCode, type MdmGateway, type MdmRole, type EstablishmentInput, type OpenEstablishmentRequest, type TenantQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { UNILOG_PARTY_ID, ORG_PARTY_ID, ORG_TRANSPORTES_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';
import { UNILOG_TENANT_ID, ORG_TENANT_ID, ORG_TRANSPORTES_TENANT_ID } from './tenant-seed.ts';

/** Tenant y sus sedes en el mock (ADR-0270 1.1.0 D2 a D4, DP-TEN-02 b; T-01 a T-15). */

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

const QUERY: TenantQuery = { search: null, status: null, linked: null, limit: 50, cursor: null };

const BRANCH: OpenEstablishmentRequest = {
  code: 'arequipa',
  kindCode: 'BRANCH',
  name: 'Patio Arequipa',
  taxEstablishmentCode: null,
  isPrincipal: false,
  address: { line1: 'Av. Ejército 0000', line2: null, ubigeo: null, department: 'Arequipa', province: 'Arequipa', district: 'Arequipa', postalCode: null, countryCode: 'CL', reference: null },
};

const CHANGE: EstablishmentInput = { kindCode: BRANCH.kindCode, name: BRANCH.name, taxEstablishmentCode: null, isPrincipal: false, address: BRANCH.address };

/**
 * La semilla vincula los tres inquilinos a su empresa del grupo (D-962, enmienda del 2026-11-06). Un Tenant manual, con nombre,
 * RUC y sedes propios, sale de desvincular uno (T-09): copia los establecimientos como sedes propias. Devuelve la versión nueva.
 */
async function unlink(api: MdmGateway, tenantId: string): Promise<number> {
  const { version } = await api.getTenant(tenantId);
  return (await api.unlinkTenantOrganization(tenantId, version)).version;
}

/**
 * Deja un Tenant manual con una propuesta de sedes pendiente. Se escribe en el almacén porque ninguna operación del contrato la
 * crea desde que se retiró T-08 (D-083). Devuelve la versión vigente.
 */
async function withProposal(store: MdmMockStore, api: MdmGateway, tenantId: string, partyId: string): Promise<number> {
  const version = await unlink(api, tenantId);
  const tenant = store.tenants.get(tenantId);
  if (tenant === undefined) throw new Error(`Sin el inquilino ${tenantId}`);
  Object.assign(tenant, { partyId, branchProposalAt: '2026-11-04T10:00:00Z', branchProposalBy: 'prueba' });
  return version;
}

/** Id de una organización de ejemplo sin Tenant. */
function partyIdOf(store: MdmMockStore, code: string): string {
  const party = [...store.parties.values()].find((item) => item.code === code);
  if (party === undefined) throw new Error(`Sin la organización ${code}`);
  return party.id;
}

describe('MockMdmGateway — Tenant (API-MDM-001 1.0.0, T-01 a T-19)', () => {
  it('T-01: sin filtro es 422 filter_required (ADR-0283); con texto o estado, busca en el código y el nombre publicado', async () => {
    const api = gateway();
    expect(await failure(api.listTenants(QUERY))).toMatchObject({ status: 422, code: 'validation.filter_required' });
    expect(await failure(api.listTenants({ ...QUERY, search: 'x', limit: 201 }))).toMatchObject({ status: 422, code: 'validation.limit_out_of_range' });
    expect((await api.listTenants({ ...QUERY, search: 'org' })).items.map((item) => item.code)).toEqual(['ORG', 'ORG_TRANSPORTES']);
    expect((await api.listTenants({ ...QUERY, search: 'org s.a.' })).items.map((item) => item.code)).toEqual(['ORG']);
    expect((await api.listTenants({ ...QUERY, status: 'Active' })).items).toHaveLength(3);
    expect((await api.listTenants({ ...QUERY, linked: true })).items.map((item) => [item.code, item.organizationCode])).toEqual([
      ['ORG', 'ORG'],
      ['ORG_TRANSPORTES', 'ORG-TRANSPORTES'],
      ['UNILOG', 'UNILOG'],
    ]);
    expect((await api.listTenants({ ...QUERY, linked: false })).items).toEqual([]);
    await unlink(api, UNILOG_TENANT_ID);
    await unlink(api, ORG_TRANSPORTES_TENANT_ID);
    const first = await api.listTenants({ ...QUERY, linked: false, limit: 1 });
    expect(first).toMatchObject({ hasMore: true, items: [{ code: 'ORG_TRANSPORTES' }] });
    expect((await api.listTenants({ ...QUERY, linked: false, limit: 1, cursor: first.nextCursor })).items.map((item) => item.code)).toEqual(['UNILOG']);
  });

  it('T-01: sin estado no salen los archivados; con «Archived», solo ellos', async () => {
    const api = gateway();
    await api.archiveTenant(UNILOG_TENANT_ID, 2);
    expect((await api.listTenants({ ...QUERY, search: 'org' })).items.map((item) => item.code)).toEqual(['ORG', 'ORG_TRANSPORTES']);
    expect((await api.listTenants({ ...QUERY, status: 'Archived' })).items.map((item) => item.code)).toEqual(['UNILOG']);
  });

  it('T-04: cambia el nombre y retira el identificador del manual; en el vinculado, 409 data_from_organization', async () => {
    const api = gateway();
    expect(await failure(api.changeTenant(ORG_TRANSPORTES_TENANT_ID, { name: 'Otro', identifier: null }, 4))).toMatchObject({ status: 409, code: 'tenant.data_from_organization' });
    const manual = await unlink(api, ORG_TRANSPORTES_TENANT_ID);
    const { version } = await api.changeTenant(ORG_TRANSPORTES_TENANT_ID, { name: 'ORG TRANSPORTES S.A.', identifier: null }, manual);
    expect(await api.getTenant(ORG_TRANSPORTES_TENANT_ID)).toMatchObject({ name: 'ORG TRANSPORTES S.A.', identifier: null, version });
    await expect(api.changeTenant(ORG_TRANSPORTES_TENANT_ID, { name: 'ORG TRANSPORTES S.A.', identifier: null }, version)).resolves.toEqual({ version });
    expect(await failure(api.changeTenant(ORG_TENANT_ID, { name: 'Otro', identifier: null }, 3))).toMatchObject({ status: 409, code: 'tenant.data_from_organization' });
    expect(await failure(api.changeTenant(ORG_TRANSPORTES_TENANT_ID, { name: 'X', identifier: null }, 1))).toMatchObject({ status: 412 });
  });

  it('T-03: el vinculado publica el nombre, el RUC y los establecimientos de la organización; el manual, los suyos', async () => {
    const api = gateway();
    const organizacion = await api.getTenant(ORG_TENANT_ID);
    expect(organizacion).toMatchObject({ name: 'ORG S.A.', branchSource: 'Organization', organization: { partyId: ORG_PARTY_ID, code: 'ORG' } });
    expect(organizacion.identifier).toEqual({ countryCode: 'PE', schemeCode: 'PE-RUC', value: '20100412447' });
    expect(organizacion.branches.map((branch) => branch.code)).toEqual(['CALLAO', 'PIURA']);
    const transportes = await api.getTenant(ORG_TRANSPORTES_TENANT_ID);
    expect(transportes).toMatchObject({
      name: 'ORG TRANSPORTES S.A.C.',
      branchSource: 'Organization',
      organization: { partyId: ORG_TRANSPORTES_PARTY_ID, code: 'ORG-TRANSPORTES' },
      parent: { id: ORG_TENANT_ID, name: 'ORG S.A.' },
    });
    expect(transportes.identifier).toEqual({ countryCode: 'PE', schemeCode: 'PE-RUC', value: '20999000011' });
    expect(await api.getTenant(UNILOG_TENANT_ID)).toMatchObject({ name: 'UNILOG S.A.C.', organization: { partyId: UNILOG_PARTY_ID }, branches: [{ code: 'CALLAO' }] });
    await unlink(api, ORG_TRANSPORTES_TENANT_ID);
    const manual = await api.getTenant(ORG_TRANSPORTES_TENANT_ID);
    expect(manual).toMatchObject({ name: 'ORG TRANSPORTES S.A.C.', branchSource: 'Own', organization: null, identifier: { value: '20999000011' } });
    expect(manual.branches.map((branch) => [branch.code, branch.isClosed])).toEqual([['LIMA', false], ['VENTANILLA', false], ['PAITA', true]]);
  });

  it('T-02: alta manual o vinculada; código repetido, organización ya vinculada o inexistente se rechazan', async () => {
    const store = new MdmMockStore();
    const api = gateway({ store });
    const manual = await api.registerTenant({ code: ' nuevo tenant ', name: 'Nuevo', partyId: null, identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20600555660' } });
    expect(await api.getTenant(manual.id)).toMatchObject({ code: 'NUEVO_TENANT', name: 'Nuevo', version: 1, identifier: { value: '20600555660' } });
    const linked = await api.registerTenant({ code: 'ACME', name: null, partyId: partyIdOf(store, 'ACME'), identifier: null });
    expect(await api.getTenant(linked.id)).toMatchObject({ name: 'ACME PERÚ S.A.C.', branchSource: 'Organization' });
    expect(await failure(api.registerTenant({ code: 'ORG', name: 'X', partyId: null, identifier: null }))).toMatchObject({ status: 409, code: 'tenant.code_not_unique' });
    expect(await failure(api.registerTenant({ code: 'OTRO', name: null, partyId: ORG_PARTY_ID, identifier: null }))).toMatchObject({ status: 409, code: 'tenant.party_already_linked' });
    expect(await failure(api.registerTenant({ code: 'OTRO', name: null, partyId: '00000000-0000-4000-8000-000000000999', identifier: null }))).toMatchObject({ status: 422, code: 'tenant.party_not_found' });
    expect(await failure(api.registerTenant({ code: 'OTRO', name: ' ', partyId: null, identifier: null }))).toMatchObject({ status: 400, errors: { name: ['validation.name_required'] } });
    expect(await failure(api.registerTenant({ code: 'OTRO', name: 'X', partyId: null, identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20600555661' } }))).toMatchObject({
      status: 422,
      code: 'party.identifier.check_digit_invalid',
    });
  });

  it('T-10: con la propuesta pendiente no se abren sedes; confirmarla cierra las propias y rigen los establecimientos', async () => {
    const store = new MdmMockStore();
    const api = gateway({ store });
    const partyId = partyIdOf(store, 'AGROEXPORT-NORTE');
    const version = await withProposal(store, api, UNILOG_TENANT_ID, partyId);
    const pending = await api.getTenant(UNILOG_TENANT_ID);
    expect(pending).toMatchObject({ branchSource: 'Own', branchProposal: { proposedBy: 'prueba' }, organization: { partyId } });
    expect(await failure(api.openTenantBranch(UNILOG_TENANT_ID, BRANCH, version))).toMatchObject({ status: 409, code: 'tenant.branch_proposal_pending' });
    await api.confirmTenantBranchProposal(UNILOG_TENANT_ID, version);
    const confirmed = await api.getTenant(UNILOG_TENANT_ID);
    expect(confirmed).toMatchObject({ branchSource: 'Organization', branchProposal: null });
    expect(confirmed.branches.map((branch) => branch.code)).toEqual(['PLANTA-PIURA']);
    expect(store.tenants.get(UNILOG_TENANT_ID)?.branches.every((branch) => branch.isClosed)).toBe(true);
  });

  it('T-11: rechazar la propuesta deshace la vinculación y el Tenant sigue con sus sedes', async () => {
    const store = new MdmMockStore();
    const api = gateway({ store });
    const version = await withProposal(store, api, UNILOG_TENANT_ID, partyIdOf(store, 'ACME'));
    await api.rejectTenantBranchProposal(UNILOG_TENANT_ID, version);
    expect(await api.getTenant(UNILOG_TENANT_ID)).toMatchObject({ organization: null, branchProposal: null, name: 'UNILOG S.A.C.', branches: [{ code: 'CALLAO', isClosed: false }] });
  });

  it('T-09: desvincular copia los establecimientos como sedes propias, con su id y su código', async () => {
    const api = gateway();
    const before = await api.getTenant(ORG_TENANT_ID);
    await api.unlinkTenantOrganization(ORG_TENANT_ID, before.version);
    const after = await api.getTenant(ORG_TENANT_ID);
    expect(after).toMatchObject({ organization: null, branchSource: 'Own', name: 'ORG S.A.', identifier: { value: '20100412447' } });
    expect(after.branches.map((branch) => branch.id)).toEqual(before.branches.map((branch) => branch.id));
    expect(await failure(api.unlinkTenantOrganization(ORG_TENANT_ID, after.version))).toMatchObject({ status: 409, code: 'tenant.not_linked' });
  });

  it('T-14, T-16 a T-19: las sedes propias se gestionan en el manual; en el vinculado, 409 branches_from_organization', async () => {
    const api = gateway();
    expect(await failure(api.openTenantBranch(ORG_TRANSPORTES_TENANT_ID, BRANCH, 4))).toMatchObject({ status: 409, code: 'tenant.branches_from_organization' });
    const opened = await api.openTenantBranch(ORG_TRANSPORTES_TENANT_ID, BRANCH, await unlink(api, ORG_TRANSPORTES_TENANT_ID));
    expect(await failure(api.openTenantBranch(ORG_TRANSPORTES_TENANT_ID, BRANCH, opened.version))).toMatchObject({ status: 409, code: 'tenant.branch.code_not_unique' });
    expect(await failure(api.openTenantBranch(ORG_TRANSPORTES_TENANT_ID, { ...BRANCH, code: 'B2', isPrincipal: true }, opened.version))).toMatchObject({
      status: 409,
      code: 'tenant.branch.principal_exists',
    });
    const deactivated = await api.deactivateTenantBranch(ORG_TRANSPORTES_TENANT_ID, opened.id, opened.version);
    const reactivated = await api.reactivateTenantBranch(ORG_TRANSPORTES_TENANT_ID, opened.id, deactivated.version);
    const closed = await api.closeTenantBranch(ORG_TRANSPORTES_TENANT_ID, opened.id, reactivated.version);
    expect(await failure(api.changeTenantBranch(ORG_TRANSPORTES_TENANT_ID, opened.id, CHANGE, closed.version))).toMatchObject({ status: 409, code: 'tenant.branch.closed' });
    expect(await failure(api.openTenantBranch(ORG_TENANT_ID, BRANCH, 3))).toMatchObject({ status: 409, code: 'tenant.branches_from_organization' });
    // Un establecimiento de la organización vinculada no es 404: es el 409 que explica dónde se edita.
    const callao = (await api.getTenant(ORG_TENANT_ID)).branches[0]?.id ?? '';
    expect(await failure(api.closeTenantBranch(ORG_TENANT_ID, callao, 3))).toMatchObject({ status: 409, code: 'tenant.branches_from_organization' });
    expect(await failure(api.closeTenantBranch(ORG_TRANSPORTES_TENANT_ID, opened.id, 1))).toMatchObject({ status: 412, code: 'precondition.failed' });
  });

  it('T-05 a T-07: suspender, reactivar y archivar; archivado no se modifica', async () => {
    const api = gateway();
    const suspended = await api.suspendTenant(UNILOG_TENANT_ID, await unlink(api, UNILOG_TENANT_ID));
    expect(await failure(api.suspendTenant(UNILOG_TENANT_ID, suspended.version))).toMatchObject({ status: 409, code: 'tenant.already_suspended' });
    expect(await failure(api.reactivateTenantBranch(UNILOG_TENANT_ID, '00000000-0000-4000-8000-000000000001', suspended.version))).toMatchObject({ status: 404 });
    const active = await api.activateTenant(UNILOG_TENANT_ID, suspended.version);
    const archived = await api.archiveTenant(UNILOG_TENANT_ID, active.version);
    expect(await failure(api.activateTenant(UNILOG_TENANT_ID, archived.version))).toMatchObject({ status: 409, code: 'tenant.archived' });
  });

  it('autorización supuesta: tenant.maintain es del responsable de MDM; la analista recibe 403 y lee igual', async () => {
    const analyst = gateway({ role: 'ANALISTA_DATOS_MAESTROS' });
    expect(await failure(analyst.suspendTenant(UNILOG_TENANT_ID, 2))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    expect((await analyst.getTenant(UNILOG_TENANT_ID)).code).toBe('UNILOG');
    await expect(gateway({ role: 'RESPONSABLE_MDM' }).suspendTenant(UNILOG_TENANT_ID, 2)).resolves.toEqual({ version: 3 });
  });

  it('cuerpo estricto: un campo que el contrato no declara es 400 field_not_allowed', async () => {
    const api = gateway();
    const extra = { code: 'X', name: 'X', partyId: null, identifier: null, status: 'Active' };
    expect(await failure(api.registerTenant(extra))).toMatchObject({ status: 400, errors: { status: ['validation.field_not_allowed'] } });
  });
});

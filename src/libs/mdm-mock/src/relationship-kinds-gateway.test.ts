import { MdmProblemError, type MdmGateway, type RelationshipKind } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** C-24 y C-25 (API-MDM-002 0.21.0 §3.9.1): mismo criterio y mismo orden de errores que mdm-api. */

const TODAY = '2026-10-24';
const AGENT_FROM = ['CUSTOMS_BROKER', 'FREIGHT_FORWARDER', 'SHIPPING_AGENT'];

function gateway(options: Partial<ConstructorParameters<typeof MockMdmGateway>[0]> = {}): MdmGateway {
  return new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock(TODAY), actor: 'prueba', ...options });
}

async function agentOf(api: MdmGateway): Promise<RelationshipKind> {
  const kind = (await api.listRelationshipKinds()).items.find((item) => item.code === 'AGENT_OF');
  if (kind === undefined) throw new Error('Sin AGENT_OF');
  return kind;
}

async function problemOf(promise: Promise<unknown>): Promise<{ readonly status: number; readonly code: string }> {
  const error: unknown = await promise.then(
    () => null,
    (failure: unknown) => failure,
  );
  if (!(error instanceof MdmProblemError)) throw new Error('Se esperaba un MdmProblemError');
  return { status: error.problem.status, code: error.problem.code };
}

describe('C-04: regla con versión y exigencia por extremo (0.21.0)', () => {
  it('AGENT_OF exige regla en el origen y nace en la versión 1, sin cambios', async () => {
    const kind = await agentOf(gateway());
    expect(kind).toMatchObject({ fromRoleTypeCodes: AGENT_FROM, toRoleTypeCodes: [], fromRoleRequired: true, toRoleRequired: false, version: 1, updatedBy: null });
  });
});

describe('C-24: cambiar los roles admitidos', () => {
  it('sustituye los dos extremos en orden, sube la versión y R-02 aplica la regla nueva', async () => {
    const api = gateway();
    const written = await api.changeRelationshipKindRoleRules('AGENT_OF', { fromRoleTypeCodes: [...AGENT_FROM].reverse(), toRoleTypeCodes: ['SHIPPING_LINE'] }, 1);
    const kind = await agentOf(api);
    expect(written).toEqual({ version: 2 });
    expect(kind).toMatchObject({ fromRoleTypeCodes: AGENT_FROM, toRoleTypeCodes: ['SHIPPING_LINE'], version: 2, updatedBy: 'prueba' });
  });

  it('orden de los errores: 400 → 404 → 412 → 422 → 409, sin escribir nada', async () => {
    const api = gateway();
    const body = { fromRoleTypeCodes: AGENT_FROM, toRoleTypeCodes: [] };
    // Aserción justificada: el cuerpo malformado es lo que se prueba.
    expect(await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', { fromRoleTypeCodes: AGENT_FROM } as never, 1))).toEqual({ status: 400, code: 'validation.failed' });
    expect(await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', { fromRoleTypeCodes: ['A', 'A'], toRoleTypeCodes: [] }, 1))).toEqual({ status: 400, code: 'validation.failed' });
    expect(await problemOf(api.changeRelationshipKindRoleRules('OTRO', body, 1))).toEqual({ status: 404, code: 'common.not_found' });
    expect(await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', body, 7))).toEqual({ status: 412, code: 'precondition.failed' });
    expect(await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', { fromRoleTypeCodes: ['NO_EXISTE'], toRoleTypeCodes: [] }, 1))).toEqual({
      status: 422,
      code: 'relationship_kind.role_type_unknown',
    });
    expect(await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', { fromRoleTypeCodes: [], toRoleTypeCodes: [] }, 1))).toEqual({
      status: 422,
      code: 'relationship_kind.end_rule_required',
    });
    expect((await agentOf(api)).version).toBe(1);
  });

  it('añadir un tipo de rol desactivado es 409 role_type_inactive', async () => {
    const api = gateway();
    await api.deactivateRoleType('SHIPPING_LINE', { reason: null }, 1);
    expect(await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', { fromRoleTypeCodes: AGENT_FROM, toRoleTypeCodes: ['SHIPPING_LINE'] }, 1))).toEqual({
      status: 409,
      code: 'relationship_kind.role_type_inactive',
    });
  });

  it('quitar el rol del que depende una relación vigente es 409 role_in_use y C-25 la lista', async () => {
    const api = gateway();
    const proposal = { fromRoleTypeCodes: ['CUSTOMS_BROKER', 'FREIGHT_FORWARDER'], toRoleTypeCodes: [] };
    const rejected = await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', proposal, 1));
    const impact = await api.getRelationshipKindImpact('AGENT_OF', { ...proposal, limit: 50, cursor: null });
    const unchanged = await api.getRelationshipKindImpact('AGENT_OF', { fromRoleTypeCodes: null, toRoleTypeCodes: null, limit: 50, cursor: null });

    expect(rejected).toEqual({ status: 409, code: 'relationship_kind.role_in_use' });
    expect(impact.relationshipCount).toBeGreaterThanOrEqual(impact.affectedCount);
    expect(impact.affectedCount).toBe(impact.items.length);
    expect(impact.affectedCount).toBeGreaterThan(0);
    expect(impact.items).toContainEqual(expect.objectContaining({ code: 'AGENCIA-MARITIMA', end: 'from', roleTypeCodes: ['SHIPPING_AGENT'] }));
    expect(unchanged.affectedCount).toBe(0);
  });

  it('una relación que aún no empieza cuenta y bloquea con los roles de su primer día; anulada, deja de hacerlo (D-141)', async () => {
    const store = new MdmMockStore();
    const api = gateway({ store });
    const agent = [...store.relationships.values()].find((item) => item.kindCode === 'AGENT_OF' && item.status === 'Active');
    if (agent === undefined) throw new Error('Semilla inesperada');
    for (const [id, item] of store.relationships) if (item.kindCode === 'AGENT_OF' && item !== agent) store.relationships.delete(id);
    Object.assign(agent, { validFrom: '2027-03-01', validTo: null });
    const role = store.parties.get(agent.fromPartyId)?.roles.find((item) => item.roleTypeCode === 'SHIPPING_AGENT');
    if (role === undefined) throw new Error('Semilla inesperada');
    Object.assign(role, { validFrom: '2027-02-01' });
    const proposal = { fromRoleTypeCodes: ['CUSTOMS_BROKER', 'FREIGHT_FORWARDER'], toRoleTypeCodes: [] };
    const ask = () => api.getRelationshipKindImpact('AGENT_OF', { ...proposal, limit: 50, cursor: null });

    expect(await ask()).toMatchObject({ relationshipCount: 1, affectedCount: 1, items: [{ relationshipId: agent.id, validFrom: '2027-03-01', roleTypeCodes: ['SHIPPING_AGENT'] }] });
    expect(await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', proposal, 1))).toEqual({ status: 409, code: 'relationship_kind.role_in_use' });

    await api.endRelationship(agent.id, { validTo: null, reason: null }, agent.version);
    expect(await ask()).toMatchObject({ relationshipCount: 0, affectedCount: 0, items: [] });
    await expect(api.changeRelationshipKindRoleRules('AGENT_OF', proposal, 1)).resolves.toEqual({ version: 2 });
  });

  it('C-25 pagina por cursor y rechaza un cursor de otra propuesta', async () => {
    const api = gateway();
    const proposal = { fromRoleTypeCodes: ['FREIGHT_FORWARDER'], toRoleTypeCodes: [] };
    const first = await api.getRelationshipKindImpact('AGENT_OF', { ...proposal, limit: 1, cursor: null });
    expect(first.items).toHaveLength(1);
    if (first.hasMore) {
      const next = await api.getRelationshipKindImpact('AGENT_OF', { ...proposal, limit: 1, cursor: first.nextCursor });
      expect(next.items[0]?.relationshipId).not.toBe(first.items[0]?.relationshipId);
      expect(await problemOf(api.getRelationshipKindImpact('AGENT_OF', { fromRoleTypeCodes: ['SHIPPING_AGENT'], toRoleTypeCodes: [], limit: 1, cursor: first.nextCursor }))).toEqual({
        status: 400,
        code: 'validation.cursor_invalid',
      });
    }
    expect(await problemOf(api.getRelationshipKindImpact('OTRO', { ...proposal, limit: 1, cursor: null }))).toEqual({ status: 404, code: 'common.not_found' });
  });

  it('C-25 dice primero lo mal formado, después que el tipo no existe y después el límite', async () => {
    const api = gateway();
    const ask = (code: string, change: { readonly cursor?: string; readonly fromRoleTypeCodes?: readonly string[] } = {}) =>
      problemOf(api.getRelationshipKindImpact(code, { fromRoleTypeCodes: null, toRoleTypeCodes: null, cursor: null, limit: 0, ...change }));
    expect(await ask('OTRO', { fromRoleTypeCodes: ['CUSTOMS_BROKER', 'CUSTOMS_BROKER'] })).toMatchObject({ status: 400 });
    expect(await ask('OTRO', { cursor: 'x' })).toEqual({ status: 400, code: 'validation.cursor_invalid' });
    expect(await ask('OTRO')).toEqual({ status: 404, code: 'common.not_found' });
    expect(await ask('AGENT_OF')).toEqual({ status: 422, code: 'validation.limit_out_of_range' });
  });

  it('con un rol sin permiso de administrar catálogos, 403', async () => {
    const api = gateway({ role: 'CONSULTOR' });
    expect(await problemOf(api.changeRelationshipKindRoleRules('AGENT_OF', { fromRoleTypeCodes: AGENT_FROM, toRoleTypeCodes: [] }, 1))).toEqual({ status: 403, code: 'auth.forbidden' });
  });
});

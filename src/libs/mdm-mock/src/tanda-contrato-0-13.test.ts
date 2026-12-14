import { MdmProblemError, parseOrNull, parsePartyRelationshipPage, parseRoleTypeImpact, withResponseValidation, type MdmGateway, type PartyQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';

/**
 * Tanda de contrato API-MDM-002 0.13.0 en el mock: `countryCode` solo en P-01 (G-764), código y nombre de cada extremo en
 * R-01 (G-566) y C-18, organizaciones afectadas por cambiar un tipo de rol (G-604). El tipo de objeto por referencia
 * (G-763) y el tipo obligatorio (G-770) están en `external-systems-gateway.test.ts`.
 */

function gateway(): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-29'), actor: 'prueba', role: null }));
}

const QUERY: PartyQuery = { search: null, roleTypeCode: null, roleTypeCodes: [], asOf: null, status: null, type: 'ORGANIZATION', identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 100 };
const NO_PROPOSAL = { allowedPartyTypes: null, requiresFiscalIdentifier: null, limit: 50, cursor: null } as const;

async function problemCode(promise: Promise<unknown>): Promise<string | null> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  return error instanceof MdmProblemError ? error.problem.code : null;
}

describe('P-01: countryCode solo (G-764)', () => {
  it('filtra por el país del identificador primario vigente', async () => {
    const api = gateway();
    const all = await api.listParties(QUERY);
    const peru = await api.listParties({ ...QUERY, countryCode: 'PE' });
    const chile = await api.listParties({ ...QUERY, countryCode: 'CL' });

    expect(peru.items.length).toBeGreaterThan(0);
    expect(peru.items.every((item) => item.primaryIdentifier?.countryCode === 'PE')).toBe(true);
    expect(peru.items.length).toBeLessThanOrEqual(all.items.length);
    expect(chile.items.every((item) => item.primaryIdentifier?.countryCode === 'CL')).toBe(true);
    expect(peru.items.some((item) => item.id === ORG_PARTY_ID)).toBe(true);
  });

  it('un código mal formado es 400 y los tres parámetros siguen siendo la búsqueda exacta', async () => {
    const api = gateway();
    expect(await problemCode(api.listParties({ ...QUERY, countryCode: 'pe' }))).toBe('validation.failed');
    expect(await problemCode(api.listParties({ ...QUERY, identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '' } }))).toBe('validation.identifier_filter_incomplete');
  });
});

describe('R-01: código y nombre de cada extremo (G-566)', () => {
  it('cada relación trae fromParty y toParty con el código y la razón social', async () => {
    const api = gateway();
    const page = await api.listRelationships({ partyId: ORG_PARTY_ID, kindCode: null, currentOnly: false, page: 1, pageSize: 50 });
    const parties = new Map((await api.listParties(QUERY)).items.map((item) => [item.id, item]));

    expect(parseOrNull(parsePartyRelationshipPage, page)).not.toBeNull();
    expect(page.items.length).toBeGreaterThan(0);
    for (const relationship of page.items) {
      expect(relationship.fromParty).toEqual({ code: parties.get(relationship.fromPartyId)?.code, legalName: parties.get(relationship.fromPartyId)?.legalName });
      expect(relationship.toParty).toEqual({ code: parties.get(relationship.toPartyId)?.code, legalName: parties.get(relationship.toPartyId)?.legalName });
    }
  });
});

describe('C-18: organizaciones afectadas por cambiar las reglas de un tipo de rol (G-604)', () => {
  it('sin propuesta no hay afectadas; exigir fiscal o dejar de admitir el tipo de Party las cuenta con su motivo', async () => {
    const api = gateway();
    const unchanged = await api.getRoleTypeImpact('INTERNAL_COMPANY', NO_PROPOSAL);
    const persons = await api.getRoleTypeImpact('INTERNAL_COMPANY', { ...NO_PROPOSAL, allowedPartyTypes: ['PERSON'] });

    expect(parseOrNull(parseRoleTypeImpact, unchanged)).not.toBeNull();
    expect(unchanged.partyCount).toBeGreaterThan(0);
    expect(unchanged.affectedCount).toBe(0);
    expect(persons.affectedCount).toBe(persons.partyCount);
    expect(persons.items.every((item) => item.reasons.includes('party_type_not_allowed'))).toBe(true);
  });

  it('pagina por cursor, rechaza un cursor de otras reglas y un tipo inexistente es 404', async () => {
    const api = gateway();
    const proposal = { ...NO_PROPOSAL, allowedPartyTypes: ['PERSON'] } as const;
    const first = await api.getRoleTypeImpact('INTERNAL_COMPANY', { ...proposal, limit: 1 });

    expect(first.items).toHaveLength(1);
    expect(first.hasMore).toBe(first.affectedCount > 1);
    if (first.nextCursor !== null) {
      const second = await api.getRoleTypeImpact('INTERNAL_COMPANY', { ...proposal, limit: 1, cursor: first.nextCursor });
      expect(second.items[0]?.partyId).not.toBe(first.items[0]?.partyId);
      expect(await problemCode(api.getRoleTypeImpact('INTERNAL_COMPANY', { ...NO_PROPOSAL, limit: 1, cursor: first.nextCursor }))).toBe('validation.cursor_invalid');
    }
    expect(await problemCode(api.getRoleTypeImpact('NO_EXISTE', NO_PROPOSAL))).toBe('common.not_found');
  });
});

import { describe, expect, it } from 'vitest';
import { parseRelationshipKind } from './catalogs.ts';
import { parseOrNull } from './parse.ts';
import { parseProblemDetails } from './problem.ts';

const PARTY = 'b0000000-0000-4000-8000-000000000001';

describe('roles de los extremos de una relación (0.8.0, G-790)', () => {
  it('el tipo de relación trae los roles que admite cada extremo; ausentes (servidor anterior), cualquier organización', () => {
    const kind = { code: 'AGENT_OF', name: 'Agente de', fromLabel: 'Agente', toLabel: 'Representada', isActive: true };
    expect(parseOrNull(parseRelationshipKind, { ...kind, fromRoleTypeCodes: ['SHIPPING_AGENT'], toRoleTypeCodes: [] })).toMatchObject({ fromRoleTypeCodes: ['SHIPPING_AGENT'], toRoleTypeCodes: [] });
    expect(parseOrNull(parseRelationshipKind, kind)).toMatchObject({ fromRoleTypeCodes: [], toRoleTypeCodes: [] });
    expect(parseOrNull(parseRelationshipKind, { ...kind, fromRoleTypeCodes: 'SHIPPING_AGENT' })).toBeNull();
  });

  it('los dos 422 se leen con su extensión: extremo, organización, tipo y roles exigidos', () => {
    const extension = { end: 'to', partyId: PARTY, kindCode: 'PARENT_OF', requiredRoleTypeCodes: ['INTERNAL_COMPANY'] };
    for (const code of ['party_relationship.role_required', 'party_relationship.role_not_current']) {
      expect(parseProblemDetails({ status: 422, code, title: 'x', ...extension })).toMatchObject({ status: 422, code, roleRule: extension });
    }
  });

  it('extensión ausente o rota: el problema se lee igual, sin ella (texto genérico)', () => {
    expect(parseProblemDetails({ status: 422, code: 'party_relationship.role_required', title: 'x' })?.roleRule).toBeUndefined();
    const broken = { status: 422, code: 'party_relationship.role_not_current', title: 'x', end: 'medio', partyId: PARTY, kindCode: 'K', requiredRoleTypeCodes: [] };
    expect(parseProblemDetails(broken)).toMatchObject({ code: 'party_relationship.role_not_current' });
    expect(parseProblemDetails(broken)?.roleRule).toBeUndefined();
  });

  it('un 409 con esos códigos no es del contrato: ambos son 422', () => {
    expect(parseProblemDetails({ status: 409, code: 'party_relationship.role_required', title: 'x' })).toBeNull();
  });
});

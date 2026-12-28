import type { PartyRoleType, RoleTypeImpactItem } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { draftFromRoleType } from './role-type-form.ts';
import { impactCsv, proposalKey, proposalOf, rulesChanged } from './role-type-impact.ts';

const TYPE: PartyRoleType = {
  code: 'CARRIER',
  name: 'Transportista',
  description: null,
  unEdifact3035Code: null,
  allowedPartyTypes: ['ORGANIZATION'],
  requiresFiscalIdentifier: false,
  allowsBusinessUnits: false,
  nature: 'STANDING',
  isActive: true,
  version: 1,
  createdAt: '2026-10-01T15:00:00.000+00:00',
  createdBy: 'carga-inicial',
  updatedAt: null,
  updatedBy: null,
};

describe('impacto de cambiar las reglas de un tipo de rol (C-18, G-604)', () => {
  it('solo cuentan los tipos de parte admitidos y la exigencia fiscal; nombre o descripción no afectan a nadie', () => {
    const draft = draftFromRoleType(TYPE);
    expect(rulesChanged(TYPE, draft)).toBe(false);
    expect(rulesChanged(TYPE, { ...draft, name: 'Otro nombre', description: 'x' })).toBe(false);
    expect(rulesChanged(TYPE, { ...draft, requiresFiscalIdentifier: true })).toBe(true);
    expect(rulesChanged(TYPE, { ...draft, person: true })).toBe(true);
    expect(rulesChanged(TYPE, { ...draft, organization: false, person: true })).toBe(true);
  });

  it('la propuesta lleva las reglas del borrador y la ventana pedida; su clave cambia con las reglas', () => {
    const draft = { ...draftFromRoleType(TYPE), person: true, requiresFiscalIdentifier: true };
    expect(proposalOf(draft, { limit: 1, cursor: null })).toEqual({ allowedPartyTypes: ['ORGANIZATION', 'PERSON'], requiresFiscalIdentifier: true, limit: 1, cursor: null });
    expect(proposalKey(draft)).not.toBe(proposalKey({ ...draft, requiresFiscalIdentifier: false }));
    expect(proposalKey(draft)).toBe(proposalKey({ ...draft, name: 'Otro' }));
  });

  it('el CSV lleva marca de orden de bytes, CRLF, comillas donde hace falta y neutraliza las fórmulas', () => {
    const items: RoleTypeImpactItem[] = [
      { partyId: 'a', code: 'ACME', legalName: 'ACME, "El Grande" S.A.', reasons: ['party_type_not_allowed', 'fiscal_identifier_missing'] },
      { partyId: 'b', code: '=CMD', legalName: '+Peligro', reasons: ['fiscal_identifier_missing'] },
    ];
    const csv = impactCsv(items);
    expect(csv.codePointAt(0)).toBe(0xfeff);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Código,Razón social,Motivo',
      'ACME,"ACME, ""El Grande"" S.A.",El tipo de socio de negocio ya no se admite; No tiene un identificador fiscal vigente',
      "'=CMD,'+Peligro,No tiene un identificador fiscal vigente",
      '',
    ]);
  });
});

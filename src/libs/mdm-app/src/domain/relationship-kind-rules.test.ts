import type { RelationshipKind } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { draftFromKind, isRoleRuleDraftDirty, needsImpactCheck, removedRoles, toRoleRulesInput, toggleRole, validateRoleRuleDraft } from './relationship-kind-rules.ts';

const AGENT_OF: RelationshipKind = {
  code: 'AGENT_OF',
  name: 'Agente de',
  fromLabel: 'Agente',
  toLabel: 'Representada',
  isActive: true,
  fromRoleTypeCodes: ['SHIPPING_AGENT', 'CUSTOMS_BROKER'],
  toRoleTypeCodes: [],
  fromRoleRequired: true,
  toRoleRequired: false,
  version: 3,
  updatedAt: null,
  updatedBy: null,
};

describe('regla de roles de un tipo de relación (P-MDM-07, 0.21.0)', () => {
  it('el borrador parte de la regla guardada, en orden, y marcar o desmarcar no repite ni desordena', () => {
    const draft = draftFromKind(AGENT_OF);
    expect(draft).toEqual({ from: ['CUSTOMS_BROKER', 'SHIPPING_AGENT'], to: [] });
    expect(isRoleRuleDraftDirty(AGENT_OF, draft)).toBe(false);
    const added = toggleRole(toggleRole(draft, 'from', 'FREIGHT_FORWARDER', true), 'from', 'FREIGHT_FORWARDER', true);
    expect(added.from).toEqual(['CUSTOMS_BROKER', 'FREIGHT_FORWARDER', 'SHIPPING_AGENT']);
    expect(isRoleRuleDraftDirty(AGENT_OF, added)).toBe(true);
    expect(toggleRole(added, 'from', 'FREIGHT_FORWARDER', false)).toEqual(draft);
  });

  it('el extremo que exige regla no puede quedar vacío; el otro sí', () => {
    expect(validateRoleRuleDraft(AGENT_OF, { from: [], to: [] })).toEqual({ from: 'required' });
    expect(validateRoleRuleDraft(AGENT_OF, { from: ['SHIPPING_AGENT'], to: [] })).toEqual({});
    expect(validateRoleRuleDraft({ ...AGENT_OF, toRoleRequired: true }, { from: ['SHIPPING_AGENT'], to: [] })).toEqual({ to: 'required' });
  });

  it('solo pide el contraste de relaciones vigentes si quita un rol de un extremo que sigue teniendo regla', () => {
    expect(needsImpactCheck(AGENT_OF, { from: ['CUSTOMS_BROKER', 'SHIPPING_AGENT', 'FREIGHT_FORWARDER'], to: ['CONSIGNEE'] })).toBe(false);
    expect(removedRoles(AGENT_OF, { from: ['CUSTOMS_BROKER'], to: [] })).toEqual({ from: ['SHIPPING_AGENT'], to: [] });
    expect(needsImpactCheck(AGENT_OF, { from: ['CUSTOMS_BROKER'], to: [] })).toBe(true);
    const group = { ...AGENT_OF, fromRoleRequired: false, toRoleTypeCodes: ['INTERNAL_COMPANY'] };
    expect(needsImpactCheck(group, { from: [], to: [] })).toBe(false);
  });

  it('el cuerpo de C-24 lleva los conjuntos completos, sin repetidos y en orden', () => {
    expect(toRoleRulesInput({ from: ['SHIPPING_AGENT', 'CUSTOMS_BROKER', 'SHIPPING_AGENT'], to: [] })).toEqual({
      fromRoleTypeCodes: ['CUSTOMS_BROKER', 'SHIPPING_AGENT'],
      toRoleTypeCodes: [],
    });
  });
});

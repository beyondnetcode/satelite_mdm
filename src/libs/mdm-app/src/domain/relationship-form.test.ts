import type { ExternalObjectKind, ExternalSystem, PartyRelationship, PartyRole, RelationshipKind } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { chooseSystem, emptyReferenceDraft, initialChoice, linkedCount, rechooseForTarget, selectableSystems, targetKind, toLinkRequest, unreconciledCount, validateReferenceDraft } from './reference-form.ts';
import { emptyRelationshipDraft, findLoadedRelationshipOverlap, requiredRoles, roleCheckDay, roleStandingOn, toStartRelationshipRequest, validateRelationshipDraft } from './relationship-form.ts';
import { compareRelationships, relationshipDisplayState, viewFrom } from './relationship-state.ts';

const TODAY = '2026-10-24';
const ME = { id: 'b0000000-0000-4000-8000-000000000001', code: 'ORG' };
const OTHER = 'b0000000-0000-4000-8000-000000000002';

function relationship(fields: Partial<PartyRelationship>): PartyRelationship {
  return {
    id: 'f0000000-0000-4000-8000-000000000001',
    fromPartyId: ME.id,
    toPartyId: OTHER,
    fromParty: { code: 'ORG', legalName: 'ORG S.A.' },
    toParty: { code: 'FILIAL', legalName: 'Filial S.A.C.' },
    kindCode: 'PARENT_OF',
    validFrom: '2024-01-01',
    validTo: null,
    isCurrent: true,
    status: 'Active',
    version: 1,
    createdAt: '2024-01-01T00:00:00Z',
    createdBy: 'x',
    updatedAt: null,
    updatedBy: null,
    ...fields,
  };
}

describe('relación: estado, sentido y borrador (US-MDM-011)', () => {
  it('estado derivado como el rol; terminada al final', () => {
    expect(relationshipDisplayState(relationship({}), TODAY)).toEqual({ kind: 'current' });
    expect(relationshipDisplayState(relationship({ isCurrent: false, validFrom: '2027-01-01' }), TODAY)).toEqual({ kind: 'future', startsOn: '2027-01-01' });
    expect(relationshipDisplayState(relationship({ isCurrent: false, validTo: '2025-01-01' }), TODAY)).toEqual({ kind: 'expired', endedOn: '2025-01-01' });
    expect(relationshipDisplayState(relationship({ status: 'Ended', validTo: '2025-01-01' }), TODAY)).toEqual({ kind: 'ended' });
    const sorted = [relationship({ status: 'Ended' }), relationship({})].toSorted(compareRelationships(TODAY));
    expect(sorted.map((item) => item.status)).toEqual(['Active', 'Ended']);
    expect(viewFrom(relationship({}), OTHER)).toEqual({ side: 'to', otherPartyId: ME.id });
  });

  it('el otro socio de negocio es obligatorio y distinto del actual (INV-PTY-12); «hasta» ≥ «desde»', () => {
    const draft = emptyRelationshipDraft(TODAY);
    expect(validateRelationshipDraft(draft, ME, TODAY)).toEqual({ kindCode: { kind: 'required' }, otherPartyId: { kind: 'required' } });
    expect(validateRelationshipDraft({ ...draft, kindCode: 'PARENT_OF', otherPartyId: ME.id }, ME, TODAY)).toEqual({ otherPartyId: { kind: 'same_party', code: 'ORG' } });
    expect(validateRelationshipDraft({ ...draft, kindCode: 'PARENT_OF', otherPartyId: OTHER, validTo: '2026-01-01' }, ME, TODAY)).toEqual({
      validTo: { kind: 'before', from: TODAY },
    });
  });

  it('el sentido decide origen y destino; el solape se busca del mismo tipo y sentido', () => {
    const draft = { ...emptyRelationshipDraft(TODAY), kindCode: 'PARENT_OF', otherPartyId: OTHER };
    expect(toStartRelationshipRequest(draft, ME.id)).toEqual({ fromPartyId: ME.id, toPartyId: OTHER, kindCode: 'PARENT_OF', validFrom: TODAY, validTo: null });
    expect(toStartRelationshipRequest({ ...draft, side: 'to', validFrom: '' }, ME.id)).toMatchObject({ fromPartyId: OTHER, toPartyId: ME.id, validFrom: null });
    const loaded = [relationship({})];
    expect(findLoadedRelationshipOverlap(draft, ME.id, loaded, TODAY)).toBe(loaded[0]);
    expect(findLoadedRelationshipOverlap({ ...draft, side: 'to' }, ME.id, loaded, TODAY)).toBeNull();
    expect(findLoadedRelationshipOverlap(draft, ME.id, [relationship({ status: 'Ended' })], TODAY)).toBeNull();
  });
});

describe('referencia externa: borrador (US-MDM-012, G-564)', () => {
  const entry = (code: string, isActive = true) => ({ code, name: `Nombre ${code}`, isActive, appliesTo: ['ESTABLISHMENT', 'PARTY', 'SERVICE'] as ExternalObjectKind[] });
  const onlyFor = (code: string, appliesTo: ExternalObjectKind[]) => ({ ...entry(code), appliesTo });
  const audit = { createdAt: '2026-10-28T15:00:00.000+00:00', createdBy: 'carga-inicial', updatedAt: null, updatedBy: null } as const;
  const ERP: ExternalSystem = { ...audit, id: null, code: 'ERP', name: 'ERP', description: null, origin: 'GROUP', acceptsReferences: true, instances: [entry('PROD'), entry('QAS', false)], objectTypes: [onlyFor('COMPANY', ['PARTY']), onlyFor('SITE_KEY', ['ESTABLISHMENT']), entry('BRANCH', false)], isActive: true, version: 1 };
  const WMS: ExternalSystem = { ...ERP, code: 'WMS', instances: [], objectTypes: [entry('SITE')] };
  const OFF: ExternalSystem = { ...ERP, code: 'OLD', isActive: false };
  const SYSTEMS = [ERP, WMS, OFF];

  it('vacío: sistema, tipo y clave son obligatorios; la instancia, solo si el sistema las declara', () => {
    expect(Object.keys(validateReferenceDraft(emptyReferenceDraft(), SYSTEMS))).toEqual(['systemCode', 'externalObjectType', 'externalKey']);
    const withErp = { ...emptyReferenceDraft(), systemCode: 'ERP', externalObjectType: 'COMPANY', externalKey: '1' };
    expect(Object.keys(validateReferenceDraft(withErp, SYSTEMS))).toEqual(['systemInstance']);
    expect(validateReferenceDraft({ ...withErp, systemCode: 'WMS', externalObjectType: 'SITE' }, SYSTEMS)).toEqual({});
  });

  it('el objeto decide el tipo; recorta la clave; la instancia vacía viaja como null', () => {
    const draft = { target: 'e1', systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'BRANCH', externalKey: ' 1 ' };
    expect(toLinkRequest(draft, ME.id)).toEqual({ systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'BRANCH', externalKey: '1', mdmObjectType: 'ESTABLISHMENT', mdmObjectId: 'e1' });
    expect(toLinkRequest({ ...draft, target: 'PARTY' }, ME.id)).toMatchObject({ mdmObjectType: 'PARTY', mdmObjectId: ME.id });
    expect(toLinkRequest({ ...draft, systemCode: 'WMS', systemInstance: '' }, ME.id)).toMatchObject({ systemInstance: null });
    expect(linkedCount([{ syncStatus: 'Linked' }, { syncStatus: 'Unlinked' }, { syncStatus: 'SyncFailed' }])).toBe(2);
  });

  it('elegir el sistema reinicia lo que depende de él y elige solo lo único activo', () => {
    expect(chooseSystem(SYSTEMS, 'ERP', 'PARTY')).toEqual({ systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'COMPANY' });
    expect(chooseSystem(SYSTEMS, 'ERP', 'ESTABLISHMENT')).toEqual({ systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'SITE_KEY' });
    expect(chooseSystem(SYSTEMS, 'ERP', 'SERVICE')).toEqual({ systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: '' });
    expect(chooseSystem(SYSTEMS, 'WMS', 'PARTY')).toEqual({ systemCode: 'WMS', systemInstance: '', externalObjectType: 'SITE' });
    expect(chooseSystem(SYSTEMS, 'NADA', 'PARTY')).toEqual({ systemCode: '', systemInstance: '', externalObjectType: '' });
  });

  it('se ofrecen solo los sistemas activos y la elección inicial usa el único que haya', () => {
    expect(selectableSystems(SYSTEMS).map((system) => system.code)).toEqual(['ERP', 'WMS']);
    expect(initialChoice(SYSTEMS, 'PARTY')).toEqual({ systemCode: '', systemInstance: '', externalObjectType: '' });
    expect(initialChoice([ERP, OFF], 'PARTY')).toEqual({ systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'COMPANY' });
  });

  it('decisión del propietario del 2026-11-05: se elige solo el único sistema activo que admite el objeto; con varios, ninguno', () => {
    const SITES: ExternalSystem = { ...WMS, code: 'SITES', objectTypes: [onlyFor('SITE', ['ESTABLISHMENT'])] };
    // El ERP es el único con un tipo para la organización, aunque haya otro sistema activo: llega elegido.
    expect(initialChoice([ERP, SITES], 'PARTY')).toEqual({ systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'COMPANY' });
    // Para una sede los dos admiten el objeto: no hay sistema por defecto y elegirlo es obligatorio.
    expect(initialChoice([ERP, SITES], 'ESTABLISHMENT')).toEqual({ systemCode: '', systemInstance: '', externalObjectType: '' });
    // Sin sistema elegido, cambiar de objeto aplica la misma regla al objeto nuevo.
    expect(rechooseForTarget([ERP, SITES], { systemCode: '', systemInstance: '', externalObjectType: '' }, 'PARTY')).toMatchObject({ systemCode: 'ERP' });
  });

  it('cambiar de objeto conserva el tipo si también le aplica, y lo reinicia (o elige el único) si no', () => {
    const onParty = { systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'COMPANY' };
    expect(rechooseForTarget(SYSTEMS, onParty, 'PARTY')).toEqual(onParty);
    expect(rechooseForTarget(SYSTEMS, onParty, 'ESTABLISHMENT')).toEqual({ ...onParty, externalObjectType: 'SITE_KEY' });
    expect(rechooseForTarget(SYSTEMS, onParty, 'SERVICE')).toEqual({ ...onParty, externalObjectType: '' });
    expect(targetKind('PARTY')).toBe('PARTY');
    expect(targetKind('e1')).toBe('ESTABLISHMENT');
  });

  it('cuenta las sin conciliar que siguen vinculadas', () => {
    expect(unreconciledCount([{ reconciled: true, syncStatus: 'Linked' }, { reconciled: false, syncStatus: 'PendingSync' }, { reconciled: false, syncStatus: 'Unlinked' }])).toBe(1);
  });
});

describe('roles que exige el tipo de relación (G-790)', () => {
  const kind: RelationshipKind = {
    code: 'AGENT_OF',
    name: 'Agente de',
    fromLabel: 'Agente',
    toLabel: 'Representada',
    isActive: true,
    fromRoleTypeCodes: ['SHIPPING_AGENT', 'CUSTOMS_BROKER'],
    toRoleTypeCodes: [],
    fromRoleRequired: true,
    toRoleRequired: false,
    version: 1,
    updatedAt: null,
    updatedBy: null,
  };
  const role = (fields: Partial<PartyRole>): PartyRole => ({
    roleId: 'a0000000-0000-4000-8000-000000000001',
    companyPartyId: null,
    companyParty: null,
    roleTypeCode: 'SHIPPING_AGENT',
    status: 'Active',
    validFrom: '2025-01-01',
    validTo: null,
    isCurrent: true,
    ...fields,
  });

  it('los roles exigidos se leen desde el socio de negocio de la ficha según su sentido', () => {
    expect(requiredRoles(kind, 'from')).toEqual({ current: ['SHIPPING_AGENT', 'CUSTOMS_BROKER'], other: [] });
    expect(requiredRoles(kind, 'to')).toEqual({ current: [], other: ['SHIPPING_AGENT', 'CUSTOMS_BROKER'] });
    expect(requiredRoles(undefined, 'from')).toEqual({ current: [], other: [] });
  });

  it('sin regla cualquier socio de negocio vale; sin el rol falta; con uno vigente en la fecha está bien', () => {
    expect(roleStandingOn([], [], TODAY)).toEqual({ kind: 'ok' });
    expect(roleStandingOn([role({ roleTypeCode: 'CARRIER' })], kind.fromRoleTypeCodes, TODAY)).toEqual({ kind: 'missing' });
    expect(roleStandingOn([role({ roleTypeCode: 'CUSTOMS_BROKER' })], kind.fromRoleTypeCodes, TODAY)).toEqual({ kind: 'ok' });
  });

  it('un rol admitido que no cubre la fecha de inicio indica por qué', () => {
    const lapse = (fields: Partial<PartyRole>) => {
      const standing = roleStandingOn([role(fields)], kind.fromRoleTypeCodes, TODAY);
      return standing.kind === 'not_current' ? standing.lapse : standing.kind;
    };
    expect(lapse({ status: 'Suspended' })).toBe('suspended');
    expect(lapse({ status: 'Terminated' })).toBe('terminated');
    expect(lapse({ validFrom: '2027-01-01' })).toBe('future');
    expect(lapse({ validTo: '2026-01-01' })).toBe('expired');
  });

  it('el rol se evalúa en la fecha de inicio, no hoy', () => {
    const futureRole = role({ validFrom: '2026-12-01' });
    expect(roleStandingOn([futureRole], kind.fromRoleTypeCodes, TODAY).kind).toBe('not_current');
    expect(roleStandingOn([futureRole], kind.fromRoleTypeCodes, '2026-12-15')).toEqual({ kind: 'ok' });
    expect(roleCheckDay({ validFrom: '' }, TODAY)).toBe(TODAY);
    expect(roleCheckDay({ validFrom: '2026-12-15' }, TODAY)).toBe('2026-12-15');
    expect(roleCheckDay({ validFrom: '2026-1' }, TODAY)).toBe(TODAY);
  });
});

import type { IdentifierScheme, Tenant } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { can } from './permissions.ts';
import { emptyTenantDraft, tenantCapabilities, tenantDataDraft, toChangeTenantRequest, toRegisterTenantRequest, validateTenantDraft, type TenantDraft } from './tenant-form.ts';

const RUC: IdentifierScheme = {
  createdAt: '2026-10-26T00:00:00.000+00:00',
  createdBy: 'carga-inicial',
  updatedAt: null,
  updatedBy: null,
  code: 'PE-RUC',
  countryCode: 'PE',
  name: 'Registro Único de Contribuyentes',
  issuingAuthority: 'SUNAT',
  pattern: '^[0-9]{11}$',
  minLength: 11,
  maxLength: 11,
  isFiscal: true,
  iso6523Icd: null,
  allowedPartyTypes: ['ORGANIZATION'],
  formatHint: null,
  example: null,
  isActive: true,
  version: 1,
};
const SCHEMES = [RUC];
const CREATING = { creating: true, schemes: SCHEMES };

function draft(changes: Partial<TenantDraft>): TenantDraft {
  return { ...emptyTenantDraft(), ...changes };
}

describe('Alta y datos propios del Tenant (API-MDM-001 1.0.0 T-02 y T-04)', () => {
  it('manual: exige código y nombre; el identificador es opcional, pero si se empieza se completa y se valida', () => {
    expect(validateTenantDraft(draft({}), CREATING)).toEqual({ code: { kind: 'required' }, name: { kind: 'required' } });
    expect(validateTenantDraft(draft({ code: 'X', name: 'X' }), CREATING)).toEqual({});
    expect(validateTenantDraft(draft({ code: 'X', name: 'X', identifierValue: '20600555660' }), CREATING)).toEqual({ schemeCode: { kind: 'required' } });
    expect(validateTenantDraft(draft({ code: 'X', name: 'X', schemeCode: 'PE-RUC', identifierValue: '20600555661' }), CREATING)).toEqual({ identifierValue: { kind: 'check_digit' } });
    expect(validateTenantDraft(draft({ code: 'X', name: 'X', schemeCode: 'PE-RUC' }), CREATING)).toEqual({ identifierValue: { kind: 'required' } });
  });

  it('vinculado: exige el socio de negocio y no pide nombre ni identificador', () => {
    expect(validateTenantDraft(draft({ origin: 'linked', code: 'X' }), CREATING)).toEqual({ partyId: { kind: 'required' } });
    const linked = draft({ origin: 'linked', code: ' acme ', name: 'ignorado', partyId: 'p1' });
    expect(toRegisterTenantRequest(linked, SCHEMES)).toEqual({ code: 'acme', name: null, partyId: 'p1', identifier: null });
  });

  it('el identificador lleva el país del tipo de documento y el valor normalizado; sin valor, se retira', () => {
    const manual = draft({ code: 'NUEVO', name: ' Nuevo ', schemeCode: 'PE-RUC', identifierValue: ' 20600555660 ' });
    expect(toRegisterTenantRequest(manual, SCHEMES)).toEqual({ code: 'NUEVO', name: 'Nuevo', partyId: null, identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20600555660' } });
    expect(toChangeTenantRequest({ ...manual, identifierValue: '' }, SCHEMES)).toEqual({ name: 'Nuevo', identifier: null });
    expect(tenantDataDraft({ name: 'UNILOG', identifier: null })).toMatchObject({ name: 'UNILOG', schemeCode: '', identifierValue: '' });
  });

  it('T-04 no valida el código: es inmutable', () => {
    expect(validateTenantDraft(draft({ name: 'X' }), { creating: false, schemes: SCHEMES })).toEqual({});
  });

  it('capacidades: el vinculado no edita datos ni sedes; con propuesta se decide antes; archivado es solo lectura', () => {
    const organization: Tenant['organization'] = { partyId: 'p', code: 'U', legalName: 'U', tradeName: null, status: 'Active', primaryIdentifier: null };
    expect(tenantCapabilities({ status: 'Active', organization: null, branchProposal: null })).toMatchObject({ editData: true, link: true, unlink: false, openBranch: true });
    expect(tenantCapabilities({ status: 'Active', organization, branchProposal: null })).toMatchObject({ editData: false, link: false, unlink: true, maintainBranches: false });
    expect(tenantCapabilities({ status: 'Active', organization, branchProposal: { proposedAt: 'x', proposedBy: 'y' } })).toMatchObject({ unlink: false, decideProposal: true });
    expect(tenantCapabilities({ status: 'Suspended', organization: null, branchProposal: null })).toMatchObject({ openBranch: false, maintainBranches: true, activate: true, suspend: false });
    expect(Object.values(tenantCapabilities({ status: 'Archived', organization: null, branchProposal: null })).some(Boolean)).toBe(false);
  });

  it('tenant.maintain es del responsable de MDM (carmen.rios); la analista y los demás solo consultan', () => {
    expect(can('RESPONSABLE_MDM', 'tenant.maintain')).toBe(true);
    expect(can('ANALISTA_DATOS_MAESTROS', 'tenant.maintain')).toBe(false);
    expect(can('CONSULTOR', 'tenant.maintain')).toBe(false);
  });
});

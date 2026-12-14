import {
  TENANT_CODE_MAX,
  TENANT_NAME_MAX,
  normalizeIdentifierValue,
  type ChangeTenantRequest,
  type IdentifierScheme,
  type RegisterTenantRequest,
  type Tenant,
  type TenantIdentifierInput,
} from '@mdm/contracts';
import { checkIdentifierValue, checkText, type FieldIssue } from './field-rules.ts';

/*
 * Alta y datos propios del Tenant (API-MDM-001 1.0.0 T-02 y T-04; ADR-0270 D3): un Tenant nace **manual** (nombre y,
 * opcional, el identificador de un tipo de documento del catálogo) o **vinculado** a una organización existente (sin
 * nombre ni identificador: los pone la organización). El código es inmutable y no se reutiliza. Reglas que la interfaz
 * anticipa; el servidor decide igual.
 */

export type TenantOrigin = 'manual' | 'linked';

export interface TenantDraft {
  readonly origin: TenantOrigin;
  readonly code: string;
  readonly name: string;
  /** Tipo de documento (esquema del catálogo C-01) del identificador propio; vacío, sin identificador. */
  readonly schemeCode: string;
  readonly identifierValue: string;
  /** Organización elegida en el buscador (vinculado). */
  readonly partyId: string | null;
}

export const TENANT_DRAFT_FIELDS = ['code', 'name', 'schemeCode', 'identifierValue', 'partyId'] as const;
export type TenantDraftField = (typeof TENANT_DRAFT_FIELDS)[number];
export type TenantDraftIssues = Partial<Record<TenantDraftField, FieldIssue>>;

export function emptyTenantDraft(): TenantDraft {
  return { origin: 'manual', code: '', name: '', schemeCode: '', identifierValue: '', partyId: null };
}

/** Los datos propios de un Tenant manual, para editarlos (T-04). */
export function tenantDataDraft(tenant: Pick<Tenant, 'name' | 'identifier'>): TenantDraft {
  return {
    ...emptyTenantDraft(),
    name: tenant.name,
    schemeCode: tenant.identifier?.schemeCode ?? '',
    identifierValue: tenant.identifier?.value ?? '',
  };
}

export interface TenantDraftRules {
  /** Alta (T-02): el código y el origen se eligen; en T-04, no. */
  readonly creating: boolean;
  /** Tipos de documento activos para organizaciones (C-01). */
  readonly schemes: readonly IdentifierScheme[];
}

function identifierIssues(draft: TenantDraft, schemes: readonly IdentifierScheme[]): TenantDraftIssues {
  const hasScheme = draft.schemeCode !== '';
  const hasValue = draft.identifierValue.trim() !== '';
  if (!hasScheme && !hasValue) return {};
  if (!hasScheme) return { schemeCode: { kind: 'required' } };
  const value = checkText(draft.identifierValue, { required: true, max: 50 }) ?? checkIdentifierValue(draft.identifierValue, schemes.find((scheme) => scheme.code === draft.schemeCode));
  return value === null ? {} : { identifierValue: value };
}

/** Problemas del borrador, por campo. Sin problemas, objeto vacío. */
export function validateTenantDraft(draft: TenantDraft, rules: TenantDraftRules): TenantDraftIssues {
  const issues: Record<string, FieldIssue> = {};
  if (rules.creating) {
    const code = checkText(draft.code, { required: true, max: TENANT_CODE_MAX });
    if (code !== null) issues.code = code;
  }
  if (rules.creating && draft.origin === 'linked') {
    if (draft.partyId === null) issues.partyId = { kind: 'required' };
    return issues;
  }
  const name = checkText(draft.name, { required: true, max: TENANT_NAME_MAX });
  if (name !== null) issues.name = name;
  return { ...issues, ...identifierIssues(draft, rules.schemes) };
}

function identifierOf(draft: TenantDraft, schemes: readonly IdentifierScheme[]): TenantIdentifierInput | null {
  const scheme = schemes.find((item) => item.code === draft.schemeCode);
  if (scheme === undefined || draft.identifierValue.trim() === '') return null;
  return { countryCode: scheme.countryCode, schemeCode: scheme.code, value: normalizeIdentifierValue(draft.identifierValue) };
}

/** T-02: manual con nombre e identificador opcional, o vinculado solo con la organización. */
export function toRegisterTenantRequest(draft: TenantDraft, schemes: readonly IdentifierScheme[]): RegisterTenantRequest {
  const code = draft.code.trim();
  if (draft.origin === 'linked') return { code, name: null, partyId: draft.partyId, identifier: null };
  return { code, name: draft.name.trim(), partyId: null, identifier: identifierOf(draft, schemes) };
}

/** T-04: reemplazo completo; sin identificador, se retira. */
export function toChangeTenantRequest(draft: TenantDraft, schemes: readonly IdentifierScheme[]): ChangeTenantRequest {
  return { name: draft.name.trim(), identifier: identifierOf(draft, schemes) };
}

export function isTenantDraftDirty(initial: TenantDraft, draft: TenantDraft): boolean {
  return TENANT_DRAFT_FIELDS.some((field) => initial[field] !== draft[field]) || initial.origin !== draft.origin;
}

/** Lo que la ficha permite según el estado y el origen (D3, D4); el servidor decide igual. */
export interface TenantCapabilities {
  /** Datos propios (T-04): solo el manual y no archivado. */
  readonly editData: boolean;
  readonly link: boolean;
  readonly unlink: boolean;
  readonly decideProposal: boolean;
  readonly suspend: boolean;
  readonly activate: boolean;
  readonly archive: boolean;
  /** Sedes propias: solo el manual sin propuesta y no archivado; abrir exige además `Active`. */
  readonly maintainBranches: boolean;
  readonly openBranch: boolean;
}

export function tenantCapabilities(tenant: Pick<Tenant, 'status' | 'organization' | 'branchProposal'>): TenantCapabilities {
  const writable = tenant.status !== 'Archived';
  const linked = tenant.organization !== null;
  const pending = tenant.branchProposal !== null;
  const ownBranches = writable && !linked && !pending;
  return {
    editData: writable && !linked,
    link: writable && !linked,
    unlink: writable && linked && !pending,
    decideProposal: writable && pending,
    suspend: tenant.status === 'Active',
    activate: tenant.status === 'Suspended',
    archive: writable,
    maintainBranches: ownBranches,
    openBranch: ownBranches && tenant.status === 'Active',
  };
}

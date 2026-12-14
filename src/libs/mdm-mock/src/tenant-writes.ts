import {
  TENANT_STATUSES,
  TENANT_CODE_MAX,
  TENANT_NAME_MAX,
  isTerminalPartyStatus,
  normalizeCode,
  normalizeIdentifierValue,
  type ChangeTenantRequest,
  type CreatedResponse,
  type EstablishmentInput,
  type LinkTenantOrganizationRequest,
  type OpenEstablishmentRequest,
  type RegisterTenantRequest,
  type Tenant,
  type TenantBranch,
  type TenantIdentifier,
  type TenantPage,
  type TenantQuery,
  type TenantSummary,
  type WriteResult,
} from '@mdm/contracts';
import { addressGeoPlace, resolveAddress, type AddressRecord } from './address-places.ts';
import { found, requireCountry, requireText, type MockContext } from './context.ts';
import { checkInput, checkKind, stored } from './establishment-writes.ts';
import { conflict, invalid, notFound, preconditionFailed, unprocessable } from './errors.ts';
import { checkIdentifierValue } from './identifier-rules.ts';
import { hasText, requireAnyFilter } from './listing-rules.ts';
import { foldText } from './queries.ts';
import type { EstablishmentRecord, PartyRecord, TenantRecord } from './store.ts';
import { currentPrimary } from './views.ts';

/*
 * Tenant y sus sedes en el mock (ADR-0270 1.1.0 D2 a D4, DP-TEN-02 b), con las reglas y el orden del agregado `Tenant` de
 * `mdm-api`: forma (`400`) → existencia (`404`) → versión (`412`) → catálogo o regla sin estado (`422`) → estado (`409`).
 * Con organización vinculada y sin propuesta, el nombre, el identificador y las sedes publicados son los de la Party; las
 * sedes propias solo se gestionan en el Tenant manual.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Filtros de T-01 (ADR-0283 D2): sin ninguno, `422` `validation.filter_required`. */
export const TENANT_FILTERS = ['search', 'status', 'partyId', 'parentTenantId', 'linked'] as const;

// --- Lectura ---

function organizationOf(context: MockContext, tenant: TenantRecord): PartyRecord | null {
  return tenant.partyId === null ? null : (context.store.parties.get(tenant.partyId) ?? null);
}

function isOrganizationSource(tenant: TenantRecord): boolean {
  return tenant.partyId !== null && tenant.branchProposalAt === null;
}

function toBranch(context: MockContext, branch: EstablishmentRecord): TenantBranch {
  const { address } = branch;
  return { ...branch, address: { ...address, geoPlace: addressGeoPlace(context.store.geoPlaces, address.geoPlaceId) } };
}

function resolvedName(tenant: TenantRecord, organization: PartyRecord | null): string {
  return organization === null ? (tenant.name ?? tenant.code) : organization.legalName;
}

function primaryOf(context: MockContext, organization: PartyRecord): TenantIdentifier | null {
  const primary = currentPrimary(organization, context.clock.today());
  return primary === undefined ? null : { countryCode: primary.countryCode, schemeCode: primary.schemeCode, value: primary.value };
}

function resolvedIdentifier(context: MockContext, tenant: TenantRecord, organization: PartyRecord | null): TenantIdentifier | null {
  if (organization === null) return tenant.identifier === null ? null : { ...tenant.identifier };
  return primaryOf(context, organization);
}

function parentOf(context: MockContext, tenant: TenantRecord): Tenant['parent'] {
  const parent = tenant.parentTenantId === null ? undefined : context.store.tenants.get(tenant.parentTenantId);
  return parent === undefined ? null : { id: parent.id, code: parent.code, name: resolvedName(parent, organizationOf(context, parent)), status: parent.status };
}

/** T-03: la ficha con el nombre, el identificador y las sedes resueltos (D3, D4). */
export function toTenant(context: MockContext, tenant: TenantRecord): Tenant {
  const organization = organizationOf(context, tenant);
  const fromOrganization = isOrganizationSource(tenant) && organization !== null;
  const branches = fromOrganization ? organization.establishments : tenant.branches;
  return {
    id: tenant.id,
    code: tenant.code,
    name: resolvedName(tenant, organization),
    status: tenant.status,
    version: tenant.version,
    identifier: resolvedIdentifier(context, tenant, organization),
    organization:
      organization === null
        ? null
        : {
            partyId: organization.id,
            code: organization.code,
            legalName: organization.legalName,
            tradeName: organization.tradeName,
            status: organization.status,
            primaryIdentifier: primaryOf(context, organization),
          },
    branchSource: fromOrganization ? 'Organization' : 'Own',
    branchProposal: tenant.branchProposalAt === null ? null : { proposedAt: tenant.branchProposalAt, proposedBy: tenant.branchProposalBy ?? '' },
    parent: parentOf(context, tenant),
    branches: branches.map((branch) => toBranch(context, branch)),
    createdAt: tenant.createdAt,
    createdBy: tenant.createdBy,
    updatedAt: tenant.updatedAt,
    updatedBy: tenant.updatedBy,
  };
}

function findTenant(context: MockContext, tenantId: string): TenantRecord {
  return context.store.tenants.get(tenantId) ?? notFound();
}

export function getTenant(context: MockContext, tenantId: string): Tenant {
  return toTenant(context, findTenant(context, tenantId));
}

function toSummary(context: MockContext, tenant: TenantRecord): TenantSummary {
  const organization = organizationOf(context, tenant);
  return {
    id: tenant.id,
    code: tenant.code,
    name: resolvedName(tenant, organization),
    status: tenant.status,
    version: tenant.version,
    identifier: resolvedIdentifier(context, tenant, organization),
    partyId: tenant.partyId,
    organizationCode: organization?.code ?? null,
    parentTenantId: tenant.parentTenantId,
    branchSource: isOrganizationSource(tenant) ? 'Organization' : 'Own',
    branchProposalPending: tenant.branchProposalAt !== null,
    updatedAt: tenant.updatedAt,
  };
}

const CURSOR = /^c[0-9]{1,6}$/;

/** Tope de `limit` de T-01 (API-MDM-001 1.0.0 §1.1). */
const TENANT_LIMIT_MAX = 200;

/** Forma (`400`) y filtro mínimo (`422`) de T-01, también con el maestro vacío. */
export function checkTenantListing(query: TenantQuery): void {
  if (query.search !== null && query.search.trim().length > 200) invalid('search', 'validation.search_too_long');
  if (query.status !== null && !(TENANT_STATUSES as readonly string[]).includes(query.status)) invalid('status', 'validation.status_invalid');
  if (query.cursor !== null && !CURSOR.test(query.cursor)) invalid('cursor', 'validation.cursor_invalid');
  requireAnyFilter(TENANT_FILTERS, [hasText(query.search), query.status !== null, query.linked !== null]);
  // §1.1: `limit` de 1 a 200; fuera de rango, 422 con el máximo.
  if (!Number.isInteger(query.limit) || query.limit < 1 || query.limit > TENANT_LIMIT_MAX) unprocessable('validation.limit_out_of_range');
}

/**
 * T-01 por cursor: código o nombre publicado que contienen el texto (sin tildes ni mayúsculas), por código y luego id. Sin
 * `status`, todos menos los archivados. El cursor del mock es el desplazamiento: opaco para el cliente.
 */
export function listTenants(context: MockContext, query: TenantQuery): TenantPage {
  checkTenantListing(query);
  const term = foldText(query.search?.trim() ?? '');
  const rows = [...context.store.tenants.values()]
    .map((tenant) => toSummary(context, tenant))
    .filter((tenant) => (query.status === null ? tenant.status !== 'Archived' : tenant.status === query.status))
    .filter((tenant) => query.linked === null || (tenant.partyId !== null) === query.linked)
    .filter((tenant) => term === '' || foldText(`${tenant.code} ${tenant.name}`).includes(term))
    .toSorted((a, b) => a.code.localeCompare(b.code, 'es') || a.id.localeCompare(b.id));
  const offset = query.cursor === null ? 0 : Number(query.cursor.slice(1));
  const next = offset + query.limit;
  return { items: rows.slice(offset, next), nextCursor: next < rows.length ? `c${String(next)}` : null, hasMore: next < rows.length };
}

// --- Reglas compartidas ---

/** D3: la Party existe y es organización (`422`), y no está archivada ni fusionada (`409`). */
function linkableOrganization(context: MockContext, partyId: string): PartyRecord {
  const party = context.store.parties.get(partyId);
  if (party === undefined) return unprocessable('tenant.party_not_found');
  if (party.type !== 'ORGANIZATION') return unprocessable('tenant.party_not_organization');
  if (isTerminalPartyStatus(party.status)) conflict('tenant.party_not_linkable');
  return party;
}

/** D3: una Party es como mucho un Tenant. */
function assertPartyFree(context: MockContext, partyId: string, exceptTenantId: string | null): void {
  const taken = [...context.store.tenants.values()].some((tenant) => tenant.id !== exceptTenantId && tenant.partyId === partyId);
  if (taken) conflict('tenant.party_already_linked');
}

/** Un Tenant archivado no se modifica. */
function assertWritable(tenant: TenantRecord): void {
  if (tenant.status === 'Archived') conflict('tenant.archived');
}

/** Abrir o reactivar sedes exige el Tenant `Active`. */
function assertActive(tenant: TenantRecord): void {
  assertWritable(tenant);
  if (tenant.status !== 'Active') conflict('tenant.not_active');
}

/** D4: las sedes propias se gestionan solo en el Tenant manual y sin propuesta pendiente. */
function assertOwnBranches(tenant: TenantRecord): void {
  if (tenant.branchProposalAt !== null) conflict('tenant.branch_proposal_pending');
  if (tenant.partyId !== null) conflict('tenant.branches_from_organization');
}

function assertPrincipalFree(tenant: TenantRecord, exceptId: string | null): void {
  const taken = tenant.branches.some((branch) => branch.id !== exceptId && branch.isPrincipal && branch.isActive && !branch.isClosed);
  if (taken) conflict('tenant.branch.principal_exists');
}

function branchOf(tenant: TenantRecord, branchId: string): EstablishmentRecord {
  return found(tenant.branches.find((branch) => branch.id === branchId));
}

interface TenantWrite<T> {
  /** `404` del subrecurso (la sede de la ruta). */
  readonly locate?: (tenant: TenantRecord) => void;
  /** `422`: catálogo o regla sin estado. */
  readonly validate?: (tenant: TenantRecord) => void;
  /** `409` y la mutación. */
  readonly apply: (tenant: TenantRecord) => T;
}

/** Escritura sobre el agregado: `404` → `412` → `422` → `409`; con éxito sube la versión y sella la auditoría. */
function writeTenant<T>(context: MockContext, tenantId: string, ifMatch: number, write: TenantWrite<T>): { readonly value: T } & WriteResult {
  const tenant = findTenant(context, tenantId);
  write.locate?.(tenant);
  if (tenant.version !== ifMatch) preconditionFailed();
  write.validate?.(tenant);
  const value = write.apply(tenant);
  tenant.version += 1;
  tenant.updatedAt = context.clock.now();
  tenant.updatedBy = context.actor;
  return { value, version: tenant.version };
}

function requirePartyId(value: unknown): string {
  return typeof value === 'string' && UUID.test(value) ? value : invalid('partyId', 'validation.party_id_invalid');
}

// --- Alta (T-02) ---

function shapeIdentifier(input: NonNullable<RegisterTenantRequest['identifier']>): TenantIdentifier {
  const countryCode = requireCountry('identifier.countryCode', input.countryCode);
  const schemeCode = requireText('identifier.schemeCode', input.schemeCode, 50, 'scheme_code');
  const value = normalizeIdentifierValue(requireText('identifier.value', input.value, 50, 'identifier_value'));
  return { countryCode, schemeCode, value };
}

/** T-02: manual (nombre e identificador opcional) o vinculado (`partyId`; ni nombre ni identificador). Sin `If-Match`. */
export function registerTenant(context: MockContext, request: RegisterTenantRequest): CreatedResponse {
  const code = normalizeCode(requireText('code', request.code, TENANT_CODE_MAX, 'code'));
  let name: string | null = null;
  let identifier: TenantIdentifier | null = null;
  let partyId: string | null = null;
  if (request.partyId === null) {
    name = requireText('name', request.name ?? '', TENANT_NAME_MAX, 'name');
    identifier = request.identifier === null ? null : shapeIdentifier(request.identifier);
  } else {
    partyId = requirePartyId(request.partyId);
    if (request.name !== null) invalid('name', 'validation.tenant_name_with_party');
    if (request.identifier !== null) invalid('identifier', 'validation.tenant_identifier_with_party');
  }
  if (identifier !== null) checkIdentifierValue(context.store, { ...identifier, validFrom: context.clock.today() }, 'ORGANIZATION');
  if (partyId !== null) linkableOrganization(context, partyId);
  if ([...context.store.tenants.values()].some((tenant) => tenant.code === code)) conflict('tenant.code_not_unique');
  if (partyId !== null) assertPartyFree(context, partyId, null);
  const id = context.store.newId();
  context.store.tenants.set(id, {
    id,
    code,
    name,
    identifier,
    partyId,
    parentTenantId: null,
    status: 'Active',
    branchProposalAt: null,
    branchProposalBy: null,
    version: 1,
    branches: [],
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
  return { id, version: 1 };
}

/**
 * T-04 (D3): reemplaza el nombre y el identificador PROPIOS del Tenant manual; sin identificador, se retira. Con
 * organización vinculada o propuesta pendiente, `409` `tenant.data_from_organization`. Sin cambios no sube la versión.
 */
export function changeTenant(context: MockContext, tenantId: string, request: ChangeTenantRequest, ifMatch: number): WriteResult {
  const name = requireText('name', request.name, TENANT_NAME_MAX, 'name');
  const identifier = request.identifier === null ? null : shapeIdentifier(request.identifier);
  const tenant = findTenant(context, tenantId);
  if (tenant.version !== ifMatch) preconditionFailed();
  if (identifier !== null) checkIdentifierValue(context.store, { ...identifier, validFrom: context.clock.today() }, 'ORGANIZATION');
  assertWritable(tenant);
  if (tenant.partyId !== null) conflict('tenant.data_from_organization');
  const same = (a: TenantIdentifier | null, b: TenantIdentifier | null) =>
    a === b || (a !== null && b !== null && a.countryCode === b.countryCode && a.schemeCode === b.schemeCode && a.value === b.value);
  if (tenant.name === name && same(tenant.identifier, identifier)) return { version: tenant.version };
  return writeTenant(context, tenantId, ifMatch, {
    apply: (current) => {
      current.name = name;
      current.identifier = identifier;
    },
  });
}

// --- Organización (T-08 a T-11) ---

/** T-08: con sedes propias abiertas queda la propuesta pendiente (DP-TEN-02 b); si no, rigen los establecimientos. */
export function linkTenantOrganization(context: MockContext, tenantId: string, request: LinkTenantOrganizationRequest, ifMatch: number): WriteResult {
  const partyId = requirePartyId(request.partyId);
  return writeTenant(context, tenantId, ifMatch, {
    validate: () => {
      const party = context.store.parties.get(partyId);
      if (party === undefined) unprocessable('tenant.party_not_found');
      if (party.type !== 'ORGANIZATION') unprocessable('tenant.party_not_organization');
    },
    apply: (tenant) => {
      linkableOrganization(context, partyId);
      assertWritable(tenant);
      if (tenant.partyId !== null) conflict('tenant.already_linked');
      assertPartyFree(context, partyId, tenant.id);
      const pending = tenant.branches.some((branch) => !branch.isClosed);
      tenant.partyId = partyId;
      tenant.branchProposalAt = pending ? context.clock.now() : null;
      tenant.branchProposalBy = pending ? context.actor : null;
    },
  });
}

/**
 * T-09 (D4): cada establecimiento pasa a ser sede propia con su `Guid` y su código; si ya existía (vinculación anterior a
 * la misma organización), se actualiza. Un código ocupado por otra sede propia es `409` y no cambia nada.
 */
export function unlinkTenantOrganization(context: MockContext, tenantId: string, ifMatch: number): WriteResult {
  return writeTenant(context, tenantId, ifMatch, {
    apply: (tenant) => {
      assertWritable(tenant);
      if (tenant.partyId === null) conflict('tenant.not_linked');
      if (tenant.branchProposalAt !== null) conflict('tenant.branch_proposal_pending');
      const organization = found(organizationOf(context, tenant) ?? undefined);
      const clash = organization.establishments.some((item) => tenant.branches.some((branch) => branch.id !== item.id && branch.code === item.code));
      if (clash) conflict('tenant.branch.code_conflict');
      for (const item of organization.establishments) {
        const copy = { ...item, address: { ...item.address } };
        const index = tenant.branches.findIndex((branch) => branch.id === item.id);
        if (index === -1) tenant.branches.push(copy);
        else tenant.branches[index] = copy;
      }
      const primary = currentPrimary(organization, context.clock.today());
      if (primary !== undefined) tenant.identifier = { countryCode: primary.countryCode, schemeCode: primary.schemeCode, value: primary.value };
      tenant.name = organization.legalName;
      tenant.partyId = null;
    },
  });
}

function assertProposal(tenant: TenantRecord): void {
  assertWritable(tenant);
  if (tenant.branchProposalAt === null) conflict('tenant.no_branch_proposal');
}

/** T-10: rigen los establecimientos; las sedes propias abiertas se cierran (su código queda ocupado). */
export function confirmTenantBranchProposal(context: MockContext, tenantId: string, ifMatch: number): WriteResult {
  return writeTenant(context, tenantId, ifMatch, {
    apply: (tenant) => {
      assertProposal(tenant);
      for (const branch of tenant.branches.filter((item) => !item.isClosed)) {
        Object.assign(branch, { isClosed: true, isActive: false, closedAt: context.clock.now(), closedBy: context.actor });
      }
      tenant.branchProposalAt = null;
      tenant.branchProposalBy = null;
    },
  });
}

/** T-11: se deshace la vinculación; el Tenant vuelve a ser manual con sus sedes intactas. */
export function rejectTenantBranchProposal(context: MockContext, tenantId: string, ifMatch: number): WriteResult {
  return writeTenant(context, tenantId, ifMatch, {
    apply: (tenant) => {
      assertProposal(tenant);
      tenant.partyId = null;
      tenant.branchProposalAt = null;
      tenant.branchProposalBy = null;
    },
  });
}

// --- Estado (T-05 a T-07) ---

export function setTenantActive(context: MockContext, tenantId: string, ifMatch: number, active: boolean): WriteResult {
  return writeTenant(context, tenantId, ifMatch, {
    apply: (tenant) => {
      assertWritable(tenant);
      const target = active ? 'Active' : 'Suspended';
      if (tenant.status === target) conflict(active ? 'tenant.already_active' : 'tenant.already_suspended');
      tenant.status = target;
    },
  });
}

/** T-07: archiva (terminal). El código y la organización vinculada quedan ocupados. */
export function archiveTenant(context: MockContext, tenantId: string, ifMatch: number): WriteResult {
  return writeTenant(context, tenantId, ifMatch, {
    apply: (tenant) => {
      assertWritable(tenant);
      tenant.status = 'Archived';
    },
  });
}

// --- Sedes propias (T-14, T-16 a T-19) ---

/** T-14: Tenant activo y manual, código libre (también entre las cerradas) y un solo principal activo. */
export function openTenantBranch(context: MockContext, tenantId: string, request: OpenEstablishmentRequest, ifMatch: number): CreatedResponse {
  const code = normalizeCode(requireText('code', request.code, 100, 'code'));
  const input = checkInput(request);
  const id = context.store.newId();
  let address: AddressRecord | null = null;
  const { version } = writeTenant(context, tenantId, ifMatch, {
    validate: () => {
      checkKind(input.kindCode, null);
      address = resolveAddress(context, input.address, { creating: true, current: null });
    },
    apply: (tenant) => {
      assertActive(tenant);
      assertOwnBranches(tenant);
      if (tenant.branches.some((branch) => branch.code === code)) conflict('tenant.branch.code_not_unique');
      if (input.isPrincipal) assertPrincipalFree(tenant, null);
      const { kindCode, name, taxEstablishmentCode, isPrincipal } = input;
      tenant.branches.push({ id, code, kindCode, name, taxEstablishmentCode, isPrincipal, address: stored(address), isActive: true, isClosed: false, closedAt: null, closedBy: null });
    },
  });
  return { id, version };
}

/** T-16: lo editable de una sede propia; el código no. Se admite con el Tenant suspendido. */
export function changeTenantBranch(context: MockContext, target: { readonly tenantId: string; readonly branchId: string }, request: EstablishmentInput, ifMatch: number): WriteResult {
  const input = checkInput(request);
  let address: AddressRecord | null = null;
  return writeTenant(context, target.tenantId, ifMatch, {
    // Con organización vinculada la sede de la ruta puede ser un establecimiento: no es 404, sino el 409 que lo explica.
    locate: (tenant) => (tenant.partyId === null ? branchOf(tenant, target.branchId) : undefined),
    validate: (tenant) => {
      assertOwnBranches(tenant);
      const branch = branchOf(tenant, target.branchId);
      checkKind(input.kindCode, branch.kindCode);
      address = resolveAddress(context, input.address, { creating: false, current: branch.address });
    },
    apply: (tenant) => {
      assertOwnBranches(tenant);
      const branch = branchOf(tenant, target.branchId);
      assertWritable(tenant);
      if (branch.isClosed) conflict('tenant.branch.closed');
      if (input.isPrincipal && branch.isActive) assertPrincipalFree(tenant, branch.id);
      const { kindCode, name, taxEstablishmentCode, isPrincipal } = input;
      Object.assign(branch, { kindCode, name, taxEstablishmentCode, isPrincipal, address: stored(address) });
    },
  });
}

/** T-17 (reversible) y T-18 (exige el Tenant `Active` y no puede dejar dos principales activas). */
export function setTenantBranchActive(context: MockContext, target: { readonly tenantId: string; readonly branchId: string }, ifMatch: number, active: boolean): WriteResult {
  return writeTenant(context, target.tenantId, ifMatch, {
    // Con organización vinculada la sede de la ruta puede ser un establecimiento: no es 404, sino el 409 que lo explica.
    locate: (tenant) => (tenant.partyId === null ? branchOf(tenant, target.branchId) : undefined),
    apply: (tenant) => {
      assertOwnBranches(tenant);
      const branch = branchOf(tenant, target.branchId);
      if (active) assertActive(tenant);
      else assertWritable(tenant);
      if (branch.isClosed) conflict('tenant.branch.closed');
      if (branch.isActive === active) conflict(active ? 'tenant.branch.already_active' : 'tenant.branch.already_inactive');
      if (active && branch.isPrincipal) assertPrincipalFree(tenant, branch.id);
      branch.isActive = active;
    },
  });
}

/** T-19: cierra (terminal); el código queda ocupado. Se admite con el Tenant suspendido. */
export function closeTenantBranch(context: MockContext, target: { readonly tenantId: string; readonly branchId: string }, ifMatch: number): WriteResult {
  return writeTenant(context, target.tenantId, ifMatch, {
    // Con organización vinculada la sede de la ruta puede ser un establecimiento: no es 404, sino el 409 que lo explica.
    locate: (tenant) => (tenant.partyId === null ? branchOf(tenant, target.branchId) : undefined),
    apply: (tenant) => {
      assertOwnBranches(tenant);
      const branch = branchOf(tenant, target.branchId);
      assertWritable(tenant);
      if (branch.isClosed) conflict('tenant.branch.closed');
      Object.assign(branch, { isClosed: true, isActive: false, closedAt: context.clock.now(), closedBy: context.actor });
    },
  });
}

import type { CreatedResponse, ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import type { CursorPage } from './geo-imports.ts';
import { absentAs, absentAsNull, array, boolean, instant, integer, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { actor, catalogCode, countryCode, parseAddressGeoPlace, partyCode, type Address, type Audit, type Establishment } from './party.ts';
import type { EstablishmentInput, OpenEstablishmentRequest } from './requests.ts';
import { PARTY_STATUSES, type PartyStatus } from './vocabulary.ts';

/**
 * Tenant y sus sedes (API-MDM-001 1.0.0, T-01 a T-19; ADR-0270 1.1.0, D-078): MDM es la única fuente del Tenant. Puede
 * estar **vinculado** a una organización (Party `ORGANIZATION`; entonces nombre, identificador y sedes se leen de ella y
 * las sedes son sus establecimientos, de solo lectura aquí) o ser **manual** (nombre, identificador y sedes propias).
 * Vincular un Tenant con sedes propias abiertas deja una **propuesta de sedes** pendiente (DP-TEN-02 b) que se confirma
 * o se rechaza; al desvincular, los establecimientos pasan a ser sedes propias con su `Guid` y su código (D4). Toda
 * escritura sobre un Tenant existente lleva su versión en `If-Match`, también la de una sede (su `ETag` es el del Tenant).
 * NO es superficie de consumidores: UMS y SIL reciben el Tenant por `mdm.tenant.state`.
 */

/** Vocabulario propio del Tenant, alineado con el `TenantStatus` de UMS (no es el de la Party). `Archived` es terminal. */
export const TENANT_STATUSES = ['Active', 'Suspended', 'Archived'] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

/** De dónde salen hoy las sedes publicadas (D4): las propias o los establecimientos de la organización. */
export const TENANT_BRANCH_SOURCES = ['Own', 'Organization'] as const;
export type TenantBranchSource = (typeof TENANT_BRANCH_SOURCES)[number];

/** Longitudes del contrato: código de hasta 100 (normalizado como el de la organización), nombre de 1 a 200. */
export const TENANT_CODE_MAX = 100;
export const TENANT_NAME_MAX = 200;

/** Tamaño de página de T-01 que pide la web (cursor, ADR-0261). */
export const TENANT_PAGE_LIMIT = 50;

/** Identificador publicado: el primario de la organización vinculada o el propio del Tenant manual (sin vigencia). */
export interface TenantIdentifier {
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
}

/** Organización vinculada (D3), leída de la Party en cada consulta. */
export interface TenantOrganization {
  readonly partyId: string;
  readonly code: string;
  readonly legalName: string;
  readonly tradeName: string | null;
  readonly status: PartyStatus;
  readonly primaryIdentifier: TenantIdentifier | null;
}

/** DP-TEN-02 (b): quién vinculó con sedes propias abiertas y cuándo. */
export interface TenantBranchProposal {
  readonly proposedAt: string;
  readonly proposedBy: string;
}

/** El padre (DP-TEN-04), con su nombre ya resuelto. */
export interface TenantRef {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: TenantStatus;
}

/**
 * Sede **resuelta** (D4): la propia o el establecimiento de la organización, con el `Guid` que publica `TenantEvent`. La
 * dirección no trae la vista del lugar (`geoPlace`): se lee como `null`.
 */
export type TenantBranch = Omit<Establishment, 'partyId' | 'redactedFields' | 'purposes' | 'locationId' | 'location'>;

/** Ficha del Tenant (T-03): datos publicados, organización, padre y sedes resueltas. */
export interface Tenant extends Audit {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: TenantStatus;
  /** Versión del agregado: su `ETag`, la `sequence` de `TenantEvent` y la que exige `If-Match`. */
  readonly version: number;
  readonly identifier: TenantIdentifier | null;
  readonly organization: TenantOrganization | null;
  readonly branchSource: TenantBranchSource;
  readonly branchProposal: TenantBranchProposal | null;
  readonly parent: TenantRef | null;
  readonly branches: readonly TenantBranch[];
}

/** Fila de T-01. */
export interface TenantSummary {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: TenantStatus;
  readonly version: number;
  readonly identifier: TenantIdentifier | null;
  readonly partyId: string | null;
  readonly organizationCode: string | null;
  readonly parentTenantId: string | null;
  readonly branchSource: TenantBranchSource;
  readonly branchProposalPending: boolean;
  readonly updatedAt: string | null;
}

export type TenantPage = CursorPage<TenantSummary>;

/**
 * T-01 por cursor (ADR-0261), orden `(code, id)`. Colección de búsqueda (ADR-0283 D2): sin `search`, `status`, `partyId`,
 * `parentTenantId` ni `linked`, `422` `validation.filter_required`. Sin `status`, todos menos los archivados.
 */
export interface TenantQuery {
  /** Texto contenido en el código o el nombre (hasta 200). */
  readonly search: string | null;
  readonly status: TenantStatus | null;
  /** `true`: solo vinculados; `false`: solo manuales; `null`: ambos. */
  readonly linked: boolean | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** Identificador propio del Tenant manual: el esquema del catálogo de tipos de documento (`PE-RUC`). */
export interface TenantIdentifierInput {
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
}

/**
 * T-02 (D2, D3): manual (`name` obligatorio, `identifier` opcional, `partyId` nulo) o vinculado (`partyId`; `name` e
 * `identifier` nulos: los pone la organización). Sin `If-Match`.
 */
export interface RegisterTenantRequest {
  readonly code: string;
  readonly name: string | null;
  readonly partyId: string | null;
  readonly identifier: TenantIdentifierInput | null;
}

/** T-04: reemplazo completo del nombre y el identificador propios del Tenant manual (sin identificador, se retira). */
export interface ChangeTenantRequest {
  readonly name: string;
  readonly identifier: TenantIdentifierInput | null;
}

/** T-08: vincular un Tenant existente a una organización (D3). */
export interface LinkTenantOrganizationRequest {
  readonly partyId: string;
}

// Analizadores. Lector tolerante con lo opcional: un campo nulo puede llegar omitido.

const tenantName = text({ min: 1, max: TENANT_NAME_MAX });
const optional = absentAsNull;

export const parseTenantIdentifier: Parser<TenantIdentifier> = object<TenantIdentifier>({
  countryCode,
  schemeCode: catalogCode,
  value: text({ min: 1, max: 50 }),
});

const parseTenantOrganization: Parser<TenantOrganization> = object<TenantOrganization>({
  partyId: uuid,
  code: partyCode,
  legalName: text({ min: 1, max: 200 }),
  tradeName: optional(text({ max: 200 })),
  status: oneOf(PARTY_STATUSES),
  primaryIdentifier: optional(parseTenantIdentifier),
});

const parseTenantRef: Parser<TenantRef> = object<TenantRef>({ id: uuid, code: partyCode, name: tenantName, status: oneOf(TENANT_STATUSES) });

const optionalText = (max: number) => optional(text({ max }));

const parseBranchAddress: Parser<Address> = object<Address>({
  line1: text({ min: 1, max: 200 }),
  line2: optionalText(200),
  geoPlaceId: optional(uuid),
  geoPlace: optional(parseAddressGeoPlace),
  ubigeo: optional(text({ pattern: /^[0-9]{6}$/ })),
  department: optionalText(100),
  province: optionalText(100),
  district: optionalText(100),
  postalCode: optionalText(20),
  countryCode,
  reference: optionalText(200),
  localityText: optionalText(100),
  administrativeAreaText: optionalText(100),
  formattedLines: absentAs(array(text({ min: 1, max: 700 }), 5), []),
});

export const parseTenantBranch: Parser<TenantBranch> = object<TenantBranch>({
  id: uuid,
  code: partyCode,
  kindCode: catalogCode,
  name: text({ max: 200 }),
  taxEstablishmentCode: optional(text({ pattern: /^[0-9]{4}$/ })),
  isPrincipal: boolean,
  isActive: boolean,
  isClosed: boolean,
  closedAt: optional(instant),
  closedBy: optional(actor),
  address: parseBranchAddress,
});

const parseTenantFields = object<Tenant>({
  id: uuid,
  code: partyCode,
  name: tenantName,
  status: oneOf(TENANT_STATUSES),
  version: integer(1),
  identifier: optional(parseTenantIdentifier),
  organization: optional(parseTenantOrganization),
  branchSource: oneOf(TENANT_BRANCH_SOURCES),
  branchProposal: optional(object<TenantBranchProposal>({ proposedAt: instant, proposedBy: actor })),
  parent: optional(parseTenantRef),
  branches: array(parseTenantBranch),
  createdAt: instant,
  createdBy: actor,
  updatedAt: optional(instant),
  updatedBy: optional(actor),
});

/** La ficha. Además de la forma: solo un Tenant vinculado tiene sedes de la organización o una propuesta pendiente (D4). */
export const parseTenant: Parser<Tenant> = (input, path) => {
  const result = parseTenantFields(input, path);
  if (!result.ok) return result;
  const tenant = result.value;
  if (tenant.organization === null && (tenant.branchSource === 'Organization' || tenant.branchProposal !== null)) {
    return { ok: false, path: `${path}.branchSource`, expected: 'Own y sin propuesta en un Tenant sin organización' };
  }
  return result;
};

export const parseTenantSummary: Parser<TenantSummary> = object<TenantSummary>({
  id: uuid,
  code: partyCode,
  name: tenantName,
  status: oneOf(TENANT_STATUSES),
  version: integer(1),
  identifier: optional(parseTenantIdentifier),
  partyId: optional(uuid),
  organizationCode: optional(partyCode),
  parentTenantId: optional(uuid),
  branchSource: oneOf(TENANT_BRANCH_SOURCES),
  branchProposalPending: boolean,
  updatedAt: optional(instant),
});

export const parseTenantPage: Parser<TenantPage> = object<TenantPage>({
  items: array(parseTenantSummary, 200),
  nextCursor: optional(text({ min: 1, max: 500 })),
  hasMore: boolean,
});

/**
 * Puerto del Tenant (T-01 a T-19, salvo T-12, T-13 y T-15: el padre no tiene pantalla y la ficha ya trae las sedes). Toda
 * escritura sobre un Tenant existente lleva su versión (`If-Match`); el alta, no. Las acciones no tienen cuerpo.
 */
export interface TenantGateway {
  /** T-01. */
  listTenants(query: TenantQuery, options?: ReadOptions): Promise<TenantPage>;
  /** T-02: alta manual o vinculada. */
  registerTenant(request: RegisterTenantRequest): Promise<CreatedResponse>;
  /** T-03: la ficha con sus sedes resueltas. */
  getTenant(tenantId: string, options?: ReadOptions): Promise<Tenant>;
  /** T-04: nombre e identificador propios (solo el manual). */
  changeTenant(tenantId: string, request: ChangeTenantRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-05: `Active` → `Suspended`. */
  suspendTenant(tenantId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-06: `Suspended` → `Active`. */
  activateTenant(tenantId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-07: archiva (terminal). */
  archiveTenant(tenantId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-08: vincula a una organización; con sedes propias abiertas queda la propuesta pendiente. */
  linkTenantOrganization(tenantId: string, request: LinkTenantOrganizationRequest, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-09: desvincula; los establecimientos pasan a ser sedes propias. */
  unlinkTenantOrganization(tenantId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-10: confirma la propuesta: rigen los establecimientos y las sedes propias abiertas se cierran. */
  confirmTenantBranchProposal(tenantId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-11: rechaza la propuesta: se deshace la vinculación y siguen las sedes propias. */
  rejectTenantBranchProposal(tenantId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-14: abre una sede propia (Tenant manual y activo). Mismo cuerpo que un establecimiento. */
  openTenantBranch(tenantId: string, request: OpenEstablishmentRequest, ifMatch: ExpectedVersion): Promise<CreatedResponse>;
  /** T-16: cambia lo editable de una sede propia; el código es inmutable. */
  changeTenantBranch(tenantId: string, branchId: string, request: EstablishmentInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-17. */
  deactivateTenantBranch(tenantId: string, branchId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-18: exige el Tenant `Active`. */
  reactivateTenantBranch(tenantId: string, branchId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** T-19: cierra (terminal); el código no se reutiliza. */
  closeTenantBranch(tenantId: string, branchId: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
}

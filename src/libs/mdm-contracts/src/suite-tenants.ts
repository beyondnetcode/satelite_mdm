import type { ReadOptions, WriteResult } from './gateway.ts';
import type { CursorPage } from './geo-imports.ts';
import { absentAsNull, array, boolean, instant, integer, object, oneOf, text, uuid, type Parser } from './parse.ts';

/**
 * Tenants de la suite y la empresa de cada uno (API-MDM-002, P-32 a P-36; D-080 y D-082). El tenant lo administra SSM: aquí se lee.
 * Lo único que MDM guarda es qué socio de negocio es la empresa del tenant de la sesión. Solo lo sirve `mdm-api`: por eso es un
 * puerto aparte de `MdmGateway`, que también implementa el simulador.
 */
export const SUITE_TENANT_STATUSES = ['TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED', 'DELETED'] as const;
export type SuiteTenantStatus = (typeof SUITE_TENANT_STATUSES)[number];

/** `INTERNAL`: la empresa que opera la suite; `EXTERNAL`: un cliente. */
export const SUITE_TENANT_TYPES = ['INTERNAL', 'EXTERNAL'] as const;
export type SuiteTenantType = (typeof SUITE_TENANT_TYPES)[number];

export const SUITE_TENANT_PAGE_LIMIT = 50;

export interface SuiteTenantRegion {
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly timeZone: string;
}

export interface SuiteTenant {
  /** El del tenant en SSM, que es el del portador. */
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: SuiteTenantType;
  readonly status: SuiteTenantStatus;
  readonly hasMdm: boolean;
  /** Es el de la sesión: solo en él se elige la empresa. */
  readonly isOwn: boolean;
  readonly region: SuiteTenantRegion | null;
  readonly syncedAt: string;
}

export type SuiteTenantPage = CursorPage<SuiteTenant>;

/** P-35. Sin estado, todos menos los eliminados. */
export interface SuiteTenantQuery {
  readonly search: string | null;
  readonly status: SuiteTenantStatus | null;
  readonly cursor: string | null;
}

export interface TaxId {
  readonly countryCode: string;
  readonly schemeCode: string;
  readonly value: string;
}

/** P-32. Sin vínculo, `partyId` y `version` son nulos. Lo demás se lee del socio en cada consulta. */
export interface TenantCompany {
  readonly tenantId: string;
  readonly partyId: string | null;
  readonly code: string | null;
  readonly legalName: string | null;
  readonly taxId: TaxId | null;
  /** ¿Sigue activo y con el rol de empresa del grupo vigente? */
  readonly isCurrentCompany: boolean;
  readonly version: number | null;
}

export interface SuiteTenantGateway {
  /** P-35. */
  listSuiteTenants(query: SuiteTenantQuery, options?: ReadOptions): Promise<SuiteTenantPage>;
  /** P-36. */
  getSuiteTenant(tenantId: string, options?: ReadOptions): Promise<SuiteTenant>;
  /** P-32: la del tenant de la sesión. */
  getTenantCompany(options?: ReadOptions): Promise<TenantCompany>;
  /** P-33. Con `null` hace el primer vínculo; con la versión, lo cambia. */
  linkTenantCompany(partyId: string, version: number | null): Promise<WriteResult>;
  /** P-34. */
  unlinkTenantCompany(version: number): Promise<void>;
}

export const parseSuiteTenant: Parser<SuiteTenant> = object<SuiteTenant>({
  id: uuid,
  code: text({ min: 1, max: 100 }),
  name: text({ min: 1, max: 200 }),
  type: oneOf(SUITE_TENANT_TYPES),
  status: oneOf(SUITE_TENANT_STATUSES),
  hasMdm: boolean,
  isOwn: boolean,
  region: absentAsNull(object<SuiteTenantRegion>({ countryCode: text({ min: 2, max: 2 }), currencyCode: text({ min: 3, max: 3 }), timeZone: text({ min: 1, max: 64 }) })),
  syncedAt: instant,
});

export const parseSuiteTenantPage: Parser<SuiteTenantPage> = object<SuiteTenantPage>({
  items: array(parseSuiteTenant, 200),
  nextCursor: absentAsNull(text({ min: 1, max: 500 })),
  hasMore: boolean,
});

export const parseTenantCompany: Parser<TenantCompany> = object<TenantCompany>({
  tenantId: uuid,
  partyId: absentAsNull(uuid),
  code: absentAsNull(text({ min: 1 })),
  legalName: absentAsNull(text({ min: 1 })),
  taxId: absentAsNull(object<TaxId>({ countryCode: text({ min: 2, max: 2 }), schemeCode: text({ min: 1 }), value: text({ min: 1 }) })),
  isCurrentCompany: boolean,
  version: absentAsNull(integer(1)),
});

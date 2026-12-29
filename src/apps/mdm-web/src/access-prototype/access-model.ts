import type { AccessBlock, MdmAccessOverride } from '@mdm/app/testing';
import {
  BUILT_IN_ROLES,
  DEFAULT_ROLE,
  DEMO_BRANCHES,
  DEMO_TENANT,
  MDM_FUNCTIONS,
  MDM_LAUNCHERS,
  TENANT_ROLES,
  type ManifestRole,
  type MdmFunctionCode,
} from './access-data.ts';
import { SEED_TENANT_UMS, type TenantUmsData } from './tenant-ums-feed.ts';
import { ACCESS_TEXTS as T } from './texts.ts';

/*
 * MODELO DEL PROTOTIPO «niveles de acceso» (AA-SSM-004 v1.0.0 de `satelite_ssm`, D-030 de SSM):
 * - La UMS de plataforma AUTENTICA y emite el token: `sub`, `tenant_id` y una `aud`. Nunca rol, sede ni permisos (R-3). Solo lo
 *   emite para quien lanza MDM según el nivel base de SSM.
 * - MDM sabe por la contratación que proyecta de SSM (`ssm.tenant.estado`) si el tenant compró `UMS`. Sin `UMS`, el rol
 *   predeterminado abre todo MDM y no consulta a nadie (R-9). Con `UMS`, CONSULTA al UMS del tenant las asignaciones del `sub` y
 *   aplica la SUMA de permisos, evaluada con la sede (R-10, R-11). Si el UMS del tenant no responde, deniega (R-13).
 * - La sede es un filtro opcional de MDM: una o «Todas las sedes» (R-6).
 */

/** Una acción de las pantallas de MDM (`MdmAction` de `mdm-app`), la que su acceso simulado decide. */
export type MdmAction = Parameters<MdmAccessOverride['can']>[0];

/** El token que la UMS de plataforma emite para MDM: una audiencia, el tenant y la persona. Sin rol, sede ni permisos. */
export interface SimulatedToken {
  readonly aud: 'mdm-api';
  readonly tenant_id: string;
  readonly sub: string;
  readonly name: string;
}

export const MDM_AUDIENCE = 'mdm-api';

/** Lo que MDM sabe del tenant fuera del token: si contrató `UMS` (proyección de SSM) y, en el prototipo, si su UMS responde. */
export interface TenantState {
  readonly umsContracted: boolean;
  /** Simula que el UMS del tenant no responde y no hay caché vigente (D-P10). */
  readonly umsDown: boolean;
  /** Lo que guarda el UMS del tenant: el publicado por la consola de UMS de SSM o, sin él, los datos de partida. */
  readonly ums?: TenantUmsData;
}

// --- UMS de plataforma: quién lanza MDM ------------------------------------------------------------------------------------

/** ¿La persona lanza MDM según su nivel base (consola de SSM)? */
export const launchesMdm = (userId: string): boolean => MDM_LAUNCHERS.includes(userId);

/** El token de MDM de la persona, si lanza MDM. El mismo con o sin `UMS`: no cambia con la contratación ni con los roles. */
export function tokenFor(person: { readonly userId: string; readonly fullName: string }): SimulatedToken | null {
  if (!launchesMdm(person.userId)) return null;
  return { aud: MDM_AUDIENCE, tenant_id: DEMO_TENANT.tenantId, sub: person.userId, name: person.fullName };
}

// --- UMS del tenant: la consulta de MDM ------------------------------------------------------------------------------------

/** Una asignación tal como la responde el UMS del tenant: el rol y su alcance (`null`: todo el tenant). */
export interface TenantUmsGrant {
  readonly role: string;
  readonly branchId: string | null;
}

/** La respuesta a `(tenant, sub, MDM)`; `null` si no responde. El tenant sale del token, nunca de otro sitio (R-4). */
export function queryTenantUms(token: SimulatedToken, umsDown: boolean, ums: TenantUmsData = SEED_TENANT_UMS): readonly TenantUmsGrant[] | null {
  if (umsDown || token.tenant_id !== DEMO_TENANT.tenantId) return null;
  return ums.assignments.filter((assignment) => assignment.userId === token.sub).map(({ role, branchId }) => ({ role, branchId }));
}

/** Las asignaciones de la persona que no son el predeterminado: las que se suspenden al dejar `UMS` (R-14). */
const ownAssignments = (userId: string, ums: TenantUmsData): readonly TenantUmsGrant[] =>
  ums.assignments.filter((assignment) => assignment.userId === userId && assignment.role !== DEFAULT_ROLE).map(({ role, branchId }) => ({ role, branchId }));

/**
 * Cómo entra la persona a MDM:
 * - `noLaunch`: el nivel base no le da MDM, no hay token;
 * - `suspended`: sin `UMS` y con asignaciones propias, MDM queda suspendido; se conservan (R-14);
 * - `umsDown`: con `UMS`, su UMS no responde y MDM deniega (R-13);
 * - `open`: el predeterminado abre todo MDM (sin `UMS`, o con `UMS` y sin asignaciones);
 * - `roles`: con `UMS`, la suma de sus asignaciones.
 */
export type MdmEntry =
  | { readonly kind: 'noLaunch' }
  | { readonly kind: 'suspended'; readonly held: readonly TenantUmsGrant[] }
  | { readonly kind: 'umsDown' }
  | { readonly kind: 'open' }
  | { readonly kind: 'roles'; readonly grants: readonly TenantUmsGrant[] };

export type OpenEntry = Extract<MdmEntry, { kind: 'open' | 'roles' }>;

export function entryOf(person: { readonly userId: string; readonly fullName: string }, tenant: TenantState): MdmEntry {
  const token = tokenFor(person);
  if (token === null) return { kind: 'noLaunch' };
  const ums = tenant.ums ?? SEED_TENANT_UMS;
  if (!tenant.umsContracted) {
    const held = ownAssignments(person.userId, ums);
    return held.length > 0 ? { kind: 'suspended', held } : { kind: 'open' };
  }
  const grants = queryTenantUms(token, tenant.umsDown, ums);
  if (grants === null) return { kind: 'umsDown' };
  return grants.length === 0 ? { kind: 'open' } : { kind: 'roles', grants };
}

/** ¿Con esa entrada MDM se monta? */
export const opensMdm = (entry: MdmEntry): entry is OpenEntry => entry.kind === 'open' || entry.kind === 'roles';

// --- MDM: de los roles a las funciones y a las pantallas -------------------------------------------------------------------

export function branchName(branchId: string): string {
  return DEMO_BRANCHES.find((branch) => branch.branchId === branchId)?.name ?? branchId;
}

/** El filtro de sede: una sede o, con `null`, «Todas las sedes». */
export const scopeName = (branchId: string | null): string => (branchId === null ? T.allBranches : branchName(branchId));

/** El alcance de una asignación: una sede o, con `null`, todo el tenant. */
export const grantScopeName = (branchId: string | null): string => (branchId === null ? T.wholeTenant : branchName(branchId));

/** Un rol resuelto por MDM: de serie (su manifiesto) o propio del tenant (de la respuesta del UMS del tenant). */
export interface ResolvedRole {
  readonly code: string;
  readonly name: string;
  readonly kind: 'builtIn' | 'tenant';
  readonly isDefault: boolean;
  readonly functions: readonly MdmFunctionCode[];
}

/** Lo que MDM sabe del rol, o `null` si no lo conoce: un rol desconocido no concede nada (PADR-SSM-004 D9). */
export function resolveRole(code: string, tenantRoles: readonly ManifestRole[] = TENANT_ROLES): ResolvedRole | null {
  const builtIn = BUILT_IN_ROLES.find((role) => role.code === code);
  if (builtIn !== undefined) return { ...builtIn, kind: 'builtIn', isDefault: builtIn.code === DEFAULT_ROLE };
  const own = tenantRoles.find((role) => role.code === code);
  return own === undefined ? null : { ...own, kind: 'tenant', isDefault: false };
}

/** Las asignaciones de la entrada; `open` es el predeterminado en todo el tenant. */
export const grantsOf = (entry: OpenEntry): readonly TenantUmsGrant[] => (entry.kind === 'open' ? [{ role: DEFAULT_ROLE, branchId: null }] : entry.grants);

/** Las asignaciones que valen en una sede: las de esa sede y las de todo el tenant. */
export const grantsAt = (grants: readonly TenantUmsGrant[], branchId: string): readonly TenantUmsGrant[] =>
  grants.filter((grant) => grant.branchId === null || grant.branchId === branchId);

/** Lo que concede la suma de asignaciones en un alcance: todo MDM (predeterminado) o un conjunto de funciones. */
export interface ScopeGrant {
  readonly everything: boolean;
  readonly functions: ReadonlySet<MdmFunctionCode>;
}

function grantAtBranch(grants: readonly TenantUmsGrant[], branchId: string, tenantRoles: readonly ManifestRole[]): ScopeGrant {
  const roles = grantsAt(grants, branchId).map((grant) => resolveRole(grant.role, tenantRoles));
  return {
    everything: roles.some((role) => role?.isDefault === true),
    functions: new Set(roles.flatMap((role) => role?.functions ?? [])),
  };
}

/**
 * Lo que concede la suma de asignaciones con el filtro de sede. En una sede, la suma de lo que vale ahí (R-10). En «Todas las
 * sedes», solo lo que vale en CADA sede: la persona opera en cada registro con lo que sus roles le dan en su sede (R-11). El
 * prototipo lo evalúa por acción y no por registro, porque `MdmAccessOverride.can` no recibe la sede del registro: falla cerrado.
 */
export function grantIn(grants: readonly TenantUmsGrant[], branchId: string | null, tenantRoles: readonly ManifestRole[] = TENANT_ROLES): ScopeGrant {
  if (branchId !== null) return grantAtBranch(grants, branchId, tenantRoles);
  const perBranch = DEMO_BRANCHES.map((branch) => grantAtBranch(grants, branch.branchId, tenantRoles));
  const everything = perBranch.every((grant) => grant.everything);
  const functions = MDM_FUNCTIONS.map((item) => item.code).filter((code) => perBranch.every((grant) => grant.everything || grant.functions.has(code)));
  return { everything, functions: new Set(functions) };
}

/** Los nombres de los roles que valen en el filtro, sin repetir: «Consulta + Analista de sedes». */
export function rolesLabelIn(grants: readonly TenantUmsGrant[], branchId: string | null, tenantRoles: readonly ManifestRole[] = TENANT_ROLES): string {
  const scoped = branchId === null ? grants : grantsAt(grants, branchId);
  const names = [...new Set(scoped.map((grant) => resolveRole(grant.role, tenantRoles)?.name ?? T.unknownRole(grant.role)))];
  return names.length === 0 ? T.noRoleHere : names.join(' + ');
}

/**
 * Qué abre cada función en las pantallas reales de MDM (acciones de `mdm-app`). `party.read` abre también los catálogos de la Party
 * (tipos de rol, de documento, sistemas externos), que MDM lee con ella. Lo que no figura aquí no lo concede ninguna función del
 * prototipo y queda oculto (geografía, servicios, logística, naves, productos…: módulos que el manifiesto simulado no publica).
 * `BRANCHES_VIEW`, `BRANCHES_EDIT`, `DATA_EXPORT` y `AUDIT_VIEW` no tienen pantalla en el prototipo: las sedes por tenant se
 * retiraron con el simulador de «Inquilinos» (D-084).
 */
export const ACTIONS_BY_FUNCTION: Readonly<Record<MdmFunctionCode, readonly MdmAction[]>> = {
  PARTIES_VIEW: ['party.read'],
  PARTIES_EDIT: [
    'organization.register',
    'organization.rename',
    'identifier.add',
    'role.assign',
    'establishment.maintain',
    'fillingSite.maintain',
    'relationship.maintain',
    'businessUnit.assign',
  ],
  BRANCHES_VIEW: ['tenant.read'],
  BRANCHES_EDIT: ['branch.maintain'],
  DATA_EXPORT: [],
  AUDIT_VIEW: [],
};

/** La función del manifiesto que abre la acción, si alguna la abre. */
function functionFor(action: MdmAction): (typeof MDM_FUNCTIONS)[number] | undefined {
  return MDM_FUNCTIONS.find((item) => ACTIONS_BY_FUNCTION[item.code].includes(action));
}

/**
 * El acceso de MDM con esa entrada y ese filtro de sede: lo que entrega el anfitrión a `mdm-app` (`MdmAccessOverride`) en modo
 * simulado. El predeterminado abre TODO MDM, cualquier área y acción, aunque el manifiesto simulado no la publique (D-P1). Los
 * roles del UMS del tenant se limitan a la suma de sus funciones en el alcance.
 */
export function accessFor(entry: OpenEntry, branchId: string | null, tenantRoles: readonly ManifestRole[] = TENANT_ROLES): MdmAccessOverride {
  const grants = grantsOf(entry);
  const scope = grantIn(grants, branchId, tenantRoles);
  const actions = new Set([...scope.functions].flatMap((code) => ACTIONS_BY_FUNCTION[code]));
  const allowed = (action: MdmAction): boolean => scope.everything || actions.has(action);
  const roles = rolesLabelIn(grants, branchId, tenantRoles);
  const blockFor = (action: MdmAction): AccessBlock | null => {
    const missing = functionFor(action);
    if (missing === undefined) return null;
    return { reason: T.missingFunction(scopeName(branchId), roles, missing.label, missing.code), exit: T.askForRole };
  };
  return {
    roleLabel: roles,
    can: allowed,
    blockOf: (action) => (allowed(action) ? null : blockFor(action)),
  };
}

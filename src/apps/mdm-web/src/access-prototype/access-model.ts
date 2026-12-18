import type { AccessBlock, MdmAccessOverride } from '@mdm/app/testing';
import {
  BASE_LEVEL,
  BUILT_IN_ROLES,
  DEFAULT_ROLE,
  DEMO_BRANCHES,
  DEMO_TENANT,
  GRANULAR_ASSIGNMENTS,
  MDM_FUNCTIONS,
  TENANT_ROLES,
  type DemoBranch,
  type GranularAssignment,
  type MdmFunctionCode,
} from './access-data.ts';
import { ACCESS_TEXTS as T } from './texts.ts';

/*
 * MODELO DEL PROTOTIPO «niveles de acceso» (PADR-SSM-005, borrador). Dos lados, como en la suite:
 * - UMS (simulada) EMITE el token: con el nivel base decide si la persona lanza MDM en la sede y, con el nivel granular (solo si el
 *   tenant contrata `UMS`), qué rol lleva; si no, el predeterminado del manifiesto.
 * - MDM TRADUCE el rol del token a las funciones de su manifiesto, con sus roles de serie y los roles propios del tenant que
 *   recibe proyectados desde UMS, y de ahí a lo que ofrecen sus pantallas. El token nunca lleva permisos.
 */

/** Una acción de las pantallas de MDM (`MdmAction` de `mdm-app`), la que su acceso simulado decide. */
export type MdmAction = Parameters<MdmAccessOverride['can']>[0];

/** El token que la UMS de plataforma emite para MDM: una audiencia, el tenant, la persona, el rol y la sede. Sin permisos. */
export interface SimulatedToken {
  readonly aud: 'mdm-api';
  readonly tenant_id: string;
  readonly sub: string;
  readonly name: string;
  readonly role: string;
  readonly branch_id: string;
}

export const MDM_AUDIENCE = 'mdm-api';

// --- Lado de UMS: quién lanza MDM, dónde y con qué rol ---------------------------------------------------------------------

/** Sedes en las que la persona lanza MDM según su nivel base (consola de SSM), en el orden de las sedes. Vacío: sin MDM. */
export function mdmBranchesOf(userId: string): DemoBranch[] {
  const ids = new Set(BASE_LEVEL.filter((grant) => grant.userId === userId && grant.application === 'MDM').flatMap((grant) => grant.branchIds));
  return DEMO_BRANCHES.filter((branch) => ids.has(branch.branchId));
}

/** La asignación del nivel granular de la persona en la sede. */
function assignmentFor(userId: string, branchId: string): GranularAssignment | undefined {
  return GRANULAR_ASSIGNMENTS.find((assignment) => assignment.userId === userId && assignment.branchId === branchId);
}

/**
 * El rol que la UMS de plataforma pone en el token de MDM de la persona en la sede, o `null` si no emite token: la persona no lanza
 * MDM ahí, o su asignación quedó suspendida. Con `UMS`, el de su asignación (de serie o propio) o, sin ella, el predeterminado. Sin
 * `UMS`, el predeterminado solo donde no había asignación: si la había, queda suspendida y no hay token, porque el predeterminado
 * puede dar más que ella y bajar de nivel nunca amplía (PADR-SSM-005 D6.2).
 */
export function issuedRole(userId: string, branchId: string, umsContracted: boolean): string | null {
  if (!mdmBranchesOf(userId).some((branch) => branch.branchId === branchId)) return null;
  const assigned = assignmentFor(userId, branchId)?.role;
  if (umsContracted) return assigned ?? DEFAULT_ROLE;
  return assigned === undefined || assigned === DEFAULT_ROLE ? DEFAULT_ROLE : null;
}

/** ¿La persona lanza MDM en alguna sede pero sin token en ninguna, porque sus asignaciones están suspendidas? */
export function suspendedEverywhere(userId: string, umsContracted: boolean): boolean {
  const branches = mdmBranchesOf(userId);
  return branches.length > 0 && branches.every((branch) => issuedRole(userId, branch.branchId, umsContracted) === null);
}

/** Una asignación del nivel granular tal como la muestra el panel: vigente o suspendida (sin `UMS`, si no es la predeterminada). */
export interface AssignmentView {
  readonly branch: string;
  readonly role: string;
  readonly suspended: boolean;
}

/** Las asignaciones granulares de la persona. Al retirar `UMS` quedan suspendidas, no borradas, salvo las del rol predeterminado. */
export function assignmentsOf(userId: string, umsContracted: boolean): AssignmentView[] {
  return GRANULAR_ASSIGNMENTS.filter((assignment) => assignment.userId === userId).map((assignment) => ({
    branch: branchName(assignment.branchId),
    role: assignment.role,
    suspended: !umsContracted && assignment.role !== DEFAULT_ROLE,
  }));
}

// --- Lado de MDM: del rol del token a las funciones y a las pantallas --------------------------------------------------------

export function branchName(branchId: string): string {
  return DEMO_BRANCHES.find((branch) => branch.branchId === branchId)?.name ?? branchId;
}

/** Un rol del token resuelto por MDM: de serie (su manifiesto) o propio del tenant (proyectado desde UMS). */
export interface ResolvedRole {
  readonly code: string;
  readonly name: string;
  readonly kind: 'builtIn' | 'tenant';
  readonly isDefault: boolean;
  readonly functions: readonly MdmFunctionCode[];
}

/** Lo que MDM sabe del rol del token, o `null` si no lo conoce: un rol desconocido no concede nada (PADR-SSM-004 D9). */
export function resolveRole(code: string): ResolvedRole | null {
  const builtIn = BUILT_IN_ROLES.find((role) => role.code === code);
  if (builtIn !== undefined) return { ...builtIn, kind: 'builtIn', isDefault: builtIn.code === DEFAULT_ROLE };
  const own = TENANT_ROLES.find((role) => role.code === code);
  return own === undefined ? null : { ...own, kind: 'tenant', isDefault: false };
}

/**
 * Qué abre cada función en las pantallas reales de MDM (acciones de `mdm-app`). `party.read` abre también los catálogos de la Party
 * (tipos de rol, de documento, sistemas externos), que MDM lee con ella. Lo que no figura aquí no lo concede ninguna función del
 * prototipo y queda oculto (geografía, servicios, logística, naves, productos…: módulos que el manifiesto simulado no publica).
 * `DATA_EXPORT` y `AUDIT_VIEW` aún no tienen pantalla en MDM.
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
 * El motivo con el que MDM bloquea lo que el rol del token no incluye, y la salida. MDM no sabe si el tenant contrató `UMS` (el token
 * no lo dice, PADR-SSM-004 D4.3): solo nombra el rol, la sede y la función que falta.
 */
function blockFor(action: MdmAction, role: ResolvedRole | null, branch: string): AccessBlock | null {
  const missing = functionFor(action);
  if (missing === undefined) return null;
  return { reason: T.missingFunction(branch, role, missing.label, missing.code), exit: T.askForRole };
}

/** Las funciones que MDM concede al rol del token (ninguna si no lo conoce). */
export function functionsOf(role: string): ReadonlySet<MdmFunctionCode> {
  return new Set(resolveRole(role)?.functions ?? []);
}

/**
 * El acceso de MDM para el token: lo que entrega el anfitrión a `mdm-app` (`MdmAccessOverride`) en modo simulado. El rol
 * predeterminado abre TODO MDM, cualquier área y acción, aunque el manifiesto simulado no la publique: sin UMS no hay filtro
 * funcional ni por módulo (decisión del propietario del 2026-12-17, AA-SSM-004 D-P1). Solo los roles que asigna la consola de
 * UMS se limitan a sus funciones.
 */
export function accessFor(token: SimulatedToken): MdmAccessOverride {
  const role = resolveRole(token.role);
  const everything = role?.isDefault === true;
  const actions = new Set((role?.functions ?? []).flatMap((code) => ACTIONS_BY_FUNCTION[code]));
  const allowed = (action: MdmAction): boolean => everything || actions.has(action);
  const branch = branchName(token.branch_id);
  return {
    roleLabel: role?.name ?? T.unknownRole(token.role),
    can: allowed,
    blockOf: (action) => (allowed(action) ? null : blockFor(action, role, branch)),
  };
}

/** El token de MDM de la persona en la sede, si UMS lo emite (nivel base). */
export function tokenFor(person: { readonly userId: string; readonly fullName: string }, branchId: string, umsContracted: boolean): SimulatedToken | null {
  const role = issuedRole(person.userId, branchId, umsContracted);
  if (role === null) return null;
  return { aud: MDM_AUDIENCE, tenant_id: DEMO_TENANT.tenantId, sub: person.userId, name: person.fullName, role, branch_id: branchId };
}

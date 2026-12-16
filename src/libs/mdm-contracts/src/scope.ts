/**
 * ALCANCE DE LOS DATOS DE MDM: regla del propietario «MDM debe filtrar siempre la información con el TenantId y, de forma
 * opcional, por BranchId si hay una sede seleccionada». Sin sede se ve todo lo del tenant; con sede, lo que pertenece a una
 * sede se acota a ella; nunca se ve nada de otro tenant.
 *
 * Con la API, el tenant lo pone el BFF a partir del JWT y el cliente NUNCA lo envía: la sede viaja en `X-Branch-Id` solo
 * para acotar, y solo si se conoce su identificador en MDM. Con el simulador, el tenant elige el almacén (uno por tenant) y
 * la sede acota las consultas de lo que tiene sede del tenant.
 */

/** Cabecera con la que el cliente pide acotar a una sede del tenant. Sin sede, no se envía. */
export const BRANCH_ID_HEADER = 'X-Branch-Id';

/**
 * La sede seleccionada. `id` es su identificador en MDM (`siteRef.mdmReferenceId` de la sesión) o `null` si la sesión solo
 * conoce su código y su nombre: sin `id` no se acota por sede, porque no se inventa.
 */
export interface MdmBranch {
  readonly id: string | null;
  readonly code: string;
  readonly name: string;
}

export interface MdmScope {
  /** Código del tenant de la sesión (`DOUKAST`, `ORG`…). */
  readonly tenantCode: string;
  /** La sede seleccionada, o `null` si no hay: entonces se ve todo lo del tenant. */
  readonly branch: MdmBranch | null;
}

/** El identificador de la sede por el que se acota, o `null` si no hay sede o no se conoce su id. */
export function branchIdOf(scope: MdmScope | null | undefined): string | null {
  const id = scope?.branch?.id?.trim() ?? '';
  return id === '' ? null : id;
}

/** Clave estable del alcance, para no mezclar cachés entre tenants ni sedes. */
export function scopeKey(scope: MdmScope): string {
  const branch = scope.branch;
  return branch === null ? `${scope.tenantCode}|*` : `${scope.tenantCode}|${branch.code}|${branch.id ?? '-'}`;
}

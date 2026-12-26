/**
 * DATOS SIMULADOS COMUNES del prototipo «niveles de acceso con UMS», tal cual los fija la especificación compartida por los tres
 * prototipos (SSM, UMS y MDM, cada uno en su repo). El modelo es el de `AA-SSM-004` v1.0.0 de `satelite_ssm` (D-030 de SSM). Son los datos de partida: si el servidor de desarrollo de la shell de SSM
 * responde, los roles propios, las asignaciones y la contratación de UMS salen de su consola de UMS (`tenant-ums-feed.ts`, G-145 de SSM).
 *
 * Solo existen en modo simulado (G-669): los importa el acceso de prueba y el prototipo, que ningún build de producción incluye.
 * Son literales sin efectos, para que el empaquetador los descarte si nadie los usa.
 */

export const DEMO_TENANT = { tenantId: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a', code: 'DEMO', displayName: 'Demo Logística' } as const;

/**
 * El rol predeterminado del manifiesto de MDM. Abre todo MDM: quien usa MDM sin UMS no tiene filtros funcionales ni por módulo
 * (decisiones del propietario del 2026-12-17, `AA-SSM-004` D-P1 de `satelite_ssm`).
 */
export const DEFAULT_ROLE = 'OPERATOR';

export interface DemoBranch {
  readonly branchId: string;
  readonly name: string;
}

/** Sedes de MDM del tenant. La sede es un filtro opcional de MDM: una o «Todas las sedes» (AA-SSM-004 R-6). */
export const DEMO_BRANCHES: readonly DemoBranch[] = [
  { branchId: 'sede-callao', name: 'Callao' },
  { branchId: 'sede-lima', name: 'Lima Centro' },
  { branchId: 'sede-paita', name: 'Paita' },
];

export interface DemoPerson {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly note: string | null;
}

export const DEMO_PEOPLE: readonly DemoPerson[] = [
  { userId: 'u-ana', fullName: 'Ana Torres', email: 'ana.torres@demo.example', note: 'Administradora del tenant' },
  { userId: 'u-bruno', fullName: 'Bruno Díaz', email: 'bruno.diaz@demo.example', note: null },
  { userId: 'u-carla', fullName: 'Carla Ruiz', email: 'carla.ruiz@demo.example', note: null },
  { userId: 'u-diego', fullName: 'Diego Paz', email: 'diego.paz@demo.example', note: 'Activo, sin aplicaciones' },
];

/**
 * Nivel base (lo escribe la consola de SSM): quién lanza MDM, sin sedes. Diego, nadie le dio MDM. Sin `UMS`, quien tiene
 * asignaciones propias queda con MDM suspendido (R-14): en SSM el administrador puede habilitarlo de nuevo; aquí, sin backend
 * que lo propague, sigue suspendido.
 */
export const MDM_LAUNCHERS: readonly string[] = ['u-ana', 'u-bruno', 'u-carla'];

/** Funciones que publica MDM en su manifiesto (simulado): `code` en inglés, etiqueta en la interfaz. */
export const MDM_FUNCTIONS = [
  { code: 'PARTIES_VIEW', module: 'PARTIES', label: 'Consultar Parties' },
  { code: 'PARTIES_EDIT', module: 'PARTIES', label: 'Crear y editar Parties' },
  { code: 'BRANCHES_VIEW', module: 'BRANCHES', label: 'Consultar sedes' },
  { code: 'BRANCHES_EDIT', module: 'BRANCHES', label: 'Editar sedes' },
  { code: 'DATA_EXPORT', module: 'PARTIES', label: 'Exportar datos' },
  { code: 'AUDIT_VIEW', module: 'PARTIES', label: 'Ver auditoría' },
] as const;

export type MdmFunctionCode = (typeof MDM_FUNCTIONS)[number]['code'];

export interface ManifestRole {
  readonly code: string;
  readonly name: string;
  readonly functions: readonly MdmFunctionCode[];
}

/** Roles de serie del manifiesto de MDM (`builtIn`). El primero, `OPERATOR`, es el predeterminado. */
export const BUILT_IN_ROLES: readonly ManifestRole[] = [
  { code: 'OPERATOR', name: 'Operación completa', functions: ['PARTIES_VIEW', 'PARTIES_EDIT', 'BRANCHES_VIEW', 'BRANCHES_EDIT', 'DATA_EXPORT', 'AUDIT_VIEW'] },
  { code: 'VIEWER', name: 'Consulta', functions: ['PARTIES_VIEW', 'BRANCHES_VIEW'] },
  { code: 'EDITOR', name: 'Editor', functions: ['PARTIES_VIEW', 'PARTIES_EDIT', 'BRANCHES_VIEW', 'BRANCHES_EDIT'] },
  { code: 'ADMIN', name: 'Administrador MDM', functions: ['PARTIES_VIEW', 'PARTIES_EDIT', 'BRANCHES_VIEW', 'BRANCHES_EDIT', 'DATA_EXPORT', 'AUDIT_VIEW'] },
];

/**
 * Roles propios del tenant (los escribe la consola de UMS, solo con `UMS` contratado), compuestos con las funciones del manifiesto.
 * Llegan a MDM en la respuesta del UMS del tenant; `code` es su `roleId`.
 */
export const TENANT_ROLES: readonly ManifestRole[] = [
  { code: 'tr-analista-sedes', name: 'Analista de sedes', functions: ['BRANCHES_VIEW', 'BRANCHES_EDIT'] },
  { code: 'tr-auditor', name: 'Auditor', functions: ['PARTIES_VIEW', 'AUDIT_VIEW', 'DATA_EXPORT'] },
];

export interface TenantUmsAssignment {
  readonly userId: string;
  /** La sede en que vale el rol, o `null` si vale para todo el tenant (R-11). */
  readonly branchId: string | null;
  readonly role: string;
}

/**
 * Asignaciones de MDM en el UMS del tenant (las escribe su consola): rol para una sede o para todo el tenant. Una persona puede
 * tener varias y suma permisos (R-10). Las mismas que el prototipo de SSM. Ana no tiene ninguna: el predeterminado ya le da todo.
 */
export const TENANT_UMS_ASSIGNMENTS: readonly TenantUmsAssignment[] = [
  { userId: 'u-bruno', branchId: null, role: 'VIEWER' },
  { userId: 'u-bruno', branchId: 'sede-callao', role: 'tr-analista-sedes' },
  { userId: 'u-carla', branchId: 'sede-lima', role: 'EDITOR' },
  { userId: 'u-carla', branchId: 'sede-paita', role: 'tr-auditor' },
];

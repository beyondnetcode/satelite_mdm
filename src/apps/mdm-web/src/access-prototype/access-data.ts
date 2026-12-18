/**
 * DATOS SIMULADOS COMUNES del prototipo «niveles de acceso con UMS», tal cual los fija la especificación compartida por los tres
 * prototipos (SSM, UMS y MDM, cada uno en su repo). El modelo es el de los borradores PADR-SSM-005 y PADR-SSM-002 v0.3.0 de
 * `satelite_ssm`. Sin backend no hay propagación entre aplicaciones: cada una parte de este mismo estado.
 *
 * Solo existen en modo simulado (G-669): los importa el acceso de prueba y el prototipo, que ningún build de producción incluye.
 * Son literales sin efectos, para que el empaquetador los descarte si nadie los usa.
 */

export const DEMO_TENANT = { tenantId: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a', code: 'DEMO', displayName: 'Demo Logística' } as const;

/**
 * El rol que el token de MDM lleva por omisión: el predeterminado del manifiesto. Abre todo MDM: quien usa MDM sin UMS no tiene
 * filtros funcionales ni por módulo (decisiones del propietario del 2026-12-17, `AA-SSM-004` D-P1 de `satelite_ssm`).
 */
export const DEFAULT_ROLE = 'OPERATOR';

export interface DemoBranch {
  readonly branchId: string;
  readonly name: string;
}

/** Sedes de MDM del tenant. */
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

export interface BaseGrant {
  readonly userId: string;
  readonly application: string;
  readonly branchIds: readonly string[];
}

/** Nivel base (lo escribe la consola de SSM): qué aplicaciones contratadas lanza cada persona y en qué sedes. Diego, ninguna. */
export const BASE_LEVEL: readonly BaseGrant[] = [
  { userId: 'u-ana', application: 'MDM', branchIds: ['sede-callao', 'sede-lima', 'sede-paita'] },
  { userId: 'u-ana', application: 'NFS', branchIds: ['sede-lima'] },
  { userId: 'u-bruno', application: 'MDM', branchIds: ['sede-callao'] },
  { userId: 'u-carla', application: 'MDM', branchIds: ['sede-lima', 'sede-paita'] },
];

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
 * MDM los recibe proyectados desde UMS; `code` es su `roleId`.
 */
export const TENANT_ROLES: readonly ManifestRole[] = [
  { code: 'tr-analista-sedes', name: 'Analista de sedes', functions: ['BRANCHES_VIEW', 'BRANCHES_EDIT'] },
  { code: 'tr-auditor', name: 'Auditor', functions: ['PARTIES_VIEW', 'AUDIT_VIEW', 'DATA_EXPORT'] },
];

export interface GranularAssignment {
  readonly userId: string;
  readonly branchId: string;
  readonly role: string;
}

/**
 * Asignaciones del nivel granular (persona + sede + rol), de la consola de UMS. Una por persona, sede y aplicación, porque el token
 * lleva un rol y una sede (3 en total, como en el prototipo de SSM). Ana no tiene ninguna: el predeterminado ya le da todo.
 */
export const GRANULAR_ASSIGNMENTS: readonly GranularAssignment[] = [
  { userId: 'u-bruno', branchId: 'sede-callao', role: 'tr-analista-sedes' },
  { userId: 'u-carla', branchId: 'sede-lima', role: 'EDITOR' },
  { userId: 'u-carla', branchId: 'sede-paita', role: 'tr-auditor' },
];

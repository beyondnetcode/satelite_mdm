import { DEMO_TENANT } from './access-data.ts';

/**
 * Registros de MDM del tenant DEMO en el almacén simulado del prototipo. El Tenant usa el `tenantId` de la especificación; cada
 * sede, un UUID determinista, que la sucursal de UMS trae como `mdmReferenceId` (la sucursal es la proyección de la sede de MDM).
 * Módulo sin dependencias del mock: la sesión del prototipo lo usa sin cargar `@mdm/mock`.
 */
export interface DemoBranchRecord {
  /** La sede en la especificación (`branch_id` del token). */
  readonly branchId: string;
  /** Id del establecimiento en MDM. */
  readonly recordId: string;
  /** Código del establecimiento en MDM. */
  readonly code: string;
}

export const DEMO_BRANCH_RECORDS: readonly DemoBranchRecord[] = [
  { branchId: 'sede-callao', recordId: 'de000000-0000-4000-8000-000000000001', code: 'SEDE-CALLAO' },
  { branchId: 'sede-lima', recordId: 'de000000-0000-4000-8000-000000000002', code: 'SEDE-LIMA' },
  { branchId: 'sede-paita', recordId: 'de000000-0000-4000-8000-000000000003', code: 'SEDE-PAITA' },
];

export function branchRecordOf(branchId: string): DemoBranchRecord | null {
  return DEMO_BRANCH_RECORDS.find((record) => record.branchId === branchId) ?? null;
}

/** La pestaña «Sedes» del Tenant DEMO en MDM: donde se edita una sede. */
export const DEMO_BRANCHES_PATH = `/mdm/inquilinos/${DEMO_TENANT.tenantId}/sedes`;

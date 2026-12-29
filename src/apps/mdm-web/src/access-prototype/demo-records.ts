/**
 * Las sedes del tenant DEMO en el prototipo. Cada una lleva un UUID determinista, que la sucursal de UMS trae como `mdmReferenceId` (la sucursal es la proyección de la sede de MDM).
 * Módulo sin dependencias del mock: la sesión del prototipo lo usa sin cargar `@mdm/mock`.
 */
export interface DemoBranchRecord {
  /** La sede en la especificación (`branch_id` del token). */
  readonly branchId: string;
  /** Id del establecimiento en MDM. */
  readonly recordId: string;
}

export const DEMO_BRANCH_RECORDS: readonly DemoBranchRecord[] = [
  { branchId: 'sede-callao', recordId: 'de000000-0000-4000-8000-000000000001' },
  { branchId: 'sede-lima', recordId: 'de000000-0000-4000-8000-000000000002' },
  { branchId: 'sede-paita', recordId: 'de000000-0000-4000-8000-000000000003' },
];

export function branchRecordOf(branchId: string): DemoBranchRecord | null {
  return DEMO_BRANCH_RECORDS.find((record) => record.branchId === branchId) ?? null;
}

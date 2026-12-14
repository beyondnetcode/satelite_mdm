import { UNILOG_PARTY_ID, ORG_PARTY_ID, ORG_TRANSPORTES_PARTY_ID } from './seed.ts';
import { mockUuid, type TenantRecord } from './store.ts';

/*
 * DATOS DE EJEMPLO de los Tenants (ADR-0270 1.1.0): los tres inquilinos de la suite, cada uno vinculado a su empresa del grupo
 * (D-078; D-962, enmienda del 2026-11-06), así que su nombre, su RUC y sus sedes publicados son los de la organización. Las
 * razones sociales de ORG TRANSPORTES y UNILOG son ficticias y sin confirmar (G-269) y sus RUC, inventados. Un Tenant manual,
 * con sedes propias, ya no viene en la semilla: las pruebas que lo necesitan desvinculan uno (T-09) en su propio almacén.
 */

const CREATED_AT = '2024-03-01T14:00:00.000+00:00';
const SEED_ACTOR = 'carga-inicial';

export const ORG_TENANT_ID = mockUuid('f1000000', 1);
export const ORG_TRANSPORTES_TENANT_ID = mockUuid('f1000000', 2);
export const UNILOG_TENANT_ID = mockUuid('f1000000', 3);

function audit(updatedAt: string | null) {
  return { createdAt: CREATED_AT, createdBy: SEED_ACTOR, updatedAt, updatedBy: updatedAt === null ? null : 'carmen.rios' };
}

export function createTenantSeed(): TenantRecord[] {
  return [
    {
      id: ORG_TENANT_ID,
      code: 'ORG',
      // Nació vinculado: el nombre, el RUC y las sedes publicados son los de la organización.
      name: null,
      identifier: null,
      partyId: ORG_PARTY_ID,
      parentTenantId: null,
      status: 'Active',
      branchProposalAt: null,
      branchProposalBy: null,
      version: 3,
      branches: [],
      ...audit('2026-10-31T15:00:00.000+00:00'),
    },
    {
      id: ORG_TRANSPORTES_TENANT_ID,
      code: 'ORG_TRANSPORTES',
      name: null,
      identifier: null,
      partyId: ORG_TRANSPORTES_PARTY_ID,
      parentTenantId: ORG_TENANT_ID,
      status: 'Active',
      branchProposalAt: null,
      branchProposalBy: null,
      version: 4,
      branches: [],
      ...audit('2026-10-30T18:20:00.000+00:00'),
    },
    {
      id: UNILOG_TENANT_ID,
      code: 'UNILOG',
      name: null,
      identifier: null,
      partyId: UNILOG_PARTY_ID,
      parentTenantId: ORG_TENANT_ID,
      status: 'Active',
      branchProposalAt: null,
      branchProposalBy: null,
      version: 2,
      branches: [],
      ...audit(null),
    },
  ];
}

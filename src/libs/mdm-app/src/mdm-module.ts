import { SUITE_CONTRACT_VERSION, type SystemModule } from '@suite/contracts';
import { lazy } from 'react';
import { MDM_DESCRIPTOR } from './domain/mdm-descriptor.ts';
import { MDM_BFF_BASE, MDM_ROUTE_ROOTS } from './presentation/mdm-roots.ts';
import { localizedRoleLabel } from './presentation/role-label.ts';

/**
 * MDM como sistema montable (D-026, D-044). `Entry` se carga con `React.lazy(import())`, en su propio chunk: es la
 * frontera que se convertirá en el remote de Module Federation (G-241).
 */
export const mdmModule: SystemModule = {
  ...MDM_DESCRIPTOR,
  // El nombre del rol, en el idioma actual (G-703).
  roleLabel: localizedRoleLabel,
  routeRoots: MDM_ROUTE_ROOTS,
  Entry: lazy(() => import('./mdm-entry.tsx')),
  // En la SPA todo se compila junto: el contrato es el del propio paquete.
  contractVersion: SUITE_CONTRACT_VERSION,
  bffBase: MDM_BFF_BASE,
};

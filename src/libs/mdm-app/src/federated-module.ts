import type { FederatedSystemModule } from '@suite/contracts';
import { MDM_DESCRIPTOR } from './domain/mdm-descriptor.ts';
import MdmEntry from './mdm-entry.tsx';
import { MDM_BFF_BASE, MDM_ROUTE_ROOTS } from './presentation/mdm-roots.ts';
import { localizedRoleLabel } from './presentation/role-label.ts';

/**
 * MDM como módulo de un remote de Module Federation (ADR-0246 D2, PLAN-MFE-001 F3). A diferencia de `mdmModule`,
 * `Entry` es el componente mismo y no un `React.lazy`: el remote ya es la frontera de carga (D4) y el anfitrión
 * valida que `Entry` sea un componente. `contractVersion` es la versión de `@suite/contracts` con la que compiló el
 * remote: la incrusta su build, porque `@suite/contracts` es `singleton` y en ejecución es la del anfitrión.
 *
 * Subruta propia (`@mdm/app/remote`): no se exporta desde `index.ts` para que el anfitrión (en las pruebas jsdom, `test-systems.ts`) siga cargando la entrada de
 * MDM en su propio chunk perezoso.
 */
export function mdmFederatedModule(contractVersion: string): FederatedSystemModule {
  return { ...MDM_DESCRIPTOR, roleLabel: localizedRoleLabel, routeRoots: MDM_ROUTE_ROOTS, Entry: MdmEntry, contractVersion, bffBase: MDM_BFF_BASE };
}

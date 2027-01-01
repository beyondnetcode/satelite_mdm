import type { SuiteTenantType } from '@mdm/contracts';
import { createContext, use } from 'react';
import type { MdmAction } from '../domain/permissions.ts';
import type { MdmSession } from './session-context.ts';

/*
 * DATOS DE LA PLATAFORMA (D-069). Los lugares, los puertos, la configuración regional de cada país, las unidades de medida, las categorías de servicio, los códigos tributarios, las unidades de negocio y los tipos de relación son los mismos para todos los
 * tenants: `mdm-api` solo deja cambiarlos al tenant interno, tenga el permiso que tenga la persona. Aquí se deja de ofrecer lo que
 * respondería 403 (G-732, D-102). Ocultar no es control de acceso: decide el servidor.
 */

/**
 * El tipo del tenant de la sesión, que entrega el anfitrión; `null` si no se conoce. Sin conocerlo se ofrece lo que diga el permiso,
 * como antes: así un fallo de la suite no le quita el trabajo a quien sí puede.
 */
export const MdmTenantTypeContext = createContext<SuiteTenantType | null>(null);

/** Las mismas que `MdmPolicies.InternalOnly` de `mdm-api`, con los nombres de la web. */
const INTERNAL_ONLY: ReadonlySet<MdmAction> = new Set<MdmAction>(['geography.maintain', 'geography.approve', 'port.approve', 'regional.approve', 'serviceCatalog.maintain', 'taxCatalog.maintain', 'businessUnit.maintain', 'relationshipKind.maintain']);

/** La misma sesión, sin cambiar datos de la plataforma si el tenant es un cliente. */
export function withPlatformData(session: MdmSession, tenantType: SuiteTenantType | null): MdmSession {
  if (tenantType !== 'EXTERNAL') return session;
  return {
    ...session,
    can: (action) => !INTERNAL_ONLY.has(action) && session.can(action),
    blockOf: (action) => (INTERNAL_ONLY.has(action) ? null : session.blockOf(action)),
  };
}

/** ¿El tenant es un cliente? Entonces los datos de la plataforma son para él de solo lectura. */
export function useIsClientTenant(): boolean {
  return use(MdmTenantTypeContext) === 'EXTERNAL';
}

import { createContext, use } from 'react';

/**
 * Dónde se administran los tenants (crear, editar, suspender…): la pantalla «Tenants» de la suite (D-082). La entrega el anfitrión solo
 * si la persona puede usarla; `null` en cualquier otro caso, y entonces no se ofrece.
 */
export const MdmTenantAdminContext = createContext<string | null>(null);

export const useTenantAdminUrl = (): string | null => use(MdmTenantAdminContext);

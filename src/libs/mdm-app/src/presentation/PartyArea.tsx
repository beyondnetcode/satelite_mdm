import { QueryClientProvider } from '@tanstack/react-query';
import { use, useMemo } from 'react';
import { Outlet } from 'react-router';
import { MdmGatewayContext } from '../application/gateway-context.ts';
import { InPartyApiAreaContext, PartyAreaDataContext, withServedActions } from '../application/party-api.ts';
import { MdmTenantTypeContext, withPlatformData } from '../application/platform-data.ts';
import { MdmSessionContext, useMdmSession } from '../application/session-context.ts';
import { SuiteTenantGatewayContext } from '../application/suite-tenants.ts';

/**
 * Rutas de socios de negocio, de sus catálogos y de lo demás que `mdm-api` sirve. Si `mdm-api` está detrás, cambia para ellas el origen de datos, la caché y las
 * acciones que se ofrecen; si no, son una ruta más.
 */
export function PartyArea() {
  const data = use(PartyAreaDataContext);
  const session = useMdmSession();
  const tenantType = use(MdmTenantTypeContext);
  const served = useMemo(() => withPlatformData(withServedActions(session), tenantType), [session, tenantType]);
  if (data === null) return <Outlet />;
  return (
    <InPartyApiAreaContext value={true}>
      <MdmSessionContext value={served}>
        <QueryClientProvider client={data.queryClient}>
          <MdmGatewayContext value={data.gateway}>
            <SuiteTenantGatewayContext value={data.tenants}>
              <Outlet />
            </SuiteTenantGatewayContext>
          </MdmGatewayContext>
        </QueryClientProvider>
      </MdmSessionContext>
    </InPartyApiAreaContext>
  );
}

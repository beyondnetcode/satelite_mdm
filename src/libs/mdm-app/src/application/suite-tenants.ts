import type { MdmRole, SuiteTenantGateway, SuiteTenantQuery } from '@mdm/contracts';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { createContext, use } from 'react';

/** El cliente de los tenants reales; `null` fuera del área atendida por `mdm-api`: entonces «Inquilinos» sale del simulador. */
export const SuiteTenantGatewayContext = createContext<SuiteTenantGateway | null>(null);

export function useSuiteTenantGateway(): SuiteTenantGateway {
  const gateway = use(SuiteTenantGatewayContext);
  if (gateway === null) throw new Error('useSuiteTenantGateway requiere mdm-api detrás');
  return gateway;
}

const root = (role: MdmRole) => ['mdm', role, 'suite-tenants'] as const;
const FIRST_PAGE = null as string | null;

export const suiteTenantQueries = {
  /** P-35. */
  list: (gateway: SuiteTenantGateway, role: MdmRole, query: Omit<SuiteTenantQuery, 'cursor'>) =>
    infiniteQueryOptions({
      queryKey: [...root(role), 'list', query],
      queryFn: ({ pageParam, signal }) => gateway.listSuiteTenants({ ...query, cursor: pageParam }, { signal }),
      initialPageParam: FIRST_PAGE,
      getNextPageParam: (last) => (last.hasMore ? last.nextCursor : null),
      staleTime: 0,
    }),
  /** P-36. */
  tenant: (gateway: SuiteTenantGateway, role: MdmRole, tenantId: string) =>
    queryOptions({ queryKey: [...root(role), 'detail', tenantId], queryFn: ({ signal }) => gateway.getSuiteTenant(tenantId, { signal }) }),
  /** P-32: siempre fresca, porque el nombre y el rol del socio cambian sin que cambie el vínculo. */
  company: (gateway: SuiteTenantGateway, role: MdmRole) =>
    queryOptions({ queryKey: [...root(role), 'company'], queryFn: ({ signal }) => gateway.getTenantCompany({ signal }), staleTime: 0 }),
};

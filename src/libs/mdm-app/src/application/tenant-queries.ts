import type { MdmGateway, MdmRole, Tenant, TenantQuery } from '@mdm/contracts';
import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { useMdmSession } from './session-context.ts';

/**
 * Estado de servidor del Tenant (API-MDM-001 1.0.0). El listado solo se pide al aplicar un filtro (ADR-0283) y la ficha
 * trae las sedes resueltas: su versión es el `ETag` del Tenant y de sus sedes, así que tras escribir se vuelve a leer.
 */

const root = (role: MdmRole) => ['mdm', role, 'tenants'] as const;

export const tenantQueries = {
  /** T-01: una página por cursor con los filtros aplicados. */
  list: (gateway: MdmGateway, role: MdmRole, query: TenantQuery) =>
    queryOptions({
      queryKey: [...root(role), 'list', query],
      queryFn: ({ signal }) => gateway.listTenants(query, { signal }),
      staleTime: 0,
    }),
  /** T-03: la ficha con sus sedes. */
  tenant: (gateway: MdmGateway, role: MdmRole, tenantId: string) =>
    queryOptions({
      queryKey: [...root(role), 'detail', tenantId],
      queryFn: ({ signal }) => gateway.getTenant(tenantId, { signal }),
    }),
};

export interface TenantCache {
  /** Vuelve a leer la ficha del servidor, sin caché: su versión es el `If-Match` de lo siguiente. */
  readonly reload: () => Promise<Tenant>;
  /** Tras escribir: refresca la ficha y marca el listado como desactualizado (y la organización, que no cambia). */
  readonly afterWrite: () => Promise<void>;
}

export function useTenantCache(tenantId: string): TenantCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(() => {
    const tenant = tenantQueries.tenant(gateway, role, tenantId);
    return {
      reload: () => queryClient.query({ ...tenant, staleTime: 0 }),
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: root(role) });
      },
    };
  }, [queryClient, gateway, role, tenantId]);
}

import { SHIPPING_LINE_ROLE, type MdmGateway, type MdmRole, type PartySummary, type ProductDetail, type VesselDetail } from '@mdm/contracts';
import { infiniteQueryOptions, queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { productQueryOf, vesselQueryOf, type ProductSearch, type VesselSearch } from '../domain/vessel-product-search.ts';
import { useMdmGateway } from './gateway-context.ts';
import { nextCursorOf } from './port-queries.ts';
import { useMdmSession } from './session-context.ts';

/**
 * Estado de servidor de «Naves» y «Productos» (API-MDM-005 0.8.0, PROP-MDM-009 §9.1): VS-01 y PD-01 por cursor (solo con un filtro,
 * ADR-0283), las fichas VS-03 y PD-03 (para recargar la versión ante un `412`) y el combobox de navieras (P-01 con `SHIPPING_LINE`).
 */

export const vesselProductKeys = {
  vessels: (role: MdmRole) => ['mdm', role, 'logistics', 'vessels'] as const,
  products: (role: MdmRole) => ['mdm', role, 'logistics', 'products'] as const,
};

const PICKER_LIMIT = 8;
const FIRST_CURSOR: string | null = null;

export const vesselProductQueries = {
  vessels: (gateway: MdmGateway, role: MdmRole, search: VesselSearch) =>
    infiniteQueryOptions({
      queryKey: [...vesselProductKeys.vessels(role), 'search', search],
      queryFn: ({ pageParam, signal }) => gateway.listVessels(vesselQueryOf(search, pageParam), { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    }),
  vessel: (gateway: MdmGateway, role: MdmRole, vesselId: string) =>
    queryOptions({ queryKey: [...vesselProductKeys.vessels(role), 'detail', vesselId], queryFn: ({ signal }) => gateway.getVessel(vesselId, { signal }), staleTime: 0, retry: false }),
  products: (gateway: MdmGateway, role: MdmRole, search: ProductSearch) =>
    infiniteQueryOptions({
      queryKey: [...vesselProductKeys.products(role), 'search', search],
      queryFn: ({ pageParam, signal }) => gateway.listProducts(productQueryOf(search, pageParam), { signal }),
      initialPageParam: FIRST_CURSOR,
      getNextPageParam: nextCursorOf,
    }),
  product: (gateway: MdmGateway, role: MdmRole, productId: string) =>
    queryOptions({ queryKey: [...vesselProductKeys.products(role), 'detail', productId], queryFn: ({ signal }) => gateway.getProduct(productId, { signal }), staleTime: 0, retry: false }),
  /** Navieras del combobox (P-01): organizaciones activas con `SHIPPING_LINE` vigente hoy; una que perdió el rol no se ofrece. */
  shippingLines: (gateway: MdmGateway, role: MdmRole, text: string) =>
    queryOptions({
      queryKey: ['mdm', role, 'party-search', 'shipping-lines', text],
      queryFn: async ({ signal }): Promise<readonly PartySummary[]> => {
        const page = await gateway.listParties(
          { search: text, roleTypeCode: null, roleTypeCodes: [SHIPPING_LINE_ROLE], asOf: null, status: 'Active', type: 'ORGANIZATION', identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: PICKER_LIMIT },
          { signal },
        );
        return page.items;
      },
      staleTime: 30_000,
    }),
};

/** Caché de una nave o un producto abierto en un formulario: ficha fresca y refresco de las listas tras escribir. */
export interface VesselProductCache {
  readonly reloadVessel: (vesselId: string) => Promise<VesselDetail | null>;
  readonly reloadProduct: (productId: string) => Promise<ProductDetail | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useVesselProductCache(): VesselProductCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useMemo(
    () => ({
      reloadVessel: async (vesselId: string) => {
        try {
          return await queryClient.query(vesselProductQueries.vessel(gateway, role, vesselId));
        } catch {
          return null;
        }
      },
      reloadProduct: async (productId: string) => {
        try {
          return await queryClient.query(vesselProductQueries.product(gateway, role, productId));
        } catch {
          return null;
        }
      },
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: vesselProductKeys.vessels(role) });
        await queryClient.invalidateQueries({ queryKey: vesselProductKeys.products(role) });
      },
    }),
    [queryClient, gateway, role],
  );
}

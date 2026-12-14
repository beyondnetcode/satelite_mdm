import type {
  ContainerSize,
  ContainerTechnology,
  ContainerType,
  DangerousGoodsClass,
  DangerousGoodsDivision,
  LogisticsCatalogItem,
  MdmGateway,
  OperationRegime,
  OperationType,
  ProductType,
  ShipmentType,
} from '@mdm/contracts';
import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Estado de servidor de los catálogos de operación logística (API-MDM-005 0.6.0: OT-01, RG-01, CT-01, CZ-01, CX-01, DG-01 y DD-01):
 * catálogos pequeños que se leen enteros al abrir (exentos del filtro mínimo, D-090), con los inactivos, porque la
 * interfaz los suma o los quita sin otra consulta (RC-01). Se invalidan juntos tras cada escritura: son pocas filas y el
 * régimen se pinta en la fila de cada tipo de operación.
 */

export const LOGISTICS_KEY = ['mdm', 'logistics'] as const;

export const logisticsQueries = {
  /** P-CEX-01, pestaña «Tipos de operación». */
  operationTypes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'operation-types'],
      queryFn: ({ signal }) => gateway.listOperationTypes({ includeInactive: true, asOf: null }, { signal }),
      staleTime: 0,
    }),
  /** P-CEX-02, pestaña «Regímenes», y el combo «Régimen» del tipo: de todos los países. */
  operationRegimes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'operation-regimes'],
      queryFn: ({ signal }) => gateway.listOperationRegimes({ includeInactive: true, countryCode: null }, { signal }),
      staleTime: 0,
    }),
  /** P-CEX-03, pestaña «Tipos». */
  containerTypes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'container-types'],
      queryFn: ({ signal }) => gateway.listContainerTypes({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** P-CEX-03, pestaña «Tamaños», con el TEU que calcula el servidor. */
  containerSizes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'container-sizes'],
      queryFn: ({ signal }) => gateway.listContainerSizes({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** P-CEX-03, pestaña «Tecnologías». */
  containerTechnologies: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'container-technologies'],
      queryFn: ({ signal }) => gateway.listContainerTechnologies({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** «Tipos de producto y de embarque», pestaña «Tipos de producto» (PT-01, propuesta 0.7.0). */
  productTypes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'product-types'],
      queryFn: ({ signal }) => gateway.listProductTypes({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** «Tipos de producto y de embarque», pestaña «Tipos de embarque» (ST-01, propuesta 0.7.0). */
  shipmentTypes: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'shipment-types'],
      queryFn: ({ signal }) => gateway.listShipmentTypes({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** «Clases IMO», pestaña «Categorías» y los indicadores (DG-01): las nueve, con sus conteos de IMO. */
  dangerousGoodsClasses: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'dangerous-goods-classes'],
      queryFn: ({ signal }) => gateway.listDangerousGoodsClasses({ includeInactive: true }, { signal }),
      staleTime: 0,
    }),
  /** «Clases IMO», pestaña «IMO» (DD-01): todos, de todas las categorías; el filtro por categoría es local. */
  dangerousGoodsDivisions: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: [...LOGISTICS_KEY, 'dangerous-goods-divisions'],
      queryFn: ({ signal }) => gateway.listDangerousGoodsDivisions({ classCode: null, includeInactive: true }, { signal }),
      staleTime: 0,
    }),
};

export interface LogisticsCache {
  /** Vuelve a leer el catálogo sin caché y devuelve el tipo, o `null` si ya no existe o no se pudo leer. */
  readonly reloadOperationType: (code: string) => Promise<OperationType | null>;
  readonly reloadOperationRegime: (code: string) => Promise<OperationRegime | null>;
  readonly reloadContainerType: (code: string) => Promise<ContainerType | null>;
  readonly reloadContainerSize: (code: string) => Promise<ContainerSize | null>;
  readonly reloadContainerTechnology: (code: string) => Promise<ContainerTechnology | null>;
  readonly reloadProductType: (code: string) => Promise<ProductType | null>;
  readonly reloadShipmentType: (code: string) => Promise<ShipmentType | null>;
  readonly reloadDangerousGoodsClass: (code: string) => Promise<DangerousGoodsClass | null>;
  readonly reloadDangerousGoodsDivision: (code: string) => Promise<DangerousGoodsDivision | null>;
  readonly afterWrite: () => Promise<void>;
}

/** Lee el catálogo sin caché y devuelve el registro, o `null` si ya no existe o no se pudo leer. */
async function freshItem<T extends LogisticsCatalogItem>(read: () => Promise<{ readonly items: readonly T[] }>, code: string): Promise<T | null> {
  try {
    return (await read()).items.find((item) => item.code === code) ?? null;
  } catch {
    return null;
  }
}

export function useLogisticsCache(): LogisticsCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reloadOperationType: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.operationTypes(gateway), staleTime: 0 }), code),
      reloadOperationRegime: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.operationRegimes(gateway), staleTime: 0 }), code),
      reloadContainerType: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.containerTypes(gateway), staleTime: 0 }), code),
      reloadContainerSize: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.containerSizes(gateway), staleTime: 0 }), code),
      reloadContainerTechnology: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.containerTechnologies(gateway), staleTime: 0 }), code),
      reloadProductType: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.productTypes(gateway), staleTime: 0 }), code),
      reloadShipmentType: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.shipmentTypes(gateway), staleTime: 0 }), code),
      reloadDangerousGoodsClass: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.dangerousGoodsClasses(gateway), staleTime: 0 }), code),
      reloadDangerousGoodsDivision: (code: string) => freshItem(() => queryClient.query({ ...logisticsQueries.dangerousGoodsDivisions(gateway), staleTime: 0 }), code),
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: LOGISTICS_KEY });
      },
    }),
    [queryClient, gateway],
  );
}

export type LoadedCatalogItem<T> = LoadedItem<T>;

/** Versión cargada de un registro abierto en un diálogo: no sigue a la caché (el servidor responde `412`). */
export function useLoadedCatalogItem<T extends { readonly version: number }>(item: T, read: () => Promise<T | null>): LoadedCatalogItem<T> {
  return useLoadedItem(item.version, read);
}

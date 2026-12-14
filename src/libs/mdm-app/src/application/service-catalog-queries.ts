import type { MdmGateway, ServiceCatalogCreatedResponse, ServiceCatalogEntry, ServiceCatalogList, UnitOfMeasure, WriteResult } from '@mdm/contracts';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';
import { toServiceCategoryInput, toUnitOfMeasureInput, type ServiceCatalogDraft, type ServiceCatalogItem, type ServiceCatalogKind } from '../domain/service-catalog-form.ts';
import { useMdmGateway } from './gateway-context.ts';
import { serviceQueries } from './service-queries.ts';
import { useLoadedItem, type LoadedItem } from './loaded-item.ts';

/**
 * Estado de servidor de las pantallas «Categorías de servicio» y «Unidades de medida» (SC-01, SC-02 y SC-06 a SC-15,
 * PROPUESTA). Las pantallas leen la lista completa, con las desactivadas, en la MISMA clave que los selectores del
 * maestro de servicios: tras escribir se invalida la raíz del catálogo y el campo «Categoría» o «Unidad de medida» del
 * alta y la edición de un servicio deja de ofrecer lo desactivado sin recargar la página.
 */

/** Raíz de las consultas de cada catálogo (la de `serviceQueries.categories` y `serviceQueries.units`). */
export const SERVICE_CATALOG_KEYS = {
  categories: ['mdm', 'catalogs', 'service-categories'],
  units: ['mdm', 'catalogs', 'units-of-measure'],
} as const satisfies Readonly<Record<ServiceCatalogKind, readonly string[]>>;

/** Lista de la pantalla: completa (catálogo acotado, exento del filtro mínimo) y siempre fresca al entrar. */
export function useServiceCategoryScreen(): UseQueryResult<ServiceCatalogList<ServiceCatalogEntry>> {
  const gateway = useMdmGateway();
  return useQuery({ ...serviceQueries.categories(gateway, true), staleTime: 0 });
}

export function useUnitOfMeasureScreen(): UseQueryResult<ServiceCatalogList<UnitOfMeasure>> {
  const gateway = useMdmGateway();
  return useQuery({ ...serviceQueries.units(gateway, true), staleTime: 0 });
}

/** Escrituras de un catálogo, con el borrador ya validado: el cuerpo lo arma el dominio. */
export interface ServiceCatalogWrites {
  readonly create: (draft: ServiceCatalogDraft) => Promise<ServiceCatalogCreatedResponse>;
  readonly change: (code: string, draft: ServiceCatalogDraft, version: number) => Promise<WriteResult>;
  readonly activate: (code: string, version: number) => Promise<WriteResult>;
  readonly deactivate: (code: string, version: number) => Promise<WriteResult>;
}

export interface ServiceCatalogCache<T extends ServiceCatalogItem> {
  readonly kind: ServiceCatalogKind;
  readonly writes: ServiceCatalogWrites;
  /** Lee el elemento sin caché (SC-06 o SC-11) y lo devuelve, o `null` si ya no existe o no se pudo leer. */
  readonly reload: (code: string) => Promise<T | null>;
  readonly afterWrite: () => Promise<void>;
}

function categoryWrites(gateway: MdmGateway): ServiceCatalogWrites {
  return {
    create: (draft) => gateway.createServiceCategory(toServiceCategoryInput(draft)),
    change: (code, draft, version) => gateway.changeServiceCategory(code, { ...toServiceCategoryInput(draft), code }, version),
    activate: (code, version) => gateway.activateServiceCategory(code, version),
    deactivate: (code, version) => gateway.deactivateServiceCategory(code, version),
  };
}

function unitWrites(gateway: MdmGateway): ServiceCatalogWrites {
  return {
    create: (draft) => gateway.createUnitOfMeasure(toUnitOfMeasureInput(draft)),
    change: (code, draft, version) => gateway.changeUnitOfMeasure(code, { ...toUnitOfMeasureInput(draft), code }, version),
    activate: (code, version) => gateway.activateUnitOfMeasure(code, version),
    deactivate: (code, version) => gateway.deactivateUnitOfMeasure(code, version),
  };
}

/** Lectura fresca por código: un fallo (también el `404`) es `null`, y quien llama decide qué decir. */
async function readOrNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

export function useServiceCategoryCache(): ServiceCatalogCache<ServiceCatalogEntry> {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      kind: 'categories',
      writes: categoryWrites(gateway),
      reload: (code: string) => readOrNull(() => gateway.getServiceCategory(code)),
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: SERVICE_CATALOG_KEYS.categories });
      },
    }),
    [queryClient, gateway],
  );
}

export function useUnitOfMeasureCache(): ServiceCatalogCache<UnitOfMeasure> {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      kind: 'units',
      writes: unitWrites(gateway),
      reload: (code: string) => readOrNull(() => gateway.getUnitOfMeasure(code)),
      afterWrite: async () => {
        await queryClient.invalidateQueries({ queryKey: SERVICE_CATALOG_KEYS.units });
      },
    }),
    [queryClient, gateway],
  );
}

export type LoadedServiceCatalogItem<T extends ServiceCatalogItem> = LoadedItem<T>;

/** Versión cargada de un elemento abierto en un diálogo: no sigue a la caché (el servidor responde `412`). */
export function useLoadedServiceCatalogItem<T extends ServiceCatalogItem>(item: T, cache: ServiceCatalogCache<T>): LoadedServiceCatalogItem<T> {
  return useLoadedItem(item.version, () => cache.reload(item.code));
}

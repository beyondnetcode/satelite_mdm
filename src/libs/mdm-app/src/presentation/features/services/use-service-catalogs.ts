import type { DetractionCode, PartyRoleType, ServiceCatalogEntry, TaxAffectationType, UnitOfMeasure } from '@mdm/contracts';
import type { SelectOption } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { mdmQueries } from '../../../application/queries.ts';
import { serviceQueries, useServiceGateway } from '../../../application/service-queries.ts';
import { DEFAULT_COUNTRY } from '../../../domain/service-form.ts';

/**
 * Catálogos que nombran los códigos del servicio (SC-01 a SC-05 y los tipos de rol de C-02). Se leen con los
 * desactivados, porque un servicio puede conservar un código que ya no se ofrece; lo que se ofrece para elegir son solo
 * los activos (`options`). Los catálogos son dato, nunca una lista fija (G-682).
 */
export interface ServiceCatalogs {
  readonly ready: boolean;
  readonly error: unknown;
  readonly retry: () => void;
  readonly categories: ReadonlyMap<string, ServiceCatalogEntry>;
  readonly units: ReadonlyMap<string, UnitOfMeasure>;
  readonly profiles: ReadonlyMap<string, ServiceCatalogEntry>;
  readonly affectations: ReadonlyMap<string, TaxAffectationType>;
  readonly detractions: ReadonlyMap<string, DetractionCode>;
  readonly roleTypes: ReadonlyMap<string, PartyRoleType>;
}

function byCode<T extends { readonly code: string }>(items: readonly T[] | undefined): ReadonlyMap<string, T> {
  return new Map((items ?? []).map((item) => [item.code, item]));
}

export function useServiceCatalogs(): ServiceCatalogs {
  const { gateway } = useServiceGateway();
  const categories = useQuery(serviceQueries.categories(gateway, true));
  const units = useQuery(serviceQueries.units(gateway, true));
  const profiles = useQuery(serviceQueries.profiles(gateway, true));
  const affectations = useQuery(serviceQueries.affectations(gateway, DEFAULT_COUNTRY, true));
  const detractions = useQuery(serviceQueries.detractions(gateway, DEFAULT_COUNTRY, true));
  const roleTypes = useQuery(mdmQueries.roleTypes(gateway));
  const all = [categories, units, profiles, affectations, detractions, roleTypes];
  const failed = all.find((query) => query.isError);
  // Catálogos acotados (decenas de filas): se indexan en cada render, sin memorizar a mano.
  return {
    ready: all.every((query) => query.isSuccess),
    error: failed?.error ?? null,
    retry: () => {
      for (const query of all) if (query.isError) void query.refetch();
    },
    categories: byCode(categories.data?.items),
    units: byCode(units.data?.items),
    profiles: byCode(profiles.data?.items),
    affectations: byCode(affectations.data?.items),
    detractions: byCode(detractions.data?.items),
    roleTypes: byCode(roleTypes.data?.items),
  };
}

/** Opciones de un selector: solo los activos, con el código para distinguirlos. */
export function activeOptions<T extends { readonly code: string; readonly name: string; readonly isActive: boolean }>(catalog: ReadonlyMap<string, T>): SelectOption[] {
  return [...catalog.values()].filter((item) => item.isActive).map((item) => ({ id: item.code, name: item.name }));
}

/** Nombre de un código, o el propio código si el catálogo no lo tiene. */
export function nameOf(catalog: ReadonlyMap<string, { readonly name: string }>, code: string | null): string | null {
  if (code === null) return null;
  return catalog.get(code)?.name ?? code;
}

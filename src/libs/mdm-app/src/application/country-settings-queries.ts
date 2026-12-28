import type { CountrySettings, MdmGateway } from '@mdm/contracts';
import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';

const LIST_KEY = ['mdm', 'catalogs', 'regional-settings'] as const;

/** RS-01 (API-MDM-006): los países con configuración regional; son pocos y se leen enteros. */
export const countrySettingsQueries = {
  all: (gateway: MdmGateway) => queryOptions({ queryKey: LIST_KEY, queryFn: ({ signal }) => gateway.listCountrySettings({ signal }) }),
};

export interface CountrySettingsCache {
  /** Lee la lista sin caché y devuelve la del país: `null` si aún no la tiene; `undefined` si no se pudo leer. */
  readonly reload: (countryCode: string) => Promise<CountrySettings | null | undefined>;
  readonly afterWrite: () => Promise<void>;
}

export function useCountrySettingsCache(): CountrySettingsCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (countryCode) => {
        try {
          const { items } = await queryClient.query({ ...countrySettingsQueries.all(gateway), staleTime: 0 });
          return items.find((item) => item.countryCode === countryCode) ?? null;
        } catch {
          return undefined;
        }
      },
      afterWrite: () => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
    }),
    [queryClient, gateway],
  );
}

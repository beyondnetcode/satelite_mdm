import type { Currency, MdmGateway } from '@mdm/contracts';
import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useMdmGateway } from './gateway-context.ts';

const LIST_KEY = ['mdm', 'catalogs', 'currencies'] as const;

/** RS-04 (API-MDM-006): las monedas son pocas y cambian poco; se leen enteras, con las inactivas, y cada pantalla filtra. */
export const currencyQueries = {
  all: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: LIST_KEY,
      queryFn: ({ signal }) => gateway.listCurrencies({ includeInactive: true }, { signal }),
      staleTime: 5 * 60_000,
    }),
};

export interface CurrencyCache {
  /** Lee la lista sin caché y devuelve la moneda: `null` si ya no está o no se pudo leer. */
  readonly reload: (code: string) => Promise<Currency | null>;
  readonly afterWrite: () => Promise<void>;
}

export function useCurrencyCache(): CurrencyCache {
  const queryClient = useQueryClient();
  const gateway = useMdmGateway();
  return useMemo(
    () => ({
      reload: async (code) => {
        try {
          const { items } = await queryClient.query({ ...currencyQueries.all(gateway), staleTime: 0 });
          return items.find((item) => item.code === code) ?? null;
        } catch {
          return null;
        }
      },
      afterWrite: () => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
    }),
    [queryClient, gateway],
  );
}

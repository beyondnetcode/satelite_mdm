import type { MdmGateway } from '@mdm/contracts';
import { queryOptions } from '@tanstack/react-query';

/** RS-04 (API-MDM-006): las monedas son pocas y cambian poco; se leen enteras, con las inactivas, y cada pantalla filtra. */
export const currencyQueries = {
  all: (gateway: MdmGateway) =>
    queryOptions({
      queryKey: ['mdm', 'catalogs', 'currencies'],
      queryFn: ({ signal }) => gateway.listCurrencies({ includeInactive: true }, { signal }),
      staleTime: 5 * 60_000,
    }),
};

import type { CountrySummary } from '@mdm/contracts';
import { useQuery } from '@tanstack/react-query';
import { useMdmGateway } from './gateway-context.ts';
import { mdmQueries } from './queries.ts';
import { useMdmSession } from './session-context.ts';

/** Nombre en español del país en Geografía; lo que Geografía no conoce (o aún no cargó) se muestra con su código. */
export function countryNameIn(countries: readonly CountrySummary[] | undefined, code: string): string {
  return countries?.find((country) => country.alpha2 === code)?.officialName ?? code;
}

/** Función «código → nombre» sobre los países de Geografía (G-761, U6: no se escriben a mano). */
export function useCountryName(): (code: string) => string {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const countries = useQuery(mdmQueries.countries(gateway, role));
  const items = countries.data?.items;
  return (code) => countryNameIn(items, code);
}

/**
 * Función «código de esquema → nombre» del catálogo C-01, con los desactivados: un identificador ya registrado de un
 * esquema desactivado se sigue rotulando con su nombre. Lo que el catálogo no ofrece se muestra con su código.
 */
export function useSchemeName(): (schemeCode: string) => string {
  const gateway = useMdmGateway();
  const schemes = useQuery(mdmQueries.identifierSchemeNames(gateway));
  const items = schemes.data?.items;
  return (schemeCode) => items?.find((scheme) => scheme.code === schemeCode)?.name ?? schemeCode;
}

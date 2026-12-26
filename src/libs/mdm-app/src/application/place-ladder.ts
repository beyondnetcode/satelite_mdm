import { problemFrom, type AddressFormat, type TerritorialLevel, type TerritorialSchema } from '@mdm/contracts';
import { useQuery } from '@tanstack/react-query';
import { useMdmGateway } from './gateway-context.ts';
import { useMdmSession } from './session-context.ts';

const COUNTRY = /^[A-Z]{2}$/;

/** Estado de la escalera territorial del país, como unión: cada caso que la pantalla pinta tiene el suyo. */
export type Ladder =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly error: unknown; readonly retry: () => void }
  /** El país no declaró escalera o ninguno de sus niveles sirve de dirección: ciudad y región como texto libre sin catálogo. */
  | { readonly kind: 'free' }
  | { readonly kind: 'levels'; readonly levels: readonly TerritorialLevel[] };

/** Niveles desde el 1 hasta el de dirección (`isAddressLevel`); `null` si la escalera no tiene ninguno. */
function levelsUpToAddress(schema: TerritorialSchema): readonly TerritorialLevel[] | null {
  const addressIndex = schema.levels.findIndex((level) => level.isAddressLevel);
  return addressIndex < 0 ? null : schema.levels.slice(0, addressIndex + 1);
}

/**
 * Escalera territorial del país de la dirección (CO-04). De ella, y no del literal «PE», sale si el lugar es obligatorio
 * (G-781): lo es cuando el país declara una escalera con nivel de dirección. Misma clave de caché en toda la interfaz.
 */
export function useLadder(countryCode: string): Ladder {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const valid = COUNTRY.test(countryCode);
  const schema = useQuery({
    queryKey: ['mdm', role, 'geo', 'territorial-schema', countryCode],
    queryFn: ({ signal }) => gateway.getTerritorialSchema(countryCode, { signal }),
    enabled: valid,
    // `404` es una respuesta (país sin escalera), no un fallo transitorio: no se reintenta.
    retry: false,
  });
  if (!valid) return { kind: 'idle' };
  if (schema.isPending) return { kind: 'loading' };
  if (schema.isError) {
    // `404`: país que no declaró escalera (`geo.country.schema_not_declared`) o que el catálogo no conoce (`common.not_found`).
    return problemFrom(schema.error)?.status === 404 ? { kind: 'free' } : { kind: 'error', error: schema.error, retry: () => void schema.refetch() };
  }
  const levels = levelsUpToAddress(schema.data);
  return levels === null ? { kind: 'free' } : { kind: 'levels', levels };
}

/**
 * Formato de dirección del país (CO-08): qué se exige y cómo se llama cada parte. `null` mientras carga o si no se pudo leer: no
 * bloquea el formulario, porque el servidor lo vuelve a comprobar.
 */
export function useAddressFormat(countryCode: string): AddressFormat | null {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const format = useQuery({
    queryKey: ['mdm', role, 'geo', 'address-format', countryCode],
    queryFn: ({ signal }) => gateway.getAddressFormat(countryCode, { signal }),
    enabled: COUNTRY.test(countryCode),
    retry: false,
  });
  return format.data ?? null;
}

import type { PlaceType } from '@mdm/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';

/** Tipo de lugar en español: el valor del contrato es un identificador en inglés y no se muestra (G-761, U10). */
export const PLACE_TYPE_NAME: Readonly<Record<PlaceType, string>> = {
  Country: 'País',
  AdministrativeDivision: 'División administrativa',
  Locality: 'Localidad',
  TradeLocation: 'Lugar de comercio exterior',
};

/**
 * Nombre de cada sistema de códigos («Ubigeo INEI») para mostrarlo en lugar de su código técnico (`UBIGEO-INEI`,
 * observación 11). Mientras carga o si falla, devuelve el propio código: la ficha nunca queda sin etiqueta.
 */
export function useSchemeName(): (schemeCode: string) => string {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const schemes = useQuery({
    queryKey: ['mdm', role, 'geo', 'code-schemes', 'all'],
    queryFn: ({ signal }) => gateway.listCodeSchemes({ countryCode: null, appliesTo: null, includeInactive: true }, { signal }),
    staleTime: 10 * 60_000,
  });
  return (schemeCode) => schemes.data?.items.find((scheme) => scheme.code === schemeCode)?.name ?? schemeCode;
}

/** `^[0-9]{5}$` → «5 dígitos»; `^[0-9]{4,6}$` → «de 4 a 6 dígitos». */
const DIGITS = /^\^(?:\[0-9\]|\\d)\{(\d+)(?:,(\d+))?\}\$$/;
/** `^[A-Z]{3}$` → «3 letras». */
const LETTERS = /^\^\[A-Z\]\{(\d+)(?:,(\d+))?\}\$$/;
/** `^[A-Z0-9]{5,8}$` → «de 5 a 8 letras o dígitos». */
const MIXED = /^\^\[A-Z0-9\]\{(\d+)(?:,(\d+))?\}\$$/;

function lengthWords(min: string, max: string | undefined, singular: string, plural: string): string {
  if (max === undefined) return min === '1' ? `1 ${singular}` : `${min} ${plural}`;
  return `de ${min} a ${max} ${plural}`;
}

/**
 * El patrón del código postal en palabras («5 dígitos»), o `null` si no es una de las formas habituales: la ficha
 * muestra entonces «formato propio del país» y deja la expresión técnica como detalle secundario (observación 11).
 */
export function describePostalCodePattern(pattern: string | null): string | null {
  if (pattern === null) return null;
  const digits = DIGITS.exec(pattern);
  if (digits?.[1] !== undefined) return lengthWords(digits[1], digits[2], 'dígito', 'dígitos');
  const letters = LETTERS.exec(pattern);
  if (letters?.[1] !== undefined) return lengthWords(letters[1], letters[2], 'letra', 'letras');
  const mixed = MIXED.exec(pattern);
  if (mixed?.[1] !== undefined) return lengthWords(mixed[1], mixed[2], 'letra o dígito', 'letras o dígitos');
  return null;
}

/**
 * Nombre local del nivel («Departamento», «Distrito») según la escalera de cada país; sin escalera declarada o sin
 * respuesta, «Nivel N». El país (nivel 0) es «País».
 */
export function useLevelLabel(countryCodes: readonly string[]): (countryCode: string, level: number | null) => string {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const distinct = [...new Set(countryCodes)];
  const schemas = useQueries({
    queries: distinct.map((countryCode) => ({
      queryKey: ['mdm', role, 'geo', 'territorial-schema', countryCode],
      queryFn: ({ signal }: { signal: AbortSignal }) => gateway.getTerritorialSchema(countryCode, { signal }),
      // `404` es «sin escalera declarada»: no se reintenta.
      retry: false,
      staleTime: 5 * 60_000,
    })),
  });
  return (countryCode, level) => {
    if (level === null) return '—';
    if (level === 0) return 'País';
    const index = distinct.indexOf(countryCode);
    const label = index < 0 ? undefined : schemas[index]?.data?.levels.find((item) => item.order === level)?.localLabel;
    return label ?? `Nivel ${String(level)}`;
  };
}

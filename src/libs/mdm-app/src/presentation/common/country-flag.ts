const ALPHA2 = /^[A-Z]{2}$/;
/** Distancia entre «A» y el primer símbolo indicador regional (U+1F1E6). */
const REGIONAL_INDICATOR_OFFSET = 0x1f1e6 - 'A'.charCodeAt(0);

/**
 * Bandera de un país a partir de su código ISO 3166-1 alfa-2, con los símbolos indicadores regionales de Unicode: la
 * plataforma la pinta sin imágenes ni dependencias. Es decorativa (el nombre del país la acompaña siempre) y devuelve
 * `''` si el código no tiene la forma de un alfa-2.
 */
export function countryFlag(alpha2: string): string {
  if (!ALPHA2.test(alpha2)) return '';
  return String.fromCodePoint(alpha2.charCodeAt(0) + REGIONAL_INDICATOR_OFFSET, alpha2.charCodeAt(1) + REGIONAL_INDICATOR_OFFSET);
}

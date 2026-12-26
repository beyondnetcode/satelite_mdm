import { COUNTRY_CODES } from '@mdm/contracts';

/** El nombre del país en el idioma de quien mira, según la norma (CLDR): no se lee de Geografía, que habla de lugares (D-070). */
export function countryName(countryCode: string, locale: string): string {
  return new Intl.DisplayNames(locale, { type: 'region' }).of(countryCode) ?? countryCode;
}

/** Los países de ISO 3166-1 que no están en `taken`, por nombre. */
export function countriesExcept(taken: readonly string[], locale: string): ReadonlyArray<{ readonly id: string; readonly name: string }> {
  const names = new Intl.DisplayNames(locale, { type: 'region' });
  return COUNTRY_CODES.filter((code) => !taken.includes(code))
    .map((code) => ({ id: code, name: `${names.of(code) ?? code} (${code})` }))
    .toSorted((a, b) => a.name.localeCompare(b.name, locale));
}

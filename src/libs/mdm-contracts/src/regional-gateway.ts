import type { ExpectedVersion, ReadOptions, WriteResult } from './gateway.ts';
import type { CountrySettings, CountrySettingsInput, CountrySettingsList, CurrencyFilter, CurrencyInput, CurrencyList, RegisterCurrencyRequest, RegisteredCurrency } from './regional.ts';

/**
 * Puerto de la configuración regional (API-MDM-006, D-070), con permisos propios: `regional.read` y `regional.approve`. Es dato de la
 * plataforma: lo lee cualquier tenant y solo lo cambia el interno (D-069).
 */
export interface RegionalGateway {
  /** RS-01: los países que ya la tienen, enteros. */
  listCountrySettings(options?: ReadOptions): Promise<CountrySettingsList>;
  /** RS-02: `404` `common.not_found` si el código no es de ISO 3166-1 o el país aún no la tiene. */
  getCountrySettings(countryCode: string, options?: ReadOptions): Promise<CountrySettings>;
  /** RS-03. `ifMatch` nulo es la primera declaración (`If-None-Match: *`): `412` si ya la tenía. */
  saveCountrySettings(countryCode: string, input: CountrySettingsInput, ifMatch: ExpectedVersion | null): Promise<WriteResult>;
  /** RS-04: monedas de ISO 4217; catálogo pequeño, entero. */
  listCurrencies(filter: CurrencyFilter, options?: ReadOptions): Promise<CurrencyList>;
  /** RS-05: nace activa. `409` si otra, aunque esté desactivada, tiene ese código o ese número. */
  registerCurrency(request: RegisterCurrencyRequest): Promise<RegisteredCurrency>;
  /** RS-06: vale también con la moneda desactivada. */
  changeCurrency(code: string, input: CurrencyInput, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** RS-07: `409` `currency.in_use` mientras un país la tenga en su configuración regional. */
  deactivateCurrency(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
  /** RS-08. */
  activateCurrency(code: string, ifMatch: ExpectedVersion): Promise<WriteResult>;
}

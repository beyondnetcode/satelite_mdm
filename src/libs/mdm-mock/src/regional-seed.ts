import type { CountryRegionInput, Currency } from '@mdm/contracts';

/*
 * MDM multipaís (D-068). Monedas: códigos y decimales de ISO 4217. Lo regional de cada país son los mismos valores que propone la «Región»
 * de SSM (`suite-studio/src/admin/region.ts`), más China; los confirma el responsable de Geografía (G-729).
 */

const currency = (code: string, numericCode: string, name: string, minorUnits = 2): Currency => ({ code, numericCode, name, minorUnits, isActive: true, version: 1 });

export const CURRENCIES: readonly Currency[] = [
  currency('ARS', '032', 'Peso argentino'),
  currency('BOB', '068', 'Boliviano'),
  currency('BRL', '986', 'Real brasileño'),
  currency('CLP', '152', 'Peso chileno', 0),
  currency('CNY', '156', 'Yuan'),
  currency('COP', '170', 'Peso colombiano'),
  currency('EUR', '978', 'Euro'),
  currency('JPY', '392', 'Yen', 0),
  currency('MXN', '484', 'Peso mexicano'),
  currency('PEN', '604', 'Sol'),
  currency('PYG', '600', 'Guaraní', 0),
  currency('USD', '840', 'Dólar estadounidense'),
  currency('UYU', '858', 'Peso uruguayo'),
  // Una inactiva, para ver cómo se comporta lo que ya no se ofrece.
  { ...currency('PAB', '590', 'Balboa'), isActive: false },
];

const METRIC = { measurementSystem: 'metric', weekStart: 1, clockCycle: 'h23' } as const;

export const COUNTRY_REGIONS: Readonly<Record<string, CountryRegionInput>> = {
  AR: { ...METRIC, currencyCodes: ['ARS', 'USD'], timeZones: ['America/Argentina/Buenos_Aires', 'America/Argentina/Cordoba', 'America/Argentina/Mendoza', 'America/Argentina/Salta', 'America/Argentina/Ushuaia'], formatLocale: 'es-AR' },
  BO: { ...METRIC, currencyCodes: ['BOB', 'USD'], timeZones: ['America/La_Paz'], formatLocale: 'es-BO' },
  BR: { ...METRIC, weekStart: 7, currencyCodes: ['BRL', 'USD'], timeZones: ['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza', 'America/Recife', 'America/Belem', 'America/Cuiaba', 'America/Porto_Velho', 'America/Rio_Branco', 'America/Noronha'], formatLocale: 'pt-BR' },
  CL: { ...METRIC, currencyCodes: ['CLP', 'USD'], timeZones: ['America/Santiago', 'America/Punta_Arenas', 'Pacific/Easter'], formatLocale: 'es-CL' },
  CN: { ...METRIC, currencyCodes: ['CNY', 'USD'], timeZones: ['Asia/Shanghai'], formatLocale: 'zh-CN' },
  CO: { ...METRIC, weekStart: 7, currencyCodes: ['COP', 'USD'], timeZones: ['America/Bogota'], formatLocale: 'es-CO' },
  EC: { ...METRIC, currencyCodes: ['USD'], timeZones: ['America/Guayaquil', 'Pacific/Galapagos'], formatLocale: 'es-EC' },
  PE: { ...METRIC, currencyCodes: ['PEN', 'USD'], timeZones: ['America/Lima'], formatLocale: 'es-PE' },
  US: { measurementSystem: 'imperial', weekStart: 7, clockCycle: 'h12', currencyCodes: ['USD'], timeZones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'], formatLocale: 'en-US' },
};

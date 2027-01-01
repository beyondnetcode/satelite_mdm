import { absentAsNull as nullable, array, boolean, failure, integer, object, oneOf, success, text, type Parser } from './parse.ts';
import { auditShape, version, type Audit } from './party.ts';

/*
 * Configuración regional por país y monedas (API-MDM-006, D-068 y D-070): dato maestro, no una constante del código. Todo se apoya en
 * normas abiertas —ISO 4217, ISO 3166-1, base de zonas IANA, BCP 47 y UN/ECE Rec. 20— y ninguna lista supone un país.
 * No es Geografía: allí un país es un lugar, con sus divisiones y direcciones. Lo único en común es el código ISO del país.
 */

/** Los 249 países de ISO 3166-1 alfa-2; los mismos que comprueba `mdm-api`. */
export const COUNTRY_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

/** Sistema de medidas de uso corriente. Los mismos valores que la «Región» del tenant en SSM. */
export const MEASUREMENT_SYSTEMS = ['metric', 'imperial'] as const;
export type MeasurementSystem = (typeof MEASUREMENT_SYSTEMS)[number];

export const CLOCK_CYCLES = ['h23', 'h12'] as const;
export type ClockCycle = (typeof CLOCK_CYCLES)[number];

/** Primer día de la semana en ISO 8601: 1 lunes, 6 sábado, 7 domingo. */
export const WEEK_STARTS = [1, 6, 7] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];

export const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

/** Moneda de ISO 4217. MDM dice qué monedas hay; los importes y los tipos de cambio son de cada sistema. */
export interface Currency {
  /** Código alfabético: `PEN`. */
  readonly code: string;
  /** Código numérico de tres cifras: `604`. */
  readonly numericCode: string;
  readonly name: string;
  /** Decimales de la moneda: 2 en el sol, 0 en el peso chileno. Con ellos se redondea un importe. */
  readonly minorUnits: number;
  readonly isActive: boolean;
  readonly version: number;
}

export const CURRENCY_NUMERIC_CODE_PATTERN = /^[0-9]{3}$/;
export const CURRENCY_NAME_MAX = 200;
/** Decimales que puede tener una moneda. */
export const CURRENCY_MINOR_UNITS = [0, 1, 2, 3, 4] as const;

/** RS-06: lo que se corrige de una moneda. El código no cambia. */
export type CurrencyInput = Pick<Currency, 'numericCode' | 'name' | 'minorUnits'>;

/** RS-05. */
export interface RegisterCurrencyRequest extends CurrencyInput {
  readonly code: string;
}

export interface RegisteredCurrency {
  readonly code: string;
  readonly version: number;
}

export interface CurrencyList {
  readonly items: readonly Currency[];
}

export interface CurrencyFilter {
  readonly includeInactive: boolean;
}

export interface CountrySettingsInput {
  /** Monedas que se usan en el país; la primera es la principal. */
  readonly currencyCodes: readonly string[];
  /** Zonas IANA del país; la primera es la que se propone. */
  readonly timeZones: readonly string[];
  /** Etiqueta BCP 47 con que se escriben números, importes y fechas: `es-CL`. */
  readonly formatLocale: string;
  readonly measurementSystem: MeasurementSystem;
  readonly weekStart: WeekStart;
  readonly clockCycle: ClockCycle;
}

/** Configuración regional de un país: lo que se propone a quien opera allí. Agregado propio, con su versión. */
export interface CountrySettings extends CountrySettingsInput, Audit {
  /** ISO 3166-1 alfa-2. */
  readonly countryCode: string;
  readonly version: number;
}

/** Magnitud que mide una unidad. Solo se convierte entre unidades de la misma. */
export const UNIT_DIMENSIONS = ['mass', 'volume', 'length', 'time', 'count'] as const;
export type UnitDimension = (typeof UNIT_DIMENSIONS)[number];

/**
 * Cuánto vale una unidad en la de referencia de su magnitud, que se nombra con su código UN/ECE Rec. 20: una libra son `0.45359237` `KGM`.
 * El factor va en texto: es un decimal exacto y un número binario lo redondearía.
 */
export interface UnitConversion {
  readonly referenceUnEce20Code: string;
  readonly factor: string;
}

const currencyCode = text({ pattern: CURRENCY_CODE_PATTERN });

export const parseCurrency: Parser<Currency> = object<Currency>({
  code: currencyCode,
  numericCode: text({ pattern: CURRENCY_NUMERIC_CODE_PATTERN }),
  name: text({ min: 1, max: CURRENCY_NAME_MAX }),
  minorUnits: integer(0, 4),
  isActive: boolean,
  version,
});

export const parseRegisteredCurrency: Parser<RegisteredCurrency> = object<RegisteredCurrency>({ code: currencyCode, version });

export const parseCurrencyList: Parser<CurrencyList> = object<CurrencyList>({ items: array(parseCurrency) });

const weekStart: Parser<WeekStart> = (input, path) => {
  const found = WEEK_STARTS.find((day) => day === input);
  return found === undefined ? failure(path, '1, 6 o 7') : success(found);
};

const nonEmpty = <T>(parser: Parser<readonly T[]>): Parser<readonly T[]> => (input, path) => {
  const result = parser(input, path);
  return result.ok && result.value.length === 0 ? failure(path, 'al menos un elemento') : result;
};

export interface CountrySettingsList {
  readonly items: readonly CountrySettings[];
}

export const parseCountrySettings: Parser<CountrySettings> = object<CountrySettings>({
  ...auditShape,
  countryCode: text({ pattern: /^[A-Z]{2}$/ }),
  currencyCodes: nonEmpty(array(currencyCode, 10)),
  timeZones: nonEmpty(array(text({ min: 1, max: 64 }), 40)),
  formatLocale: text({ min: 2, max: 35 }),
  measurementSystem: oneOf(MEASUREMENT_SYSTEMS),
  weekStart,
  clockCycle: oneOf(CLOCK_CYCLES),
  version,
});

export const parseCountrySettingsList: Parser<CountrySettingsList> = object<CountrySettingsList>({ items: array(parseCountrySettings) });

/** Lo que mide una unidad (D-068). Un servidor anterior no lo envía: vale como «sin dato». */
export const unitMeasureShape = {
  dimension: nullable(oneOf(UNIT_DIMENSIONS)),
  measurementSystem: nullable(oneOf(MEASUREMENT_SYSTEMS)),
  conversion: nullable(object<UnitConversion>({ referenceUnEce20Code: text({ min: 2, max: 3 }), factor: text({ pattern: /^\d+(\.\d+)?$/ }) })),
} as const;

export interface UnitMeasure {
  readonly dimension: UnitDimension | null;
  /** `null`: no es de ningún sistema (una hora, un contenedor). */
  readonly measurementSystem: MeasurementSystem | null;
  readonly conversion: UnitConversion | null;
}

/** ¿La zona existe en la base IANA que trae el entorno? */
export function isKnownTimeZone(timeZone: string): boolean {
  try {
    return new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone !== '';
  } catch {
    return false;
  }
}

/** Zona con la que se decide «hoy» cuando el tenant aún no eligió la suya: la misma que usa `mdm-api`. */
export const FALLBACK_TIME_ZONE = 'America/Lima';

/**
 * Fecha civil `AAAA-MM-DD` del instante en esa zona: el «hoy» de las vigencias (G-575), que es el del tenant (G-731). Sin zona, o con
 * una que el entorno no conoce, la de omisión.
 */
export function civilDateIn(timeZone: string | null, epochMs: number = Date.now()): string {
  const zone = timeZone !== null && isKnownTimeZone(timeZone) ? timeZone : FALLBACK_TIME_ZONE;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(epochMs);
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** ¿`formatLocale` es una etiqueta BCP 47 bien formada? */
export function isKnownLocale(formatLocale: string): boolean {
  try {
    return Intl.getCanonicalLocales(formatLocale).length === 1;
  } catch {
    return false;
  }
}

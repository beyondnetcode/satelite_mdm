import { absentAsNull as nullable, array, boolean, failure, integer, object, oneOf, success, text, type Parser } from './parse.ts';
import { auditShape, version, type Audit } from './party.ts';

/*
 * MDM multipaís (D-068): las monedas y lo regional de cada país son dato maestro, no una constante del código. Todo se apoya en normas
 * abiertas —ISO 4217, ISO 3166-1, base de zonas IANA, BCP 47 y UN/ECE Rec. 20— y ninguna lista supone un país.
 * PROPUESTA de contrato: el prototipo la sirve; `mdm-api` aún no (G-729).
 */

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

export interface CurrencyList {
  readonly items: readonly Currency[];
}

export interface CurrencyFilter {
  readonly includeInactive: boolean;
}

export interface CountryRegionInput {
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

/** Configuración regional de un país: agregado propio, con su versión, como la escalera territorial. */
export interface CountryRegion extends CountryRegionInput, Audit {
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
  numericCode: text({ pattern: /^\d{3}$/ }),
  name: text({ min: 1, max: 200 }),
  minorUnits: integer(0, 4),
  isActive: boolean,
  version,
});

export const parseCurrencyList: Parser<CurrencyList> = object<CurrencyList>({ items: array(parseCurrency) });

const weekStart: Parser<WeekStart> = (input, path) => {
  const found = WEEK_STARTS.find((day) => day === input);
  return found === undefined ? failure(path, '1, 6 o 7') : success(found);
};

const nonEmpty = <T>(parser: Parser<readonly T[]>): Parser<readonly T[]> => (input, path) => {
  const result = parser(input, path);
  return result.ok && result.value.length === 0 ? failure(path, 'al menos un elemento') : result;
};

export const parseCountryRegion: Parser<CountryRegion> = object<CountryRegion>({
  ...auditShape,
  currencyCodes: nonEmpty(array(currencyCode, 10)),
  timeZones: nonEmpty(array(text({ min: 1, max: 64 }), 40)),
  formatLocale: text({ min: 2, max: 35 }),
  measurementSystem: oneOf(MEASUREMENT_SYSTEMS),
  weekStart,
  clockCycle: oneOf(CLOCK_CYCLES),
  version,
});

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

/** ¿`formatLocale` es una etiqueta BCP 47 bien formada? */
export function isKnownLocale(formatLocale: string): boolean {
  try {
    return Intl.getCanonicalLocales(formatLocale).length === 1;
  } catch {
    return false;
  }
}

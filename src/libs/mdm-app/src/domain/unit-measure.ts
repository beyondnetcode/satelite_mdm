import type { MeasurementSystem, UnitMeasure } from '@mdm/contracts';

/** Símbolo de la unidad de referencia de cada magnitud (UN/ECE Rec. 20): el mismo en todos los idiomas. */
const SYMBOLS: Readonly<Record<string, string>> = { KGM: 'kg', MTR: 'm', MTQ: 'm³', SEC: 's' };

/** El símbolo de una unidad de referencia; su código si no es una de ellas. */
export function symbolOf(referenceUnEce20Code: string): string {
  return SYMBOLS[referenceUnEce20Code] ?? referenceUnEce20Code;
}

/** «0,45359237 kg»: lo que vale una unidad, con los separadores de quien mira. `null` si no se convierte (un viaje, un contenedor). */
export function equivalenceOf({ conversion }: Pick<UnitMeasure, 'conversion'>, locale: string): string | null {
  if (conversion === null) return null;
  const decimals = conversion.factor.split('.')[1]?.length ?? 0;
  const factor = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(conversion.factor as `${number}`); // En texto: un número binario redondearía los factores largos.
  return `${factor} ${symbolOf(conversion.referenceUnEce20Code)}`;
}

/**
 * Convierte entre dos unidades de la misma magnitud; `null` si no se puede. Es para enseñar una equivalencia: un documento con valor legal
 * calcula en el servidor, con decimales exactos.
 */
export function convert(value: number, from: UnitMeasure, to: UnitMeasure): number | null {
  if (from.conversion === null || to.conversion === null || from.dimension !== to.dimension) return null;
  if (from.conversion.referenceUnEce20Code !== to.conversion.referenceUnEce20Code) return null;
  return (value * Number(from.conversion.factor)) / Number(to.conversion.factor);
}

/** ¿La unidad es de uso corriente en un país con ese sistema? Las que no son de ninguno valen en todos. */
export function isUsualIn(unit: UnitMeasure, system: MeasurementSystem): boolean {
  return unit.measurementSystem === null || unit.measurementSystem === system;
}

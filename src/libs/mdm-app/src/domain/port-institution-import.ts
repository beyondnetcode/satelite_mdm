import { PORT_INSTITUTION_IMPORT_COLUMNS, PORT_INSTITUTION_IMPORT_MAX_BYTES, type PortInstitutionImportReport } from '@mdm/contracts';

/**
 * Carga masiva de «Puertos e instituciones» (PROP-MDM-008 §4.3 y §6): la plantilla la genera el navegador (no hay endpoint),
 * el archivo se comprueba antes de enviarlo (el servidor lo vuelve a comprobar: `413`, `415`, `400`) y «Cargar» solo se
 * habilita con un informe de validación sin errores del mismo archivo.
 */

/** Nombre del archivo de la plantilla. */
export const PORT_INSTITUTION_TEMPLATE_FILE = 'plantilla-puertos-instituciones.csv';

/** Una celda CSV (RFC 4180): entre comillas si lleva coma, comillas o salto de línea. */
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * La plantilla (§4.3): BOM UTF-8 (Excel lee bien las tildes), la cabecera exacta y dos filas de ejemplo, una completa y otra
 * con lo opcional vacío (el servidor arma el código y la descripción). Sin ninguna celda que empiece por una fórmula.
 */
export function portInstitutionTemplateCsv(): string {
  const rows: ReadonlyArray<readonly string[]> = [PORT_INSTITUTION_IMPORT_COLUMNS, ['PECLL', 'DPWORLD', 'PECLL-DPWORLD', 'Callao – DP World Callao', 'PECLL-0046'], ['PEPAI', 'TPE', '', '', '']];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** Por qué el archivo elegido no se puede enviar; `null`: se puede. */
export type ImportFileIssue = 'required' | 'type' | 'too_large' | 'empty';

export function importFileIssue(file: Pick<File, 'name' | 'size'> | null): ImportFileIssue | null {
  if (file === null) return 'required';
  if (!/\.csv$/i.test(file.name)) return 'type';
  if (file.size > PORT_INSTITUTION_IMPORT_MAX_BYTES) return 'too_large';
  return file.size === 0 ? 'empty' : null;
}

/**
 * Lo que la hoja sabe de la carga, como unión discriminada: sin validar, validado con o sin errores, o cargado. «Cargar» solo
 * con `ready`: un informe de `dryRun` sin errores del archivo que está elegido.
 */
export type ImportStage =
  | { readonly kind: 'idle' }
  | { readonly kind: 'ready'; readonly report: PortInstitutionImportReport }
  | { readonly kind: 'rejected'; readonly report: PortInstitutionImportReport };

export function stageOf(report: PortInstitutionImportReport): ImportStage {
  return report.errors.length === 0 && report.valid === report.rows && report.rows > 0 ? { kind: 'ready', report } : { kind: 'rejected', report };
}

/** Las filas con error, agrupadas por línea y en orden (el informe puede traer varias por fila). */
export function errorLines(report: PortInstitutionImportReport): readonly number[] {
  return [...new Set(report.errors.map((error) => error.line))].toSorted((a, b) => a - b);
}

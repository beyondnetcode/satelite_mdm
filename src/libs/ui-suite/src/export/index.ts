/*
 * EXPORTACIÓN DE TABLAS sin dominio ni dependencias: CSV para Excel y libro .xlsx, más la descarga del
 * archivo. La reutilizan todas las pantallas con tabla; el botón es `ExportMenu` (patrones).
 */
export { toCsv, toXlsx, neutralizeFormula, columnLetter, sheetName, EXPORT_MIME_TYPE, type ExportColumn, type ExportFormat } from './table-export.ts';
export { downloadFile, exportFileName, mimeTypeOf } from './download.ts';
// El ZIP vive en `@suite/zip` (sin React, lo usa también `@mdm/mock`). Se reexporta para no quitar nada de la API de
// este compartido (ADR-0246 D3: cambios aditivos); el código nuevo lo importa de `@suite/zip`.
export { zipStore, crc32, type ZipEntry } from '@suite/zip';

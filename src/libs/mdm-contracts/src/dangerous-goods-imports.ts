import { absentAs, absentAsNull, array, boolean, failure, integer, object, oneOf, success, text, type Parser } from './parse.ts';

/**
 * Importación de las clases IMO en Excel (API-MDM-005 0.6.0 §3.9, DI-01 a DI-03; decisión del propietario del
 * 2026-11-10: el flujo de la carga masiva de `organizacion-ums`). Plantilla `.xlsx`, previsualización sin escribir y ejecución
 * síncrona con la huella y la versión del catálogo que devolvió la previsualización (`409` `preview_stale` si cambiaron).
 */

/** Tipo MIME del libro (DI-01) y de lo que se sube (DI-02, DI-03). */
export const XLSX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Límites del libro (§3.9): por encima, `422` `logistics.dangerous_goods_import.file_invalid`. */
export const DANGEROUS_GOODS_IMPORT_MAX_BYTES = 1024 * 1024;
export const DANGEROUS_GOODS_IMPORT_MAX_ROWS = 500;

/** Primera hoja del libro y su cabecera exacta (fila 1). */
export const DANGEROUS_GOODS_IMPORT_SHEET = 'Clases IMO';
export const DANGEROUS_GOODS_IMPORT_COLUMNS = ['kind', 'code', 'classCode', 'hasDivisions', 'name', 'description', 'validFrom', 'validTo'] as const;
export type DangerousGoodsImportColumn = (typeof DANGEROUS_GOODS_IMPORT_COLUMNS)[number];

export const DANGEROUS_GOODS_IMPORT_KINDS = ['CLASS', 'DIVISION'] as const;
export type DangerousGoodsImportKind = (typeof DANGEROUS_GOODS_IMPORT_KINDS)[number];

export const DANGEROUS_GOODS_IMPORT_OUTCOMES = ['CREATE', 'UPDATE', 'UNCHANGED', 'REJECTED', 'SKIPPED'] as const;
export type DangerousGoodsImportOutcome = (typeof DANGEROUS_GOODS_IMPORT_OUTCOMES)[number];

/** Campos que una fila puede cambiar (`changes`). */
export const DANGEROUS_GOODS_IMPORT_CHANGES = ['name', 'description', 'validFrom', 'validTo'] as const;
export type DangerousGoodsImportChange = (typeof DANGEROUS_GOODS_IMPORT_CHANGES)[number];

export interface DangerousGoodsImportSummary {
  readonly processed: number;
  readonly created: number;
  readonly updated: number;
  readonly unchanged: number;
  readonly rejected: number;
  readonly skipped: number;
}

/**
 * Una fila del libro y su resultado. `kind` es texto: una fila rechazada por `kind_invalid` trae lo que se escribió.
 * `errorCode` es una enumeración abierta (las causas de §3.9 y los `code` de §5); la interfaz la traduce o cae al
 * `detail` del servidor.
 */
export interface DangerousGoodsImportRow {
  readonly line: number;
  readonly kind: string;
  readonly code: string;
  readonly outcome: DangerousGoodsImportOutcome;
  readonly changes: readonly DangerousGoodsImportChange[];
  readonly errorCode: string | null;
  readonly field: string | null;
  readonly detail: string | null;
}

/** Respuesta `200` de DI-02 (`applied: false`) y DI-03 (`applied: true`). */
export interface DangerousGoodsImportResult {
  readonly applied: boolean;
  readonly sha256: string;
  readonly catalogVersion: number;
  readonly summary: DangerousGoodsImportSummary;
  readonly rows: readonly DangerousGoodsImportRow[];
}

/** DI-03: el mismo libro y lo que devolvió DI-02. */
export interface DangerousGoodsImportExecution {
  readonly file: File;
  readonly expectedSha256: string;
  readonly expectedCatalogVersion: number;
}

const count = integer(0);
const noChanges: readonly DangerousGoodsImportChange[] = [];
const changes = absentAs(array(oneOf(DANGEROUS_GOODS_IMPORT_CHANGES), 4), noChanges);

export const parseDangerousGoodsImportResult: Parser<DangerousGoodsImportResult> = object<DangerousGoodsImportResult>({
  applied: boolean,
  sha256: text({ pattern: /^[0-9a-f]{64}$/i }),
  catalogVersion: integer(0),
  summary: object<DangerousGoodsImportSummary>({ processed: count, created: count, updated: count, unchanged: count, rejected: count, skipped: count }),
  rows: array(
    object<DangerousGoodsImportRow>({
      line: integer(1),
      kind: text({ max: 50 }),
      code: text({ max: 50 }),
      outcome: oneOf(DANGEROUS_GOODS_IMPORT_OUTCOMES),
      changes,
      errorCode: absentAsNull(text({ min: 1, max: 200 })),
      field: absentAsNull(text({ min: 1, max: 50 })),
      detail: absentAsNull(text({ max: 1000 })),
    }),
    DANGEROUS_GOODS_IMPORT_MAX_ROWS,
  ),
});

/** DI-01: el libro llega como `Blob`; nada más que comprobar en la frontera. */
export const parseXlsxBlob: Parser<Blob> = (input, path) => (input instanceof Blob ? success(input) : failure(path, 'libro .xlsx (Blob)'));

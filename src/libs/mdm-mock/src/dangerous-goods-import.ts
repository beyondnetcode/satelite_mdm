import {
  DANGEROUS_GOODS_CLASS_CODE_PATTERN,
  DANGEROUS_GOODS_DESCRIPTION_MAX,
  DANGEROUS_GOODS_DIVISION_CODE_PATTERN,
  DANGEROUS_GOODS_IMPORT_COLUMNS,
  DANGEROUS_GOODS_IMPORT_MAX_BYTES,
  DANGEROUS_GOODS_IMPORT_MAX_ROWS,
  DANGEROUS_GOODS_IMPORT_SHEET,
  DANGEROUS_GOODS_NAME_MAX,
  XLSX_MEDIA_TYPE,
  type DangerousGoodsImportChange,
  type DangerousGoodsImportExecution,
  type DangerousGoodsImportKind,
  type DangerousGoodsImportResult,
  type DangerousGoodsImportRow,
  type DangerousGoodsImportSummary,
} from '@mdm/contracts';
import type { MockContext } from './context.ts';
import type { DangerousGoodsClassRecord, DangerousGoodsDivisionRecord } from './dangerous-goods-catalogs.ts';
import { importFileInvalid, importNotApplied, invalid, previewStale } from './errors.ts';
import { readBytes, readXlsx, sha256Hex, writeXlsx, type XlsxCell } from './xlsx-lite.ts';

/*
 * Importación de las clases IMO en el simulador (API-MDM-005 0.6.0 §3.9, DI-01 a DI-03): las mismas reglas, causas y
 * errores que el contrato. Se lee la hoja «Clases IMO»; cada fila se analiza contra el catálogo y contra las categorías
 * que trae el propio libro. La previsualización no escribe; la ejecución exige la misma huella y la misma versión del
 * catálogo y aplica primero las categorías y luego los IMO. La importación no activa, no desactiva ni borra.
 */

type Column = (typeof DANGEROUS_GOODS_IMPORT_COLUMNS)[number];
type Cells = Readonly<Record<Column, XlsxCell>>;

/** Lo que una fila aceptada escribe. */
interface Values {
  readonly name: string;
  readonly description: string | null;
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

type Planned =
  | { readonly kind: 'reject'; readonly row: DangerousGoodsImportRow }
  | { readonly kind: 'class'; readonly row: DangerousGoodsImportRow; readonly code: string; readonly hasDivisions: boolean; readonly values: Values }
  | { readonly kind: 'division'; readonly row: DangerousGoodsImportRow; readonly code: string; readonly classCode: string; readonly values: Values };

const EMPTY: XlsxCell = { text: '', numeric: false };
const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

/** Sin propiedades de parámetro: el mock también se carga en Node con solo quitar los tipos (`exportar-demo-simulador.mjs`). */
class RowRejected extends Error {
  readonly errorCode: string;
  readonly field: Column;
  readonly detail: string;

  constructor(errorCode: string, field: Column, detail: string) {
    super(errorCode);
    this.errorCode = errorCode;
    this.field = field;
    this.detail = detail;
  }
}

function reject(errorCode: string, field: Column, detail: string): never {
  throw new RowRejected(errorCode, field, detail);
}

// --- Lectura del libro ---

async function workbookRows(file: File): Promise<{ readonly sha256: string; readonly rows: ReadonlyArray<readonly [number, Cells]> }> {
  if (file.size === 0) importFileInvalid('El archivo está vacío.');
  if (file.size > DANGEROUS_GOODS_IMPORT_MAX_BYTES) importFileInvalid('El archivo supera 1 MB.');
  const bytes = await readBytes(file);
  const sheets = await readXlsx(bytes);
  if (sheets === null) importFileInvalid('El archivo no es un libro de Excel (.xlsx).');
  const sheet = sheets.find((item) => item.name === DANGEROUS_GOODS_IMPORT_SHEET);
  if (sheet === undefined) importFileInvalid(`El libro no tiene la hoja «${DANGEROUS_GOODS_IMPORT_SHEET}».`);
  const header = sheet.rows.get(1)?.map((cell) => cell?.text.trim() ?? '') ?? [];
  if (DANGEROUS_GOODS_IMPORT_COLUMNS.some((column, index) => header[index] !== column) || header.length !== DANGEROUS_GOODS_IMPORT_COLUMNS.length)
    importFileInvalid(`La fila 1 debe ser la cabecera ${DANGEROUS_GOODS_IMPORT_COLUMNS.join(' | ')}.`);
  const data = [...sheet.rows.entries()].filter(([line]) => line > 1).toSorted(([a], [b]) => a - b);
  if (data.length > DANGEROUS_GOODS_IMPORT_MAX_ROWS) importFileInvalid(`El libro tiene más de ${DANGEROUS_GOODS_IMPORT_MAX_ROWS} filas de datos.`);
  const rows = data.map(([line, cells]) => [line, Object.fromEntries(DANGEROUS_GOODS_IMPORT_COLUMNS.map((column, index) => [column, cells[index] ?? EMPTY])) as Cells] as const);
  return { sha256: await sha256Hex(bytes), rows };
}

// --- Reglas de cada columna ---

const textOf = (cell: XlsxCell): string => cell.text.trim();

/** §3.9: un `code` que Excel guardó como número o fecha se rechaza (`1.1` → 1 de enero). */
function codeOf(cells: Cells, pattern: RegExp, detail: string): string {
  const code = textOf(cells.code);
  if (cells.code.numeric || !pattern.test(code)) reject('logistics.code_invalid', 'code', detail);
  return code;
}

function dateOf(cell: XlsxCell, field: 'validFrom' | 'validTo'): string | null {
  const raw = textOf(cell);
  if (raw === '') return null;
  // Una fecha de Excel es un número de días desde el 30/12/1899.
  const date = cell.numeric && /^\d+(\.\d+)?$/.test(raw) ? new Date(EXCEL_EPOCH_MS + Math.floor(Number(raw)) * DAY_MS).toISOString().slice(0, 10) : raw;
  if (!CIVIL_DATE.test(date) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) reject('validation.date_invalid', field, 'Escribe la fecha como aaaa-mm-dd.');
  return date;
}

function valuesOf(cells: Cells): Values {
  const name = textOf(cells.name);
  if (name === '') reject('validation.name_required', 'name', 'El nombre es obligatorio.');
  if (name.length > DANGEROUS_GOODS_NAME_MAX) reject('validation.too_long', 'name', `El nombre tiene hasta ${DANGEROUS_GOODS_NAME_MAX} caracteres.`);
  const description = textOf(cells.description);
  if (description.length > DANGEROUS_GOODS_DESCRIPTION_MAX) reject('validation.too_long', 'description', `La descripción tiene hasta ${DANGEROUS_GOODS_DESCRIPTION_MAX} caracteres.`);
  const validFrom = dateOf(cells.validFrom, 'validFrom');
  const validTo = dateOf(cells.validTo, 'validTo');
  if (validFrom !== null && validTo !== null && validTo < validFrom) reject('validation.valid_to_before_valid_from', 'validTo', '«validTo» no puede ser anterior a «validFrom».');
  return { name, description: description === '' ? null : description, validFrom, validTo };
}

function changesOf(record: Values | undefined, values: Values): readonly DangerousGoodsImportChange[] {
  if (record === undefined) return [];
  return (['name', 'description', 'validFrom', 'validTo'] as const).filter((field) => record[field] !== values[field]);
}

function outcomeOf(record: Values | undefined, changes: readonly DangerousGoodsImportChange[]): DangerousGoodsImportRow['outcome'] {
  if (record === undefined) return 'CREATE';
  return changes.length === 0 ? 'UNCHANGED' : 'UPDATE';
}

function rowOf({ line, kind, code }: { readonly line: number; readonly kind: DangerousGoodsImportKind; readonly code: string }, record: Values | undefined, values: Values): DangerousGoodsImportRow {
  const changes = changesOf(record, values);
  return { line, kind, code, outcome: outcomeOf(record, changes), changes, errorCode: null, field: null, detail: null };
}

// --- Análisis de las filas ---

interface Analysis {
  readonly context: MockContext;
  /** Categorías aceptadas del libro: un IMO puede colgar de una que aún no existe. */
  readonly classes: Map<string, boolean>;
  readonly seen: Set<string>;
}

function planClass(analysis: Analysis, line: number, cells: Cells): Planned {
  const code = codeOf(cells, DANGEROUS_GOODS_CLASS_CODE_PATTERN, 'La categoría debe ser un dígito de 1 a 9.');
  if (textOf(cells.classCode) !== '') reject('validation.field_not_allowed', 'classCode', '«classCode» va vacío en una fila CLASS.');
  const flag = textOf(cells.hasDivisions);
  if (flag === '') reject('validation.required', 'hasDivisions', '«hasDivisions» es obligatorio en una fila CLASS.');
  if (flag !== 'true' && flag !== 'false') reject('validation.value_invalid', 'hasDivisions', '«hasDivisions» es true o false en una fila CLASS.');
  const hasDivisions = flag === 'true';
  const record = analysis.context.store.dangerousGoodsClasses.get(code);
  if (record !== undefined && record.hasDivisions !== hasDivisions) reject('logistics.dangerous_goods_class.has_divisions_immutable', 'hasDivisions', 'Una categoría que ya existe no cambia «hasDivisions».');
  const values = valuesOf(cells);
  analysis.classes.set(code, hasDivisions);
  return { kind: 'class', row: rowOf({ line, kind: 'CLASS', code }, record, values), code, hasDivisions, values };
}

function planDivision(analysis: Analysis, line: number, cells: Cells): Planned {
  const code = codeOf(cells, DANGEROUS_GOODS_DIVISION_CODE_PATTERN, 'El IMO debe ser una clase (1 a 9) o una división n.m con m de 1 a 6.');
  const classCode = textOf(cells.classCode);
  if (textOf(cells.hasDivisions) !== '') reject('validation.field_not_allowed', 'hasDivisions', '«hasDivisions» va vacío en una fila DIVISION.');
  if (classCode === '') reject('validation.required', 'classCode', '«classCode» es obligatorio en una fila DIVISION.');
  const hasDivisions = analysis.context.store.dangerousGoodsClasses.get(classCode)?.hasDivisions ?? analysis.classes.get(classCode);
  if (hasDivisions === undefined) reject('logistics.dangerous_goods_class_unknown', 'classCode', 'La categoría no existe ni viene en el libro.');
  if (code.slice(0, 1) !== classCode) reject('logistics.dangerous_goods_division.class_mismatch', 'code', 'El código del IMO no empieza por su categoría.');
  if (hasDivisions !== code.includes('.')) reject('logistics.dangerous_goods_division.shape_mismatch', 'code', hasDivisions ? 'La categoría tiene divisiones: el IMO es n.m.' : 'La categoría no tiene divisiones: el IMO es su mismo código.');
  const values = valuesOf(cells);
  const record = analysis.context.store.dangerousGoodsDivisions.get(code);
  return { kind: 'division', row: rowOf({ line, kind: 'DIVISION', code }, record, values), code, classCode, values };
}

function planRow(analysis: Analysis, line: number, cells: Cells): Planned {
  const kind = textOf(cells.kind);
  const code = textOf(cells.code);
  try {
    if (kind !== 'CLASS' && kind !== 'DIVISION') reject('logistics.dangerous_goods_import.kind_invalid', 'kind', '«kind» es CLASS o DIVISION.');
    const key = `${kind}:${code}`;
    if (analysis.seen.has(key)) reject('logistics.dangerous_goods_import.duplicate_row', 'code', 'Otra fila anterior del libro tiene el mismo kind y code.');
    analysis.seen.add(key);
    return kind === 'CLASS' ? planClass(analysis, line, cells) : planDivision(analysis, line, cells);
  } catch (error: unknown) {
    if (!(error instanceof RowRejected)) throw error;
    return { kind: 'reject', row: { line, kind, code, outcome: 'REJECTED', changes: [], errorCode: error.errorCode, field: error.field, detail: error.detail } };
  }
}

/** Las categorías se analizan antes que los IMO, para que un IMO pueda colgar de una categoría que trae el libro. */
function plan(context: MockContext, rows: ReadonlyArray<readonly [number, Cells]>): readonly Planned[] {
  const analysis: Analysis = { context, classes: new Map(), seen: new Set() };
  const isClass = (cells: Cells): boolean => textOf(cells.kind) === 'CLASS';
  const planned = [...rows.filter(([, cells]) => isClass(cells)), ...rows.filter(([, cells]) => !isClass(cells))].map(([line, cells]) => planRow(analysis, line, cells));
  return planned.toSorted((a, b) => a.row.line - b.row.line);
}

function summaryOf(rows: readonly DangerousGoodsImportRow[]): DangerousGoodsImportSummary {
  const count = (outcome: DangerousGoodsImportRow['outcome']): number => rows.filter((row) => row.outcome === outcome).length;
  return { processed: rows.length, created: count('CREATE'), updated: count('UPDATE'), unchanged: count('UNCHANGED'), rejected: count('REJECTED'), skipped: count('SKIPPED') };
}

/** La respuesta lista lo que cambia o se rechaza; lo que no cambia solo cuenta en el resumen (PROPUESTA del simulador). */
function resultOf(context: MockContext, applied: boolean, sha256: string, planned: readonly Planned[]): DangerousGoodsImportResult {
  const rows = planned.map((item) => item.row);
  return { applied, sha256, catalogVersion: context.store.dangerousGoodsCatalogVersion, summary: summaryOf(rows), rows: rows.filter((row) => row.outcome !== 'UNCHANGED') };
}

// --- Escritura ---

function written(context: MockContext, record: DangerousGoodsClassRecord | DangerousGoodsDivisionRecord, values: Values): void {
  Object.assign(record, values, { version: record.version + 1, updatedAt: context.clock.now(), updatedBy: context.actor });
  context.store.dangerousGoodsCatalogVersion += 1;
}

function fresh(context: MockContext, code: string, values: Values) {
  context.store.dangerousGoodsCatalogVersion += 1;
  return {
    code,
    ...values,
    status: 'Inactive' as const,
    seeded: false,
    firstActivatedAt: null,
    firstActivatedBy: null,
    version: 1,
    deactivationReason: null,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  };
}

function apply(context: MockContext, item: Planned): void {
  if (item.kind === 'reject' || item.row.outcome === 'UNCHANGED') return;
  if (item.kind === 'class') {
    const record = context.store.dangerousGoodsClasses.get(item.code);
    if (record === undefined) context.store.dangerousGoodsClasses.set(item.code, { ...fresh(context, item.code, item.values), hasDivisions: item.hasDivisions });
    else written(context, record, item.values);
    return;
  }
  const record = context.store.dangerousGoodsDivisions.get(item.code);
  if (record === undefined) context.store.dangerousGoodsDivisions.set(item.code, { ...fresh(context, item.code, item.values), classCode: item.classCode });
  else written(context, record, item.values);
}

/** DI-01: la cabecera y las filas actuales (cada categoría seguida de sus IMO), con `kind` y `hasDivisions` en lista. */
export function dangerousGoodsTemplate(context: MockContext): Blob {
  const divisions = [...context.store.dangerousGoodsDivisions.values()].toSorted((a, b) => a.code.localeCompare(b.code));
  const rows = [...context.store.dangerousGoodsClasses.values()]
    .toSorted((a, b) => a.code.localeCompare(b.code))
    .flatMap((item) => [
      ['CLASS', item.code, '', String(item.hasDivisions), item.name, item.description ?? '', item.validFrom ?? '', item.validTo ?? ''],
      ...divisions.filter((division) => division.classCode === item.code).map((division) => ['DIVISION', division.code, division.classCode, '', division.name, division.description ?? '', division.validFrom ?? '', division.validTo ?? '']),
    ]);
  const kinds: readonly DangerousGoodsImportKind[] = ['CLASS', 'DIVISION'];
  const bytes = writeXlsx({ sheet: DANGEROUS_GOODS_IMPORT_SHEET, rows: [DANGEROUS_GOODS_IMPORT_COLUMNS, ...rows], lists: [{ column: 0, values: kinds }, { column: 3, values: ['true', 'false'] }], maxRows: DANGEROUS_GOODS_IMPORT_MAX_ROWS });
  return new Blob([new Uint8Array(bytes)], { type: XLSX_MEDIA_TYPE });
}

/** DI-02: analiza el libro sin escribir nada. */
export async function previewDangerousGoodsImport(context: MockContext, file: File): Promise<DangerousGoodsImportResult> {
  const { sha256, rows } = await workbookRows(file);
  return resultOf(context, false, sha256, plan(context, rows));
}

/** El informe de un libro que no se aplicó: las filas aceptadas, `SKIPPED` con el motivo (como `mdm-api`). */
function notApplied(result: DangerousGoodsImportResult): DangerousGoodsImportResult {
  const rows = result.rows.map((row) =>
    row.outcome === 'CREATE' || row.outcome === 'UPDATE'
      ? { ...row, outcome: 'SKIPPED' as const, detail: 'No se aplicó: el libro se aplica entero o nada y otra fila falló. Corrige la fila rechazada y previsualiza otra vez.' }
      : row,
  );
  return { ...result, rows, summary: { ...result.summary, created: 0, updated: 0, skipped: result.summary.skipped + result.summary.created + result.summary.updated } };
}

/**
 * DI-03: `400` sin huella o sin versión; `422` del libro; `409` `preview_stale` si cambió el libro o el catálogo; `422`
 * `import_invalid` con el informe si alguna fila se rechaza (todo o nada, D-1070).
 */
export async function executeDangerousGoodsImport(context: MockContext, request: DangerousGoodsImportExecution): Promise<DangerousGoodsImportResult> {
  if (request.expectedSha256.trim() === '') invalid('expectedSha256', 'validation.expected_sha256_required');
  if (!Number.isInteger(request.expectedCatalogVersion) || request.expectedCatalogVersion < 0) invalid('expectedCatalogVersion', 'validation.expected_catalog_version_required');
  const { sha256, rows } = await workbookRows(request.file);
  if (sha256 !== request.expectedSha256.toLowerCase() || context.store.dangerousGoodsCatalogVersion !== request.expectedCatalogVersion) previewStale();
  const planned = plan(context, rows);
  // Todo o nada (D-1070): con una fila rechazada no se escribe nada y es 422 con el informe; las aceptadas salen SKIPPED.
  if (planned.some((item) => item.kind === 'reject')) importNotApplied(notApplied(resultOf(context, false, sha256, planned)));
  for (const kind of ['class', 'division'] as const) for (const item of planned) if (item.kind === kind) apply(context, item);
  return resultOf(context, true, sha256, planned);
}

import { absentAsNull as nullable, array, boolean, civilDate, failure, instant, integer, isRecord, object, oneOf, success, text, uuid, type Parser } from './parse.ts';

/**
 * Importaciones de catálogos oficiales (API-MDM-003 §3.8, IM-01 a IM-07; §5.7): el archivo tal cual (aterrizaje), las
 * diferencias frente al canónico (revisión) y el canónico. Nada llega al canónico sin que alguien con `geo.approve`
 * apruebe el lote; una baja propone desactivar y nunca borra. Los literales se conservan tal cual los publica el contrato.
 */

/** Ciclo del lote: `Received` → `Parsing` → `ReadyForReview` (o `Failed`) → `Approved` → `Applying` → `Applied` (o `AppliedWithErrors`); desde `ReadyForReview`, `Rejected`. */
export const IMPORT_STATUSES = ['Received', 'Parsing', 'ReadyForReview', 'Failed', 'Approved', 'Applying', 'Applied', 'AppliedWithErrors', 'Rejected'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/** Propuesta hasta conocer los archivos reales (G-627). */
export const IMPORT_FORMATS = ['UNLOCODE_CSV', 'ISO3166_CSV', 'UBIGEO_INEI_CSV', 'UBIGEO_RENIEC_CSV', 'UBIGEO_SUNAT_CSV', 'POSTAL_CSV'] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export const DIFF_KINDS = ['Added', 'Changed', 'Removed', 'SuccessionProposed', 'Error'] as const;
export type DiffKind = (typeof DIFF_KINDS)[number];

export const DIFF_DECISIONS = ['Accept', 'Exclude'] as const;
export type DiffDecision = (typeof DIFF_DECISIONS)[number];

export const DIFF_APPLY_STATUSES = ['Pending', 'Applied', 'Failed', 'Skipped'] as const;
export type DiffApplyStatus = (typeof DIFF_APPLY_STATUSES)[number];

/** Máximo propuesto del archivo (§3.8): por encima, `413` `request.payload_too_large`. */
export const IMPORT_MAX_BYTES = 50 * 1024 * 1024;
/** Máximo de decisiones por envío de IM-05. */
export const IMPORT_MAX_DECISIONS = 500;

export interface ImportCounts {
  readonly added: number;
  readonly changed: number;
  readonly removed: number;
  readonly successionProposed: number;
  readonly errors: number;
  readonly pendingDecisions: number;
  readonly applied: number;
  readonly failed: number;
}

/** IM-03: el lote con sus recuentos; su `version` protege las decisiones, la aprobación y el rechazo. */
export interface ImportBatch {
  readonly id: string;
  readonly sourceCode: string;
  readonly sourceVersion: string;
  readonly dataCutoffDate: string;
  readonly format: ImportFormat;
  readonly countryCode: string | null;
  readonly fileName: string;
  readonly fileSha256: string;
  readonly fileSizeBytes: number;
  readonly status: ImportStatus;
  readonly counts: ImportCounts;
  readonly uploadedAt: string;
  readonly uploadedBy: string;
  readonly decidedAt: string | null;
  readonly decidedBy: string | null;
  readonly decisionReason: string | null;
  /** Por qué el lote quedó `Failed` (0.6.2), en lenguaje llano y sin datos personales. */
  readonly failureReason: string | null;
  readonly version: number;
}

/** Página por cursor (0.6.2, ADR-0261): sin total. */
export interface CursorPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export type ImportBatchPage = CursorPage<ImportBatch>;

/** `202` de IM-02 e IM-06: el trabajo sigue en segundo plano. */
export interface ImportAccepted {
  readonly id: string;
  readonly status: ImportStatus;
  readonly version: number;
}

/** Valor de un campo en `before` o `after`: el contrato los deja abiertos (`additionalProperties`); la interfaz los muestra como texto. */
export type DiffValue = string | number | boolean | null | readonly string[];
export type DiffFields = Readonly<Record<string, DiffValue>>;

export interface ImportDiff {
  readonly id: string;
  /** Línea del archivo; 0 en una baja (`Removed`), que no tiene línea (0.6.2). */
  readonly lineNumber: number;
  readonly kind: DiffKind;
  readonly targetPlaceId: string | null;
  readonly schemeCode: string | null;
  readonly codeValue: string | null;
  /** Campos que cambian, con su valor actual. */
  readonly before: DiffFields | null;
  /** Campos que cambian, con el valor del archivo. */
  readonly after: DiffFields | null;
  readonly requiresDecision: boolean;
  readonly decision: DiffDecision | null;
  readonly decidedBy: string | null;
  readonly applyStatus: DiffApplyStatus;
  readonly applyError: string | null;
}

export type ImportDiffPage = CursorPage<ImportDiff>;

// --- Consultas y cuerpos ---

/** IM-01 por cursor: exige `sourceCode` o `status` (`422` `validation.filter_required`, 0.6.2). */
export interface ImportQuery {
  readonly status: ImportStatus | null;
  readonly sourceCode: string | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** IM-04. */
export interface ImportDiffQuery {
  readonly kind: DiffKind | null;
  readonly requiresDecision: boolean | null;
  readonly decision: DiffDecision | null;
  readonly applyStatus: DiffApplyStatus | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** `metadata` de IM-02 (§5.7). */
export interface ImportMetadata {
  readonly sourceCode: string;
  readonly sourceVersion: string;
  readonly dataCutoffDate: string;
  readonly format: ImportFormat;
  /** Alcance opcional; la publicación de UNECE se importa completa (SU-CEX-20). */
  readonly countryCode: string | null;
}

/** IM-02 (`multipart/form-data`): el archivo tal cual y sus metadatos. */
export interface UploadImportRequest {
  readonly file: File;
  readonly metadata: ImportMetadata;
}

/** IM-05: hasta 500 decisiones por envío. */
export interface DiffDecisionsRequest {
  readonly decisions: ReadonlyArray<{ readonly diffId: string; readonly decision: DiffDecision }>;
}

// --- Validadores de runtime (ADR-0109 P-FE-06) ---

const version = integer(1);
const count = integer(0);
const sourceCode = text({ pattern: /^[A-Z][A-Z0-9_]{1,19}$/ });

const parseCounts = object<ImportCounts>({
  added: count,
  changed: count,
  removed: count,
  successionProposed: count,
  errors: count,
  pendingDecisions: count,
  applied: count,
  failed: count,
});

export const parseImportBatch: Parser<ImportBatch> = object<ImportBatch>({
  id: uuid,
  sourceCode,
  sourceVersion: text({ min: 1, max: 50 }),
  dataCutoffDate: civilDate,
  format: oneOf(IMPORT_FORMATS),
  countryCode: nullable(text({ pattern: /^[A-Z]{2}$/ })),
  fileName: text({ min: 1, max: 260 }),
  fileSha256: text({ pattern: /^[0-9a-f]{64}$/ }),
  fileSizeBytes: integer(1),
  status: oneOf(IMPORT_STATUSES),
  counts: parseCounts,
  uploadedAt: instant,
  uploadedBy: text({ min: 1, max: 200 }),
  decidedAt: nullable(instant),
  decidedBy: nullable(text({ max: 200 })),
  decisionReason: nullable(text({ max: 500 })),
  failureReason: nullable(text({ max: 500 })),
  version,
});

function cursorPageOf<T>(item: Parser<T>): Parser<CursorPage<T>> {
  return object<CursorPage<T>>({ items: array(item), nextCursor: nullable(text({ min: 1, max: 500 })), hasMore: boolean });
}

export const parseImportBatchPage: Parser<ImportBatchPage> = cursorPageOf(parseImportBatch);

export const parseImportAccepted: Parser<ImportAccepted> = object<ImportAccepted>({ id: uuid, status: oneOf(IMPORT_STATUSES), version });

const scalar = (input: unknown): input is string | number | boolean | null =>
  input === null || typeof input === 'string' || typeof input === 'boolean' || (typeof input === 'number' && Number.isFinite(input));

/** Un valor de `before`/`after`: escalar o lista de textos (las funciones). Otra forma no se puede mostrar y falla cerrado. */
const parseDiffValue: Parser<DiffValue> = (input, path) => {
  if (scalar(input)) return success(input);
  if (Array.isArray(input) && input.every((item) => typeof item === 'string')) return success(input as readonly string[]);
  return failure(path, 'texto, número, booleano, nulo o lista de textos');
};

const parseDiffFields: Parser<DiffFields> = (input, path) => {
  if (!isRecord(input)) return failure(path, 'objeto');
  const output: Record<string, DiffValue> = {};
  for (const [key, value] of Object.entries(input)) {
    const result = parseDiffValue(value, `${path}.${key}`);
    if (!result.ok) return result;
    output[key] = result.value;
  }
  return success(output);
};

export const parseImportDiff: Parser<ImportDiff> = object<ImportDiff>({
  id: uuid,
  lineNumber: integer(0),
  kind: oneOf(DIFF_KINDS),
  targetPlaceId: nullable(uuid),
  schemeCode: nullable(text({ pattern: /^[A-Z][A-Z0-9-]{1,29}$/ })),
  codeValue: nullable(text({ max: 35 })),
  before: nullable(parseDiffFields),
  after: nullable(parseDiffFields),
  requiresDecision: boolean,
  decision: nullable(oneOf(DIFF_DECISIONS)),
  decidedBy: nullable(text({ max: 200 })),
  applyStatus: oneOf(DIFF_APPLY_STATUSES),
  applyError: nullable(text({ max: 500 })),
});

export const parseImportDiffPage: Parser<ImportDiffPage> = cursorPageOf(parseImportDiff);

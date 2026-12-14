import type { DiffKind, DiffValue, ImportBatch, ImportDiff, ImportDiffQuery, ImportStatus } from '@mdm/contracts';

/**
 * Revisión de una importación de UN/LOCODE (P-CEX-08, US-CEX-026; API-MDM-003 §3.8): qué tarjeta filtra qué, qué campos
 * difieren y cuándo se puede aprobar. Funciones puras; el servidor decide igualmente.
 */

export const DIFFS_PER_PAGE = 25;

/** Tarjetas del resumen que filtran la lista. */
export const DIFF_FILTERS = ['all', 'Added', 'Changed', 'Removed', 'decision'] as const;
export type DiffFilter = (typeof DIFF_FILTERS)[number];

/** IM-04 por cursor (0.6.2): la lista crece con «Cargar más». */
export function diffQueryOf(filter: DiffFilter, cursor: string | null): ImportDiffQuery {
  const kind: DiffKind | null = filter === 'Added' || filter === 'Changed' || filter === 'Removed' ? filter : null;
  return { kind, requiresDecision: filter === 'decision' ? true : null, decision: null, applyStatus: null, limit: DIFFS_PER_PAGE, cursor };
}

/** Valor de la dirección (`?ver=`) de cada tarjeta. */
const FILTER_PARAM: Readonly<Record<DiffFilter, string | null>> = { all: null, Added: 'altas', Changed: 'cambios', Removed: 'bajas', decision: 'requieren-decision' };

export function parseDiffFilter(value: string | null): DiffFilter {
  return DIFF_FILTERS.find((filter) => FILTER_PARAM[filter] === value) ?? 'all';
}

export function diffFilterParam(filter: DiffFilter): string | null {
  return FILTER_PARAM[filter];
}

/** Lote que aún se procesa: la pantalla vuelve a leerlo hasta que cambie de estado. */
export function isProcessing(status: ImportStatus): boolean {
  return status === 'Received' || status === 'Parsing' || status === 'Approved' || status === 'Applying';
}

/** Aprobar y rechazar solo tienen sentido en revisión. */
export function isReviewable(batch: Pick<ImportBatch, 'status'>): boolean {
  return batch.status === 'ReadyForReview';
}

/** Por qué no se puede aprobar todavía: `null` si se puede. */
export type ApproveBlock = 'not_ready' | 'pending';

export function approveBlock(batch: Pick<ImportBatch, 'status' | 'counts'>): ApproveBlock | null {
  if (!isReviewable(batch)) return 'not_ready';
  return batch.counts.pendingDecisions > 0 ? 'pending' : null;
}

/** Lo que se aplicará y lo que se excluirá al aprobar: las exclusiones son las decididas «Excluir». */
export function approvalTotals(batch: Pick<ImportBatch, 'counts'>, excluded: number): { readonly applied: number; readonly excluded: number } {
  const total = batch.counts.added + batch.counts.changed + batch.counts.removed + batch.counts.successionProposed;
  return { applied: Math.max(0, total - excluded), excluded };
}

export interface FieldChange {
  readonly field: string;
  readonly before: DiffValue | undefined;
  readonly after: DiffValue | undefined;
}

function same(a: DiffValue | undefined, b: DiffValue | undefined): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item) => b.includes(item));
  return a === b;
}

/** Solo los campos que difieren entre «Vigente» y «Propuesto», en el orden en que llegan. */
export function fieldChanges(diff: Pick<ImportDiff, 'before' | 'after'>): readonly FieldChange[] {
  const before = diff.before ?? {};
  const after = diff.after ?? {};
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return fields.map((field) => ({ field, before: before[field], after: after[field] })).filter((change) => !same(change.before, change.after));
}

/** Diferencias de la página que aún piden decisión: las que se pueden seleccionar en bloque. */
export function pendingOf(diffs: readonly ImportDiff[]): readonly ImportDiff[] {
  return diffs.filter((diff) => diff.requiresDecision && diff.decision === null);
}

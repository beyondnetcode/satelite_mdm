import { TRADE_FUNCTIONS, TRADE_LOCATION_ORIGINS, UNECE_STATUSES, type DiffDecision, type DiffValue, type ImportBatch, type ImportDiff } from '@mdm/contracts';
import { EmptyState, Button, Checkbox, LoadError, Skeleton, formatCivilDate, joinClasses, useSnackbar, TABLE_STYLES } from '@suite/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { portQueries } from '../../../application/port-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { fieldChanges, pendingOf, type DiffFilter } from '../../../domain/import-review.ts';
import { logProblem } from '../../common/problem-text.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { FUNCTION_NAME, ORIGIN_NAME, PORT_TEXTS, REVIEW_TEXTS as R, UNECE_STATUS_NAME } from './texts.ts';
import type { Notice } from './PortImportDecisionDialogs.tsx';

/* Diferencias de un lote de importación de puertos (P-CEX-08): tarjetas, decisión una a una o en bloque y «Cargar más» (G-1867). */

/** Tabla plana estándar de la suite (decisión del propietario del 2026-11-05). */
const HEADER_CELL = TABLE_STYLES.headerCell;
const CELL = joinClasses(TABLE_STYLES.cell, 'py-2');

function isTextList(value: DiffValue): value is readonly string[] {
  return Array.isArray(value);
}

function functionsText(value: readonly string[]): string {
  if (value.length === 0) return '—';
  return value
    .map((item) => {
      const known = TRADE_FUNCTIONS.find((fn) => fn === item);
      return known === undefined ? item : FUNCTION_NAME[known];
    })
    .join(', ');
}

const statusWord = (status: string): string | undefined => ({ Active: PORT_TEXTS.active, Inactive: PORT_TEXTS.inactive } as Readonly<Record<string, string>>)[status];

function scalarText(field: string, value: string | number | boolean): string {
  const text = String(value);
  if (field === 'status') return statusWord(text) ?? text;
  if (field === 'uneceStatusDate' && typeof value === 'string') return formatCivilDate(value);
  const unece = field === 'uneceStatus' ? UNECE_STATUSES.find((item) => item === text) : undefined;
  if (unece !== undefined) return `${unece} · ${UNECE_STATUS_NAME[unece]}`;
  const origin = field === 'origin' ? TRADE_LOCATION_ORIGINS.find((item) => item === text) : undefined;
  return origin === undefined ? text : ORIGIN_NAME[origin];
}

/** Un valor de `before`/`after` como se lee: funciones y orígenes con su nombre, estados en español, nada vacío. */
function valueText(field: string, value: DiffValue | undefined): string {
  if (value === null && field === 'uneceStatus') return PORT_TEXTS.uneceStatusNone;
  if (value === undefined || value === null) return '—';
  return isTextList(value) ? functionsText(value) : scalarText(field, value);
}

const fieldName = (field: string): string => R.fields[field] ?? field;

function DiffChanges({ diff }: { readonly diff: ImportDiff }) {
  const changes = fieldChanges(diff);
  if (changes.length === 0) return null;
  return (
    <>
      <ul className="flex flex-col gap-1 text-body-medium">
        {changes.map((change) => (
          <li key={change.field}>{R.change(fieldName(change.field), valueText(change.field, change.before), valueText(change.field, change.after))}</li>
        ))}
      </ul>
      <table className={joinClasses(TABLE_STYLES.table, 'text-left')}>
        <caption className="sr-only">{`${diff.codeValue ?? ''} · ${R.current} y ${R.proposed}`}</caption>
        <thead>
          <tr className={TABLE_STYLES.headerRow}>
            <th scope="col" className={HEADER_CELL}>{R.field}</th>
            <th scope="col" className={HEADER_CELL}>{R.current}</th>
            <th scope="col" className={HEADER_CELL}>{R.proposed}</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((change) => (
            <tr key={change.field} className={TABLE_STYLES.row}>
              <th scope="row" className={joinClasses(CELL, 'font-normal')}>{fieldName(change.field)}</th>
              <td className={CELL}>{valueText(change.field, change.before)}</td>
              <td className={CELL}>{valueText(change.field, change.after)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function DecisionTag({ diff }: { readonly diff: ImportDiff }) {
  if (diff.decision === 'Accept') return <StatusTag tone="ready" icon="check_circle" text={R.decision.Accept} />;
  if (diff.decision === 'Exclude') return <StatusTag tone="outline" icon="cancel" text={R.decision.Exclude} />;
  return diff.requiresDecision ? <StatusTag tone="attention" icon="edit_note" text={R.pendingTag} /> : null;
}

interface DiffCardProps {
  readonly diff: ImportDiff;
  readonly canDecide: boolean;
  readonly selected: boolean;
  readonly busy: boolean;
  readonly onSelect: (selected: boolean) => void;
  readonly onDecide: (decision: DiffDecision) => void;
}

/** Tarjeta de diferencia (P-CEX-08): «Vigente» y «Propuesto» solo en lo que difiere, dicho también en texto. */
function DiffCard({ diff, canDecide, selected, busy, onSelect, onDecide }: DiffCardProps) {
  const code = diff.codeValue ?? '—';
  const pending = diff.requiresDecision && diff.decision === null;
  return (
    <li className="flex flex-col gap-2 rounded-md border border-outline-variant p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-title-medium">
          <span translate="no" className="tabular-nums">{code}</span>
          <span className="text-body-medium text-on-surface-variant">{R.kind[diff.kind]}</span>
          <DecisionTag diff={diff} />
        </h3>
        {canDecide && pending && <Checkbox label={R.select(code)} checked={selected} readOnly={busy} onChange={onSelect} />}
      </div>
      {diff.kind === 'Removed' && <p className="text-body-medium">{R.removedNote}</p>}
      {diff.kind === 'Added' && <p className="text-body-medium text-on-surface-variant">{R.addedNote}</p>}
      {diff.kind !== 'Removed' && <DiffChanges diff={diff} />}
      {diff.applyError !== null && <p className="text-body-medium">{diff.applyError}</p>}
      {canDecide && diff.requiresDecision && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outlined" aria-label={`${R.accept} ${code}`} disabled={busy || diff.decision === 'Accept'} onClick={() => onDecide('Accept')}>{R.accept}</Button>
          <Button variant="text" aria-label={`${R.exclude} ${code}`} disabled={busy || diff.decision === 'Exclude'} onClick={() => onDecide('Exclude')}>{R.exclude}</Button>
        </div>
      )}
    </li>
  );
}


interface DiffSectionProps {
  readonly batch: ImportBatch;
  readonly filter: DiffFilter;
  readonly canDecide: boolean;
  readonly onNotice: (notice: Notice) => void;
  readonly refresh: () => Promise<void>;
}

/** Las diferencias del filtro por cursor («Cargar más»), con la decisión una a una o en bloque de las pendientes cargadas. */
export function DiffSection({ batch, filter, canDecide, onNotice, refresh }: DiffSectionProps) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const snackbar = useSnackbar();
  const diffs = useInfiniteQuery(portQueries.importDiffs(gateway, role, batch.id, filter));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [deciding, setDeciding] = useState(false);

  async function decide(decisions: ReadonlyArray<{ readonly diffId: string; readonly decision: DiffDecision }>): Promise<void> {
    if (decisions.length === 0 || deciding) return;
    setDeciding(true);
    onNotice({ kind: 'none' });
    const outcome = await attemptWrite(() => gateway.decideImportDiffs(batch.id, { decisions }, batch.version));
    if (outcome.kind === 'saved') {
      setSelected(new Set());
      await refresh();
      setDeciding(false);
      snackbar.show({ text: R.decided(decisions.length) });
      return;
    }
    // 412: otra persona decidió; se recarga el lote con sus decisiones a la vista.
    if (outcome.kind === 'conflict') onNotice({ kind: 'conflict' });
    else {
      logProblem('IM-05', outcome.error);
      onNotice({ kind: 'error', error: outcome.error });
    }
    // Hasta releer no se puede repetir: se enviaría con la versión nueva del lote lo que otra persona decidió y aún no se ve.
    await refresh();
    setDeciding(false);
  }

  if (diffs.isError) return <LoadError subject="diferencias" error={diffs.error} onRetry={() => void diffs.refetch()} />;
  if (diffs.data === undefined) return <Skeleton className="h-28 w-full" />;
  const items = diffs.data.pages.flatMap((page) => page.items);
  const pagePending = pendingOf(items);
  // Lo marcado se conserva tras un 412 o un fallo, pero solo cuenta lo que sigue pendiente: lo demás ya lo decidió otra persona (D-138).
  const chosen = pagePending.filter((diff) => selected.has(diff.id));
  const all = (decision: DiffDecision) => chosen.map((diff) => ({ diffId: diff.id, decision }));
  return (
    <section aria-label={R.caption} className="flex flex-col gap-3">
      {canDecide && pagePending.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Checkbox label={R.selectPage} checked={pagePending.every((diff) => selected.has(diff.id))} readOnly={deciding} onChange={(checked) => setSelected(checked ? new Set(pagePending.map((diff) => diff.id)) : new Set())} />
          <Button variant="outlined" disabled={chosen.length === 0 || deciding} onClick={() => void decide(all('Accept'))}>{R.acceptSelected}</Button>
          <Button variant="text" disabled={chosen.length === 0 || deciding} onClick={() => void decide(all('Exclude'))}>{R.excludeSelected}</Button>
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState icon="search" title={R.noDiffs} />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((diff) => (
            <DiffCard
              key={diff.id}
              diff={diff}
              canDecide={canDecide}
              selected={selected.has(diff.id)}
              busy={deciding}
              onSelect={(checked) =>
                setSelected((previous) => {
                  const next = new Set(previous);
                  if (checked) next.add(diff.id);
                  else next.delete(diff.id);
                  return next;
                })
              }
              onDecide={(decision) => void decide([{ diffId: diff.id, decision }])}
            />
          ))}
        </ul>
      )}
      {diffs.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outlined" disabled={diffs.isFetchingNextPage} onClick={() => void diffs.fetchNextPage()}>
            {diffs.isFetchingNextPage ? R.loading : R.loadMore}
          </Button>
        </div>
      )}
    </section>
  );
}

import { DANGEROUS_GOODS_IMPORT_MAX_BYTES, hasProblemCode, problemFrom, type DangerousGoodsImportResult, type DangerousGoodsImportRow } from '@mdm/contracts';
import { ErrorSummary, InlineNotice, TABLE_STYLES, TableRegion, joinClasses, useSnackbar } from '@suite/ui';
import { useId, useState } from 'react';
import { hasChangesToApply, useDangerousGoodsImport } from '../../../application/dangerous-goods-import.ts';
import { FileField } from '../../common/FileField.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { IMPORT_FIELD_NAMES, IMPORT_TEXTS as T, ROW_ERROR_TEXTS } from './texts.ts';

const ACCEPTED = /\.xlsx$/i;

/** Lo que se sabe del archivo antes de enviarlo: el servidor vuelve a comprobarlo (`422` `file_invalid`). */
function fileIssue(file: File | null): string | undefined {
  if (file === null) return T.fileRequired;
  if (!ACCEPTED.test(file.name)) return T.fileType;
  return file.size > DANGEROUS_GOODS_IMPORT_MAX_BYTES ? T.fileTooLarge : undefined;
}

/** El `422` del archivo va en el campo, con el motivo que da el servidor (`detail`). */
function fileRejection(error: unknown): string | null {
  if (!hasProblemCode(error, 'logistics.dangerous_goods_import.file_invalid')) return null;
  return problemFrom(error)?.detail ?? T.fileType;
}

function rowDetail(row: DangerousGoodsImportRow): string {
  if (row.outcome !== 'REJECTED') return row.changes.length === 0 ? '' : T.changes(row.changes.map((field) => IMPORT_FIELD_NAMES[field] ?? field));
  const cause = (row.errorCode === null ? undefined : ROW_ERROR_TEXTS[row.errorCode]) ?? row.detail ?? '';
  const field = row.field === null ? undefined : IMPORT_FIELD_NAMES[row.field];
  return field === undefined ? cause : `${T.inField(field)}${cause}`;
}

const baseCounters = () =>
  [
    ['processed', T.processed],
    ['created', T.created],
    ['updated', T.updated],
    ['unchanged', T.unchanged],
    ['rejected', T.rejected],
  ] as const;

/** Contadores de la previsualización: procesadas, nuevas, con cambios, sin cambio y rechazadas (y omitidas, si las hay). */
function Summary({ result }: { readonly result: DangerousGoodsImportResult }) {
  const counters = result.summary.skipped > 0 ? [...baseCounters(), ['skipped', T.skipped] as const] : baseCounters();
  return (
    <section aria-label={T.summary} className="flex flex-col gap-2">
      <h3 className="text-title-small text-on-surface">{T.summary}</h3>
      <dl className="grid grid-cols-2 gap-2 medium:grid-cols-3">
        {counters.map(([key, label]) => (
          <div key={key} className={joinClasses('rounded-md border px-3 py-2', key === 'rejected' && result.summary.rejected > 0 ? 'border-error' : 'border-outline-variant')}>
            <dt className="text-label-medium text-on-surface-variant">{label}</dt>
            <dd className="text-title-large tabular-nums text-on-surface">{result.summary[key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Filas con cambios o rechazadas, con su causa y los campos que cambian (las que no cambian solo cuentan). */
function Rows({ rows }: { readonly rows: readonly DangerousGoodsImportRow[] }) {
  if (rows.length === 0) return null;
  const caption = T.rowsCaption(rows.length);
  return (
    <TableRegion label={caption}>
      <table className={TABLE_STYLES.table}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className={TABLE_STYLES.headerRow}>
            {[T.line, T.kind, T.code, T.outcome, T.detail].map((heading) => (
              <th key={heading} scope="col" className={TABLE_STYLES.headerCell}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.line} className={TABLE_STYLES.rowTwoLines}>
              <td className={joinClasses(TABLE_STYLES.cell, 'tabular-nums')}>{row.line}</td>
              <td className={TABLE_STYLES.cell}>{T.kindLabel(row.kind)}</td>
              <td className={TABLE_STYLES.cell}>
                <span translate="no">{row.code === '' ? '—' : row.code}</span>
              </td>
              <td className={joinClasses(TABLE_STYLES.cell, row.outcome === 'REJECTED' && 'text-error')}>{T.outcomeLabel[row.outcome]}</td>
              <td className={joinClasses(TABLE_STYLES.cell, 'py-2')}>{rowDetail(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}

/**
 * «Importar clases IMO» (DI-02 y DI-03, §3.9; flujo de la carga masiva de UMS): se elige el libro, se previsualiza sin
 * escribir —contadores y filas con cambios o rechazadas— y se confirma con su huella y su versión del catálogo. Si el
 * catálogo o el archivo cambiaron (`409` `preview_stale`), se dice y se vuelve a previsualizar el mismo archivo.
 * Cambiar el archivo descarta la previsualización.
 */
export function DangerousGoodsImportSheet({ onClose }: { readonly onClose: () => void }) {
  const flow = useDangerousGoodsImport();
  const snackbar = useSnackbar();
  const formId = useId();
  const fileId = `${formId}-archivo`;
  const [fileError, setFileError] = useState<string | undefined>(undefined);
  const { phase } = flow;
  const previewed = phase.kind === 'previewed' ? phase.result : null;
  const file = phase.kind === 'applied' ? null : phase.file;

  // Aplicado: se cierra con el aviso del resultado; `409` `preview_stale` deja la hoja con el aviso y el mismo archivo.
  const confirm = async (): Promise<SubmitResult> => {
    try {
      const outcome = await flow.execute();
      if (outcome.kind === 'stale') return { kind: 'idle' };
      const { summary } = outcome.result;
      const applied = T.applied(summary.created, summary.updated);
      snackbar.show({ text: summary.skipped > 0 ? `${applied} ${T.appliedSkipped(summary.skipped)}` : applied });
      onClose();
      return { kind: 'idle' };
    } catch (error: unknown) {
      logProblem('DI-03', error);
      return { kind: 'failed', error };
    }
  };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (phase.kind === 'previewed') return confirm();
    const issue = fileIssue(file);
    setFileError(issue);
    if (file === null || issue !== undefined) return { kind: 'invalid' };
    try {
      await flow.preview(file);
      return { kind: 'idle' };
    } catch (error: unknown) {
      const rejected = fileRejection(error);
      if (rejected !== null) {
        setFileError(rejected);
        return { kind: 'invalid' };
      }
      logProblem('DI-02', error);
      return { kind: 'failed', error };
    }
  });

  if (phase.kind === 'applied') return null;

  const nothing = previewed !== null && !hasChangesToApply(previewed);
  return (
    <FormSheet
      title={T.title}
      formId={formId}
      {...actionLabels(previewed === null, phase.kind === 'choosing' && phase.stale)}
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={nothing}
      dirty={file !== null}
      onClose={onClose}
      notices={
        <>
          {phase.kind === 'choosing' && phase.stale && <InlineNotice severity="warning" announce title={T.stale} />}
          <WriteNotice state={submit.state} />
          <ErrorSummary errors={submit.state.kind === 'invalid' && fileError !== undefined ? [{ fieldId: fileId, message: fileError }] : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <p className="text-body-medium text-on-surface-variant">{T.intro}</p>
      <p className="text-body-medium text-on-surface-variant">{T.rules}</p>
      <InlineNotice severity="info" title={T.excelWarning} />
      <FileField
        fieldId={fileId}
        initialFocus
        label={T.file}
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        help={T.fileHelp}
        error={fileError}
        disabled={submit.pending}
        onFile={(chosen) => {
          flow.choose(chosen);
          setFileError(undefined);
          submit.dismiss();
        }}
      />
      {previewed !== null && (
        <>
          <Summary result={previewed} />
          {nothing && <p className="text-body-medium text-on-surface-variant">{T.nothingToApply}</p>}
          <Rows rows={previewed.rows} />
        </>
      )}
    </FormSheet>
  );
}

/** Verbo y texto de progreso del botón: previsualizar (o volver a hacerlo si quedó desfasada) o confirmar la importación. */
function actionLabels(previewing: boolean, stale: boolean): { readonly submitLabel: string; readonly pendingLabel: string } {
  if (!previewing) return { submitLabel: T.confirm, pendingLabel: T.applying };
  return { submitLabel: stale ? T.previewAgain : T.preview, pendingLabel: T.previewing };
}

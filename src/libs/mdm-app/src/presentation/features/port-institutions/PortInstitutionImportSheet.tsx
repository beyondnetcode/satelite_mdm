import { PORT_INSTITUTION_IMPORT_COLUMNS, hasProblemCode, problemFrom, type PortInstitutionImportColumn, type PortInstitutionImportReport } from '@mdm/contracts';
import { Button, Icon, InlineNotice, ModalDialog, TABLE_STYLES, TableRegion, buttonStyles, joinClasses, useSnackbar, useWindowSizeClass } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { PortInstitutionCache } from '../../../application/port-institution-queries.ts';
import { PORT_INSTITUTION_TEMPLATE_FILE, errorLines, importFileIssue, portInstitutionTemplateCsv, stageOf, type ImportStage } from '../../../domain/port-institution-import.ts';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { IMPORT_COLUMN_NAME, IMPORT_TEXTS as T } from './texts.ts';

/** La plantilla como enlace de descarga: la genera el navegador (§4.3), sin endpoint ni código que crear y revocar. */
const TEMPLATE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(portInstitutionTemplateCsv())}`;

function isColumn(field: string): field is PortInstitutionImportColumn {
  return (PORT_INSTITUTION_IMPORT_COLUMNS as readonly string[]).includes(field);
}

function fieldName(field: string | null): string {
  if (field === null) return T.wholeRow;
  return isColumn(field) ? IMPORT_COLUMN_NAME[field] : field;
}

/**
 * El rechazo del servidor que pertenece al campo «Archivo», o `null`: `413`, `415` y los `400` del archivo entero
 * (`validation.too_many_rows`, `validation.encoding_invalid` en `errors.file`, como responde `mdm-api`). La cabecera mal puesta
 * no es un rechazo: llega como una fila del informe.
 */
function fileRejection(error: unknown): string | null {
  const problem = problemFrom(error);
  if (problem === null) return null;
  if (problem.status === 413) return T.fileIssues.too_large;
  if (problem.status === 415) return T.fileIssues.type;
  if (problem.code === 'validation.too_many_rows') return T.tooManyRows;
  if (problem.code !== 'validation.failed') return null;
  const rule = problem.errors.file?.[0];
  if (rule === 'validation.too_many_rows') return T.tooManyRows;
  return rule === undefined ? null : T.unreadable;
}

/** El informe del `422` import_invalid, si lo trae. */
function rejectedReport(error: unknown): PortInstitutionImportReport | null {
  return hasProblemCode(error, 'logistics.port_institution.import_invalid') ? (problemFrom(error)?.importReport ?? null) : null;
}

/** Filas con error del informe: tabla desde `medium`, lista en `compact` (sin tablas a 320 px, WCAG 1.4.10). */
function ErrorReport({ report }: { readonly report: PortInstitutionImportReport }) {
  const compact = useWindowSizeClass() === 'compact';
  if (compact) {
    return (
      <ul aria-label={T.reportCaption} className="flex flex-col gap-2">
        {report.errors.map((error, index) => (
          <li key={`${String(error.line)}-${String(index)}`} className="rounded-md border border-outline-variant p-3 text-body-medium">
            <span className="text-label-large">
              {T.line} {error.line} · {fieldName(error.field)}
            </span>
            <span className="block text-on-surface-variant">{error.message}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <TableRegion label={T.reportCaption}>
      <table className={joinClasses(TABLE_STYLES.table, 'text-left')}>
        <caption className="sr-only">{T.reportCaption}</caption>
        <thead>
          <tr className={TABLE_STYLES.headerRow}>
            <th scope="col" className={TABLE_STYLES.headerCell}>{T.line}</th>
            <th scope="col" className={TABLE_STYLES.headerCell}>{T.field}</th>
            <th scope="col" className={TABLE_STYLES.headerCell}>{T.reason}</th>
          </tr>
        </thead>
        <tbody>
          {report.errors.map((error, index) => (
            <tr key={`${String(error.line)}-${String(index)}`} className={TABLE_STYLES.rowOneLine}>
              <th scope="row" className={joinClasses(TABLE_STYLES.cell, 'font-normal tabular-nums')}>{error.line}</th>
              <td className={TABLE_STYLES.cell}>{fieldName(error.field)}</td>
              <td className={TABLE_STYLES.cell}>{error.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}

/** Resultado de la validación: lo que se anuncia y, con errores, el informe. */
function StageNotice({ stage, loadRejected }: { readonly stage: ImportStage; readonly loadRejected: boolean }) {
  if (stage.kind === 'idle') return null;
  const { report } = stage;
  if (stage.kind === 'ready') {
    return <InlineNotice severity="info" announce title={report.rows === 1 ? T.validOne : T.valid(report.rows)} />;
  }
  if (report.errors.length === 0) return <InlineNotice severity="error" announce title={T.rowsRequired} />;
  return (
    <div className="flex flex-col gap-3">
      <InlineNotice severity="error" announce title={loadRejected ? T.rejectedOnLoad : T.invalid(report.rows, errorLines(report).length)} />
      <ErrorReport report={report} />
    </div>
  );
}

interface Props {
  readonly cache: PortInstitutionCache;
  readonly onClose: () => void;
}

/**
 * «Carga masiva» (PROP-MDM-008 §6; PI-07 con `logistics.maintain`): 1) descargar la plantilla, 2) elegir el `.csv` (≤ 1 MiB),
 * 3) «Validar» lanza un `dryRun` y muestra las filas en error (línea, campo, motivo) y 4) «Cargar N asociaciones», habilitado
 * solo con un informe sin errores del archivo elegido. Todo o nada: con errores no se carga ninguna fila.
 */
export function PortInstitutionImportSheet({ cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const compact = useWindowSizeClass() === 'compact';
  const validateFormId = useId();
  const loadFormId = useId();
  const fileId = `${validateFormId}-file`;
  const loadHelpId = `${loadFormId}-help`;
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>(undefined);
  const [stage, setStage] = useState<ImportStage>({ kind: 'idle' });
  const [loadRejected, setLoadRejected] = useState(false);
  const loaded = useRef(false);

  /** El rechazo del servidor: del archivo, el informe del `422` o, si no, el aviso genérico. */
  function rejection(operation: string, error: unknown): SubmitResult {
    const report = rejectedReport(error);
    if (report !== null) {
      setStage(stageOf(report));
      return { kind: 'idle' };
    }
    const message = fileRejection(error);
    if (message !== null) {
      setFileError(message);
      return { kind: 'invalid' };
    }
    logProblem(operation, error);
    return { kind: 'failed', error };
  }

  const validate = useSubmitAction(async (): Promise<SubmitResult> => {
    if (loaded.current) return { kind: 'idle' };
    setLoadRejected(false);
    const issue = importFileIssue(file);
    if (file === null || issue !== null) {
      setFileError(T.fileIssues[issue ?? 'required']);
      return { kind: 'invalid' };
    }
    try {
      setStage(stageOf(await gateway.importPortInstitutions({ file, dryRun: true })));
      return { kind: 'idle' };
    } catch (error: unknown) {
      setStage({ kind: 'idle' });
      return rejection('PI-07 dryRun', error);
    }
  });

  const load = useSubmitAction(async (): Promise<SubmitResult> => {
    if (loaded.current || stage.kind !== 'ready' || file === null) return { kind: 'idle' };
    try {
      const report = await gateway.importPortInstitutions({ file, dryRun: false });
      loaded.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.loaded(report.created) });
      onClose();
      return { kind: 'idle' };
    } catch (error: unknown) {
      setLoadRejected(rejectedReport(error) !== null);
      return rejection('PI-07', error);
    }
  });

  const pending = validate.pending || load.pending;
  const canLoad = stage.kind === 'ready' && !pending;
  const fileHasError = fileError !== undefined;

  return (
    <ModalDialog
      open
      title={T.title}
      variant={compact ? 'full-screen' : 'side-sheet'}
      closable={!pending}
      onClose={() => {
        if (!pending) onClose();
      }}
      actions={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" form={validateFormId} variant="outlined" aria-disabled={pending ? true : undefined} aria-busy={validate.pending}>
            {validate.pending ? T.validating : T.validate}
          </Button>
          <Button
            type="submit"
            form={loadFormId}
            variant="filled"
            aria-disabled={canLoad ? undefined : true}
            aria-describedby={canLoad ? undefined : loadHelpId}
            aria-busy={load.pending}
          >
            {load.pending ? T.loading : T.load(stage.kind === 'idle' ? 0 : stage.report.rows)}
          </Button>
        </>
      }
    >
      <form id={loadFormId} onSubmit={load.submit} hidden />
      <form id={validateFormId} noValidate onSubmit={validate.submit} className="flex flex-col gap-4 pt-2">
        <WriteNotice state={validate.state} />
        <WriteNotice state={load.state} />
        <p className="text-body-medium text-on-surface-variant">{T.steps}</p>
        <a href={TEMPLATE_HREF} download={PORT_INSTITUTION_TEMPLATE_FILE} className={joinClasses(buttonStyles('tonal'), 'self-start')}>
          <Icon name="download" className="size-4.5" />
          {T.template}
        </a>
        <div className="flex flex-col gap-1">
          <label htmlFor={fileId} className="text-title-small text-on-surface">
            {T.file}
            <span aria-hidden="true"> *</span> <span className="sr-only">(obligatorio)</span>
          </label>
          <input
            id={fileId}
            data-autofocus=""
            type="file"
            accept=".csv,text/csv"
            required
            aria-invalid={fileHasError ? true : undefined}
            aria-describedby={`${fileId}-apoyo`}
            disabled={pending}
            className={joinClasses(
              'min-h-12 rounded-sm text-body-medium file:me-3 file:min-h-10 file:rounded-full file:border file:border-outline file:bg-surface file:px-4 file:text-label-large file:text-primary',
              fileHasError && 'text-error',
            )}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setFileError(undefined);
              setStage({ kind: 'idle' });
              setLoadRejected(false);
            }}
          />
          <p id={`${fileId}-apoyo`} className={joinClasses('text-body-small', fileHasError ? 'text-error' : 'text-on-surface-variant')}>
            {fileError ?? T.fileHelp}
          </p>
        </div>
        <StageNotice stage={stage} loadRejected={loadRejected} />
        {!canLoad && (
          <p id={loadHelpId} className="sr-only">
            {T.loadDisabled}
          </p>
        )}
      </form>
    </ModalDialog>
  );
}

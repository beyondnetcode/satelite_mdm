import { IMPORT_MAX_BYTES, MdmNetworkError, hasProblemCode, problemFrom } from '@mdm/contracts';
import { DateField, ErrorSummary, TextField, useSnackbar } from '@suite/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { portKeys } from '../../../application/port-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { FileField } from '../../common/FileField.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { PORT_IMPORTS_PATH } from '../../mdm-roots.ts';
import { UPLOAD_TEXTS as U } from './texts.ts';

const ACCEPTED = /\.(csv|zip)$/i;
const VERSION_PREFIX = 'UN/LOCODE ';

interface Errors {
  readonly file?: string | undefined;
  readonly version?: string | undefined;
  readonly cutoff?: string | undefined;
}

/** Lo que se sabe del archivo antes de enviarlo: el servidor vuelve a comprobarlo (`413`, `415`, `422`). */
function fileIssue(file: File | null): string | undefined {
  if (file === null) return U.fileRequired;
  if (file.size > IMPORT_MAX_BYTES) return U.fileTooLarge;
  return ACCEPTED.test(file.name) ? undefined : U.fileType;
}

/** Lo que se dice en el campo «Archivo» y, si ayuda a seguir, el texto del enlace a Importaciones. */
interface FileIssue {
  readonly message: string;
  readonly link: string | null;
}

/** El rechazo del servidor que pertenece al campo «Archivo», o que no contestó: entonces no se sabe si el lote quedó creado. */
function fileRejection(error: unknown): FileIssue | null {
  if (error instanceof MdmNetworkError) return { message: U.unanswered, link: U.openImports };
  if (hasProblemCode(error, 'geo.import.duplicate_file')) return { message: U.duplicate, link: U.openDuplicate };
  if (hasProblemCode(error, 'geo.import.file_unsupported')) return { message: U.fileUnreadable, link: null };
  const status = problemFrom(error)?.status;
  if (status === 413) return { message: U.fileTooLarge, link: null };
  if (status === 415) return { message: U.fileType, link: null };
  return null;
}

/**
 * D-CEX-12 (US-CEX-025; IM-02 con `geo.maintain`): la fuente es UN/LOCODE (UNECE), fija, con licencia de uso interno
 * (G-616); se indica el archivo, la versión de la publicación y la fecha de corte. Nada cambia hasta que se apruebe el lote.
 */
export function ImportUploadSheet({ onClose }: { readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const navigate = useNavigate();
  const formId = useId();
  const fileId = `${formId}-file`;
  const versionId = `${formId}-version`;
  const cutoffId = `${formId}-cutoff`;
  const [file, setFile] = useState<File | null>(null);
  const [version, setVersion] = useState('');
  const [cutoff, setCutoff] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [importsLink, setImportsLink] = useState<string | null>(null);
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    setImportsLink(null);
    const found: Errors = {
      ...(fileIssue(file) === undefined ? {} : { file: fileIssue(file) }),
      ...(version.trim() === '' ? { version: U.versionRequired } : {}),
      ...(cutoff === '' ? { cutoff: U.cutoffRequired } : {}),
    };
    setErrors(found);
    if (file === null || Object.keys(found).length > 0) return { kind: 'invalid' };
    const typed = version.trim();
    const sourceVersion = typed.toUpperCase().startsWith(VERSION_PREFIX) ? typed : `${VERSION_PREFIX}${typed}`;
    try {
      await gateway.uploadImport({ file, metadata: { sourceCode: 'UNECE', sourceVersion, dataCutoffDate: cutoff, format: 'UNLOCODE_CSV', countryCode: null } });
    } catch (error: unknown) {
      const rejection = fileRejection(error);
      if (rejection !== null) {
        if (error instanceof MdmNetworkError) {
          logProblem('IM-02', error);
          // El archivo pudo llegar: la lista se vuelve a pedir para que el lote, si existe, se vea.
          void queryClient.invalidateQueries({ queryKey: portKeys.imports(role) });
        }
        setImportsLink(rejection.link);
        setErrors({ file: rejection.message });
        return { kind: 'invalid' };
      }
      logProblem('IM-02', error);
      return { kind: 'failed', error };
    }
    saved.current = true;
    await queryClient.invalidateQueries({ queryKey: portKeys.imports(role) });
    snackbar.show({ text: U.received });
    onClose();
    void navigate(PORT_IMPORTS_PATH);
    return { kind: 'idle' };
  });

  const summary = [
    ...(errors.file === undefined ? [] : [{ fieldId: fileId, message: errors.file }]),
    ...(errors.version === undefined ? [] : [{ fieldId: versionId, message: errors.version }]),
    ...(errors.cutoff === undefined ? [] : [{ fieldId: cutoffId, message: errors.cutoff }]),
  ];

  return (
    <FormSheet
      title={U.title}
      formId={formId}
      submitLabel={U.submit}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={file !== null || version !== '' || cutoff !== ''}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <dl className="grid gap-3 medium:grid-cols-2">
        <div>
          <dt className="text-label-medium text-on-surface-variant">{U.source}</dt>
          <dd className="text-body-large">{U.sourceValue}</dd>
        </div>
        <div>
          <dt className="text-label-medium text-on-surface-variant">{U.license}</dt>
          <dd className="text-body-large">{U.licenseValue}</dd>
        </div>
      </dl>
      <FileField
        fieldId={fileId}
        initialFocus
        label={U.file}
        accept=".csv,.zip"
        help={U.fileHelp}
        error={errors.file}
        disabled={submit.pending}
        onFile={(chosen) => {
          setFile(chosen);
          setErrors((previous) => ({ ...previous, file: undefined }));
          setImportsLink(null);
        }}
      >
        {importsLink !== null && (
          <Link to={PORT_IMPORTS_PATH} onClick={onClose} className="text-body-medium text-primary underline underline-offset-4">
            {importsLink}
          </Link>
        )}
      </FileField>
      <TextField
        fieldId={versionId}
        label={U.version}
        required
        help={U.versionHelp}
        value={version}
        maxLength={40}
        autoComplete="off"
        readOnly={submit.pending}
        error={errors.version}
        onChange={(event) => {
          setVersion(event.target.value);
          setErrors((previous) => ({ ...previous, version: undefined }));
        }}
      />
      <DateField
        fieldId={cutoffId}
        label={U.cutoff}
        required
        value={cutoff}
        error={errors.cutoff}
        onValueChange={(value) => {
          setCutoff(value);
          setErrors((previous) => ({ ...previous, cutoff: undefined }));
        }}
      />
    </FormSheet>
  );
}

import { useSnackbar } from '@suite/ui';
import { useRef, useState, type ReactNode } from 'react';
import { attemptWrite } from '../../../application/party-writes.ts';
import { logProblem, type ProblemContext } from '../problem-text.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from './use-submit-action.ts';
import { WriteNotice } from './WriteNotice.tsx';

/** Los textos de desactivar y activar de un catálogo: cada uno los tiene en su `texts.ts`. */
export interface ToggleStatusTexts {
  readonly deactivateTitle: (subject: string) => string;
  readonly activateTitle: (subject: string) => string;
  readonly deactivateConfirm: string;
  readonly activateConfirm: string;
  readonly deactivateBody: string;
  readonly activateBody: string;
  readonly deactivated: (subject: string) => string;
  readonly activated: (subject: string) => string;
}

interface Props {
  readonly action: 'deactivate' | 'activate';
  /** Con qué se nombra el registro en el título y en el aviso de éxito: su nombre, su código o, en las naves, el IMO. */
  readonly subject: string;
  /** La línea que identifica el registro bajo el título. */
  readonly identity: ReactNode;
  /** La versión con la que se abrió: va en `If-Match`. */
  readonly version: number;
  readonly texts: ToggleStatusTexts;
  /** El aviso del `412`. */
  readonly conflictText: string;
  readonly notFoundSubject: NonNullable<ProblemContext['notFoundSubject']>;
  /** Las operaciones del contrato, para el registro de errores (`C-22`, `VS-06`…). */
  readonly operations: { readonly deactivate: string; readonly activate: string };
  /** La escritura de `action` con la versión vigente. */
  readonly write: (version: number) => Promise<unknown>;
  /** Lee el registro de nuevo («Recargar y revisar»): `null` si ya no existe. */
  readonly reload: () => Promise<{ readonly version: number } | null>;
  readonly afterWrite: () => Promise<void>;
  readonly onClose: () => void;
  /** Lo que el catálogo añade bajo el texto (p. ej. cuántas empresas tienen la unidad). */
  readonly children?: ReactNode;
}

/**
 * Confirmación común de desactivar o reactivar un registro de catálogo de MDM. Es reversible (tono primario). Envía la versión con la
 * que se abrió; ante `412`, aviso con «Recargar y revisar», que relee el registro y adopta su versión nueva. Foco inicial en «Cancelar».
 * Cada catálogo la envuelve con sus textos, sus operaciones y su llamada al gateway.
 */
export function ToggleStatusDialog({ action, subject, identity, texts: T, operations, write, reload, afterWrite, onClose, children, ...notice }: Props) {
  const snackbar = useSnackbar();
  const [version, setVersion] = useState(notice.version);
  const [reloading, setReloading] = useState(false);
  const saved = useRef(false);
  const deactivating = action === 'deactivate';

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const outcome = await attemptWrite(() => write(version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await afterWrite();
      snackbar.show({ text: deactivating ? T.deactivated(subject) : T.activated(subject) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(operations[action], outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reloadAndReview(): Promise<void> {
    setReloading(true);
    try {
      const fresh = await reload();
      if (fresh === null) return;
      setVersion(fresh.version);
      submit.dismiss();
    } finally {
      setReloading(false);
    }
  }

  return (
    <ConfirmDialog
      title={deactivating ? T.deactivateTitle(subject) : T.activateTitle(subject)}
      confirmLabel={deactivating ? T.deactivateConfirm : T.activateConfirm}
      tone="primary"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={
        <WriteNotice
          state={submit.state}
          onReload={() => void reloadAndReview()}
          onDiscard={onClose}
          reloading={reloading}
          conflictText={notice.conflictText}
          context={{ notFoundSubject: notice.notFoundSubject }}
        />
      }
    >
      {identity}
      <p>{deactivating ? T.deactivateBody : T.activateBody}</p>
      {children}
    </ConfirmDialog>
  );
}

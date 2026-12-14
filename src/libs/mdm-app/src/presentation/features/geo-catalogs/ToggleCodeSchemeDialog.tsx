import type { CodeScheme } from '@mdm/contracts';
import { TextAreaField, useSnackbar } from '@suite/ui';
import { useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedVersion, type GeoCatalogCache } from '../../../application/geo-catalog-writes.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { REASON_MAX } from '../../../domain/place-edit-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { CODE_SCHEME_DIALOG_TEXTS as T } from './texts.ts';

interface Props {
  readonly scheme: CodeScheme;
  /** `deactivate` (SC-05) o `activate` (SC-06). */
  readonly action: 'deactivate' | 'activate';
  readonly cache: GeoCatalogCache<CodeScheme>;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar un esquema de código (D-GEO-16, SC-05 y SC-06): reversible, por eso el botón es primario.
 * Desactivar explica que los códigos existentes siguen resolviendo. Motivo opcional; versión del esquema con la que se
 * abrió y, ante `412`, «Recargar y revisar». Foco inicial en «Cancelar».
 */
export function ToggleCodeSchemeDialog({ scheme, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedVersion(scheme, scheme.code, cache);
  const [reason, setReason] = useState('');
  const saved = useRef(false);
  const deactivating = action === 'deactivate';

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const request = { reason: reason.trim() === '' ? null : reason.trim().slice(0, REASON_MAX) };
    const outcome = await attemptWrite(() =>
      deactivating ? gateway.deactivateCodeScheme(scheme.code, request, loaded.version) : gateway.activateCodeScheme(scheme.code, request, loaded.version),
    );
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: deactivating ? T.deactivated(scheme.code) : T.activated(scheme.code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(deactivating ? 'SC-05' : 'SC-06', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={deactivating ? T.deactivateTitle(scheme.name) : T.activateTitle(scheme.name)}
      confirmLabel={deactivating ? T.deactivateConfirm : T.activateConfirm}
      tone="primary"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={
        <WriteNotice
          state={submit.state}
          onReload={() => void reload()}
          onDiscard={onClose}
          reloading={loaded.reloading}
          conflictText={T.toggleConflict}
          context={{ notFoundSubject: T.notFoundSubject }}
        />
      }
    >
      <p className="text-body-large text-on-surface">{`${scheme.name} (${scheme.code})`}</p>
      <p>{deactivating ? T.deactivateBody : T.activateBody}</p>
      <TextAreaField label={T.reason} value={reason} max={REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

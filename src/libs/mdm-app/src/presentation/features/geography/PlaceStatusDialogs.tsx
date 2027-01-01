import { type OfficialCode } from '@mdm/contracts';
import { DateField, TextAreaField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedPlace } from '../../../application/place-writes.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { useToday } from '../../../application/tenant-region.ts';
import { REASON_MAX } from '../../../domain/place-edit-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { PLACE_EDIT_TEXTS as T } from './texts.ts';
import type { PlaceDialogProps } from './PlaceEditDialogs.tsx';

/* Vencer un código oficial y desactivar o reactivar un lugar (G-1867). */

interface ExpireProps extends PlaceDialogProps {
  readonly code: OfficialCode;
  /** Nombre del sistema de códigos para el título («Ubigeo INEI 150122»). */
  readonly schemeName: string;
}

/**
 * Vencer un código (CD-03, observación 29): confirmación con «Vence el» (por defecto, hoy) y motivo opcional. El código
 * no se borra: sigue sirviendo para encontrar el lugar con documentos antiguos. El principal solo lo vence quien aprueba
 * (`geo.approve`) y no puede dejar al lugar sin código vigente.
 */
export function ExpirePlaceCodeDialog({ place, code, schemeName, cache, onClose }: ExpireProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const dateId = useId();
  const loaded = useLoadedPlace(place.version, cache);
  const today = useToday();
  const [validTo, setValidTo] = useState(() => today);
  const [reason, setReason] = useState('');
  const [dateError, setDateError] = useState<string | undefined>(undefined);
  const saved = useRef(false);
  const label = `${schemeName} ${code.value}`;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    if (validTo !== '' && code.validFrom !== null && validTo < code.validFrom) {
      setDateError(T.expireBeforeStart);
      document.getElementById(dateId)?.focus();
      return { kind: 'invalid' };
    }
    const request = { validTo: validTo === '' ? null : validTo, reason: reason.trim() === '' ? null : reason.trim().slice(0, REASON_MAX) };
    const outcome = await attemptWrite(() => gateway.expirePlaceCode(place.id, code.codeId, request, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.codeExpired });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem('CD-03', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={T.expireCodeTitle(label)}
      confirmLabel={T.expireCode}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={T.toggleConflict} context={{ notFoundSubject: T.notFound }} />}
    >
      <p>{T.expireCodeBody}</p>
      {code.isCanonical && <p>{T.expireCanonicalNote}</p>}
      <DateField
        fieldId={dateId}
        label={T.expireDate}
        value={validTo}
        error={dateError}
        onValueChange={(value) => {
          setValidTo(value);
          setDateError(undefined);
        }}
      />
      <TextAreaField label={T.reasonLabel} value={reason} max={REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

interface ToggleProps extends PlaceDialogProps {
  /** `deactivate` (PL-09) o `reactivate` (PL-10). */
  readonly action: 'deactivate' | 'reactivate';
}

/**
 * Desactivar o reactivar un lugar (PL-09 y PL-10, observación 29; `geo.maintain`): reversible, por eso el botón es
 * primario. Desactivar explica que las sedes existentes se conservan y que el lugar deja de ofrecerse; no se puede si
 * tiene lugares activos que dependen de él (`geo.place.has_children`).
 */
export function TogglePlaceDialog({ place, action, cache, onClose }: ToggleProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedPlace(place.version, cache);
  const [reason, setReason] = useState('');
  const saved = useRef(false);
  const deactivating = action === 'deactivate';
  // La lista «Sedes que usan este lugar» no está en la ficha con `mdm-api`.
  const listsSites = !useInPartyApiArea();

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const request = { reason: reason.trim() === '' ? null : reason.trim().slice(0, REASON_MAX) };
    const outcome = await attemptWrite(() => (deactivating ? gateway.deactivatePlace(place.id, request, loaded.version) : gateway.reactivatePlace(place.id, request, loaded.version)));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: deactivating ? T.deactivated : T.reactivated });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(deactivating ? 'PL-09' : 'PL-10', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={deactivating ? T.deactivateTitle(place.officialName) : T.reactivateTitle(place.officialName)}
      confirmLabel={deactivating ? T.deactivate : T.reactivate}
      tone="primary"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={T.toggleConflict} context={{ notFoundSubject: T.notFound }} />}
    >
      <p>{deactivating ? T.deactivateBody : T.reactivateBody}</p>
      {deactivating && listsSites && <p>{T.deactivateWithUsers}</p>}
      <TextAreaField label={T.reasonLabel} value={reason} max={REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

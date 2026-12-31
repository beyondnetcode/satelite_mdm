import { problemFrom, type PartyBusinessUnit } from '@mdm/contracts';
import { DateField, TextAreaField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { useToday } from '../../../../application/tenant-region.ts';
import { checkEndDate, defaultEndDate } from '../../../../domain/business-unit-assignment.ts';
import { ConfirmDialog } from '../../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../../common/problem-text.ts';
import { BUSINESS_UNIT_DIALOG_TEXTS as T, BUSINESS_UNIT_TAB_TEXTS as U, endDateMessage } from '../business-unit-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

const REASON_MAX = 500;

interface Props extends PartyDialogProps {
  readonly assignment: PartyBusinessUnit;
}

/**
 * D-MDM-22 «Terminar unidad de negocio» (PROP-MDM-006 §9.2, BU-UC-04): confirmación terminal, tono `danger`, con «Termina el»
 * (por defecto, el menor entre hoy y su «hasta»; una programada queda anulada) y motivo opcional. Se admite con la
 * organización o el rol suspendidos. Foco inicial en «Cancelar».
 */
export function EndBusinessUnitDialog({ party, assignment, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const dateId = useId();
  const loaded = useLoadedVersion(party.version, cache);
  const today = useToday();
  const [validTo, setValidTo] = useState(() => defaultEndDate(assignment, today));
  const [reason, setReason] = useState('');
  const [dateError, setDateError] = useState<string | undefined>(undefined);
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const issue = checkEndDate(validTo, assignment);
    setDateError(issue === null ? undefined : endDateMessage(issue));
    if (issue !== null) {
      document.getElementById(dateId)?.focus();
      return { kind: 'invalid' };
    }
    const request = { validTo, reason: reason.trim() === '' ? null : reason.trim().slice(0, REASON_MAX) };
    const outcome = await attemptWrite(() => gateway.endBusinessUnitAssignment(party.id, assignment.id, request, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.ended(assignment.businessUnitName) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (isDateRejection(outcome.error)) {
      setDateError(problemSentence(outcome.error));
      return { kind: 'invalid' };
    }
    logProblem('BU-05', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={T.endTitle(assignment.businessUnitName, party.legalName)}
      confirmLabel={T.endConfirm}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} context={{ partyStatus: party.status }} />}
    >
      <p className="tabular-nums">{U.validity(assignment.validFrom, assignment.validTo)}</p>
      <p>{T.endBody}</p>
      <DateField
        fieldId={dateId}
        label={T.endDate}
        help={T.endDateHelp}
        value={validTo}
        error={dateError}
        onValueChange={(value) => {
          setValidTo(value);
          setDateError(undefined);
        }}
      />
      <TextAreaField label={T.reason} value={reason} max={REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

/** `400` de la fecha (`validation.failed` en `validTo`): va en su campo, no en el aviso. */
function isDateRejection(error: unknown): boolean {
  const problem = problemFrom(error);
  return problem?.code === 'validation.failed' && Object.hasOwn(problem.errors, 'validTo');
}

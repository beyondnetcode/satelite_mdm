import type { PartyClassification } from '@mdm/contracts';
import { DateField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { mdmQueries } from '../../../../application/queries.ts';
import { useToday } from '../../../../application/tenant-region.ts';
import { classificationNames } from '../../../../domain/classification-form.ts';
import { checkTerminationDate, defaultTerminationDate } from '../../../../domain/role-state.ts';
import { ConfirmDialog } from '../../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { fieldMessage } from '../../../common/field-messages.ts';
import { logProblem } from '../../../common/problem-text.ts';
import { CLASSIFICATION_TEXTS as T } from '../classification-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

/** «Terminar clasificación» (P-31, D-074): deja de valer tras la fecha y queda entre las anteriores. */
export function EndClassificationDialog({ party, classification, cache, onClose }: PartyDialogProps & { readonly classification: PartyClassification }) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const dateId = useId();
  const loaded = useLoadedVersion(party.version, cache);
  const today = useToday();
  const schemes = useQuery(mdmQueries.classificationSchemes(gateway)).data ?? [];
  const names = classificationNames(classification, schemes);
  const [validTo, setValidTo] = useState(() => defaultTerminationDate(classification, today));
  const [dateError, setDateError] = useState<string | undefined>(undefined);
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const issue = checkTerminationDate(validTo, classification, today);
    setDateError(issue === null ? undefined : fieldMessage('terminationDate', issue));
    if (issue !== null) {
      document.getElementById(dateId)?.focus();
      return { kind: 'invalid' };
    }
    const request = { validTo: validTo === '' ? today : validTo, reason: null };
    const outcome = await attemptWrite(() => gateway.endClassification(party.id, classification.classificationId, request, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.ended });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem('P-31', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={T.endTitle}
      confirmLabel={T.endConfirm}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={
        <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} context={{ notFoundSubject: 'la clasificación' }} />
      }
    >
      <p className="text-body-large text-on-surface">{`${names.scheme}: ${names.value}`}</p>
      <p>{T.endBody}</p>
      <DateField
        fieldId={dateId}
        label={T.endDate}
        value={validTo}
        error={dateError}
        onValueChange={(value) => {
          setValidTo(value);
          setDateError(undefined);
        }}
      />
    </ConfirmDialog>
  );
}

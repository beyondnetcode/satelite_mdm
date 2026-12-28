import type { Succession } from '@mdm/contracts';
import { TextAreaField, useSnackbar } from '@suite/ui';
import { useId, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useGeoChangeCache } from '../../../application/geo-change-queries.ts';
import { REASON_MAX } from '../../../domain/place-edit-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { GEO_CHANGE_TEXTS as C, SUCCESSION_TEXTS as T } from './change-texts.ts';
import { useGeoWrite } from './use-geo-write.ts';

interface Props {
  readonly succession: Succession;
  readonly onClose: () => void;
}

/** SU-04: dice cuántas direcciones propias quedan por revisar y que ninguna cambia. */
export function ApproveSuccessionDialog({ succession, onClose }: Props) {
  const gateway = useMdmGateway();
  const cache = useGeoChangeCache();
  const snackbar = useSnackbar();
  const submit = useGeoWrite({
    operation: 'SU-04',
    write: () => gateway.approveSuccession(succession.id, { reason: null }, succession.version),
    onSaved: async ({ affectedAddresses }) => {
      await cache.afterSuccession();
      const others = affectedAddresses.otherTenantsCount;
      snackbar.show({ text: others === 0 ? T.approved : T.approvedOthers(others) });
      onClose();
    },
  });
  return (
    <ConfirmDialog
      title={T.approveTitle}
      confirmLabel={T.approve}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void cache.afterSuccession().then(submit.dismiss)} onDiscard={onClose} conflictText={C.conflict} context={{ notFoundSubject: 'la sucesión' }} />}
    >
      <p>{T.approveBody(succession.affectedAddressCount ?? 0)}</p>
    </ConfirmDialog>
  );
}

/** SU-05: motivo obligatorio; nada cambia. */
export function RejectSuccessionDialog({ succession, onClose }: Props) {
  const gateway = useMdmGateway();
  const cache = useGeoChangeCache();
  const snackbar = useSnackbar();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const submit = useGeoWrite({
    operation: 'SU-05',
    validate: () => {
      if (reason.trim() !== '') return true;
      setError(T.rejectReasonRequired);
      document.getElementById(reasonId)?.focus();
      return false;
    },
    write: () => gateway.rejectSuccession(succession.id, { reason: reason.trim() }, succession.version),
    onSaved: async () => {
      await cache.afterSuccession();
      snackbar.show({ text: T.rejected });
      onClose();
    },
  });
  return (
    <ConfirmDialog
      title={T.rejectTitle}
      confirmLabel={T.reject}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void cache.afterSuccession().then(submit.dismiss)} onDiscard={onClose} conflictText={C.conflict} context={{ notFoundSubject: 'la sucesión' }} />}
    >
      <p>{T.rejectBody}</p>
      <TextAreaField
        fieldId={reasonId}
        label={C.reason}
        required
        value={reason}
        max={REASON_MAX}
        currentValue={reason}
        readOnly={submit.pending}
        error={error}
        onChange={(event) => {
          setReason(event.target.value);
          setError(undefined);
        }}
      />
    </ConfirmDialog>
  );
}

import type { EndValidityRequest } from '@mdm/contracts';
import { DateField, TextAreaField } from '@suite/ui';
import { useId, useState } from 'react';
import { useToday } from '../../../application/tenant-region.ts';
import { REASON_MAX } from '../../../domain/place-edit-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import type { ProblemContext } from '../../common/problem-text.ts';
import { GEO_CHANGE_TEXTS as C } from './change-texts.ts';
import { useGeoWrite } from './use-geo-write.ts';

interface Props {
  readonly title: string;
  readonly body: string;
  readonly operation: string;
  readonly validFrom: string | null;
  readonly write: (request: EndValidityRequest) => Promise<unknown>;
  readonly onSaved: () => Promise<void>;
  /** Vuelve a leer el registro tras un conflicto de versión. */
  readonly onReload: () => Promise<unknown>;
  readonly onClose: () => void;
  readonly context: ProblemContext;
}

/** Vencer algo que no se borra (un nombre, una zona postal): «Vence el», hoy si se deja vacío, y motivo opcional. */
export function ExpireDialog({ title, body, operation, validFrom, write, onSaved, onReload, onClose, context }: Props) {
  const dateId = useId();
  const today = useToday();
  const [validTo, setValidTo] = useState(() => today);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const submit = useGeoWrite({
    operation,
    validate: () => {
      if (validTo === '' || validFrom === null || validTo >= validFrom) return true;
      setError(C.beforeStart);
      document.getElementById(dateId)?.focus();
      return false;
    },
    write: () => write({ validTo: validTo === '' ? null : validTo, reason: reason.trim() === '' ? null : reason.trim() }),
    onSaved,
  });
  return (
    <ConfirmDialog
      title={title}
      confirmLabel={C.expire}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void onReload().then(submit.dismiss)} onDiscard={onClose} conflictText={C.conflict} context={context} />}
    >
      <p>{body}</p>
      <DateField
        fieldId={dateId}
        label={C.validTo}
        help={C.dateHelp}
        value={validTo}
        error={error}
        onValueChange={(value) => {
          setValidTo(value);
          setError(undefined);
        }}
      />
      <TextAreaField label={C.reason} value={reason} max={REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

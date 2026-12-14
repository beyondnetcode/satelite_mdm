import { hasProblemCode, problemFrom, type ImportBatch } from '@mdm/contracts';
import { InlineNotice, TextAreaField } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { portQueries } from '../../../application/port-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { approvalTotals, type DiffFilter } from '../../../domain/import-review.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { logProblem, problemText } from '../../common/problem-text.ts';
import { REVIEW_TEXTS as R } from './texts.ts';

/* Aprobar (D-CEX-13) o rechazar (D-CEX-14) un lote de importación de puertos, y su aviso (G-1867). */

export type Notice = { readonly kind: 'none' } | { readonly kind: 'conflict' } | { readonly kind: 'stale' } | { readonly kind: 'error'; readonly error: unknown };

export function NoticeOf({ notice }: { readonly notice: Notice }) {
  if (notice.kind === 'none') return null;
  if (notice.kind === 'conflict') return <InlineNotice severity="warning" announce title={R.conflict} />;
  if (notice.kind === 'stale') return <InlineNotice severity="error" announce title={R.stale} />;
  if (problemFrom(notice.error)?.status === 403) return <InlineNotice severity="error" announce title={R.readOnly} />;
  const text = problemText(notice.error);
  return <InlineNotice severity="error" announce title={text.message}>{text.hint}</InlineNotice>;
}

interface DecisionDialogProps {
  readonly batch: ImportBatch;
  readonly onClose: () => void;
  readonly onDone: () => Promise<void>;
  readonly onRejected: (notice: Notice, filter?: DiffFilter) => void;
}

/** D-CEX-13: confirmación terminal con lo que se aplicará; el foco en «Cancelar». */
export function ApproveDialog({ batch, onClose, onDone, onRejected }: DecisionDialogProps) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const excluded = useQuery(portQueries.excludedDiffs(gateway, role, batch.id));
  const totals = approvalTotals(batch, excluded.data ?? 0);
  const saved = useRef(false);
  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const outcome = await attemptWrite(() => gateway.approveImport(batch.id, { reason: null }, batch.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await onDone();
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') {
      onRejected({ kind: 'conflict' });
      onClose();
      return { kind: 'idle' };
    }
    if (hasProblemCode(outcome.error, 'geo.import.not_reviewed')) {
      onRejected({ kind: 'none' }, 'decision');
      onClose();
      return { kind: 'idle' };
    }
    if (hasProblemCode(outcome.error, 'geo.import.stale')) {
      onRejected({ kind: 'stale' });
      onClose();
      return { kind: 'idle' };
    }
    logProblem('IM-06', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });
  return (
    <ConfirmDialog title={R.approveTitle(batch.sourceVersion)} confirmLabel={R.approve} tone="danger" onSubmit={submit.submit} pending={submit.pending} onCancel={onClose} notice={<WriteNotice state={submit.state} />}>
      <p>{R.approveBody(totals.applied, totals.excluded)}</p>
    </ConfirmDialog>
  );
}

/** D-CEX-14: rechazo con motivo obligatorio; nada cambia en el catálogo. */
export function RejectDialog({ batch, onClose, onDone, onRejected }: DecisionDialogProps) {
  const gateway = useMdmGateway();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const saved = useRef(false);
  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    if (reason.trim() === '') {
      setError(R.rejectReasonRequired);
      document.getElementById(reasonId)?.focus();
      return { kind: 'invalid' };
    }
    const outcome = await attemptWrite(() => gateway.rejectImport(batch.id, { reason: reason.trim() }, batch.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await onDone();
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') {
      onRejected({ kind: 'conflict' });
      onClose();
      return { kind: 'idle' };
    }
    logProblem('IM-07', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });
  return (
    <ConfirmDialog title={R.rejectTitle} confirmLabel={R.reject} tone="danger" onSubmit={submit.submit} pending={submit.pending} onCancel={onClose} notice={<WriteNotice state={submit.state} />}>
      <p>{R.rejectBody}</p>
      <TextAreaField
        fieldId={reasonId}
        label={R.rejectReason}
        required
        value={reason}
        max={500}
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

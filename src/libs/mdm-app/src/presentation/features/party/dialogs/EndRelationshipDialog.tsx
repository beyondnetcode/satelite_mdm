import { problemFrom, type PartyRelationship } from '@mdm/contracts';
import { DateField, InlineNotice, TextAreaField, formatCivilDate, useSnackbar } from '@suite/ui';
import { useCallback, useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { useLinkCache, useLinkVersion } from '../../../../application/link-writes.ts';
import { attemptWrite } from '../../../../application/party-writes.ts';
import { useToday } from '../../../../application/tenant-region.ts';
import { annulmentDate } from '../../../../domain/relationship-state.ts';
import { checkTerminationDate, defaultTerminationDate } from '../../../../domain/role-state.ts';
import { ConfirmDialog } from '../../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { fieldMessage } from '../../../common/field-messages.ts';
import { logProblem } from '../../../common/problem-text.ts';
import { otherPartyText, useRelationshipKinds } from '../RelationshipsPanel.tsx';
import { RELATIONSHIP_TEXTS as T } from '../texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

const REASON_MAX = 500;

interface Props extends PartyDialogProps {
  readonly relationship: PartyRelationship;
}

/**
 * D-MDM-11 «Terminar relación» (US-MDM-011; UX-MDM-001 §5.6 y §6.2): confirmación terminal con las dos organizaciones
 * y el tipo, «Termina el» (por defecto hoy, dentro de su vigencia) y motivo opcional, porque R-04 los recibe. Envía la
 * versión de la relación, no la de la Party: es su propio agregado; un `412` es de la relación (US-MDM-013). Terminar
 * no cambia la versión de ninguna de las dos organizaciones. Foco inicial en «Cancelar». Una que aún no empezó se anula
 * (D-141): sin fecha que elegir, con el día anterior a su «desde», para que el servidor la rechace si empezó entretanto.
 */
export function EndRelationshipDialog({ party, relationship, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const links = useLinkCache(party.id);
  const dateId = useId();
  const today = useToday();
  const kinds = useRelationshipKinds();
  const other = otherPartyText(relationship, party.id);
  const read = useCallback(() => links.readRelationship(relationship.id), [links, relationship.id]);
  const loaded = useLinkVersion(relationship.version, read);
  const [validTo, setValidTo] = useState(() => defaultTerminationDate(relationship, today));
  const [annulledOn] = useState(() => annulmentDate(relationship, today));
  const [tooLate, setTooLate] = useState(false);
  const [reason, setReason] = useState('');
  const [dateError, setDateError] = useState<string | undefined>(undefined);
  const saved = useRef(false);
  const kind = kinds.get(relationship.kindCode);
  const names = relationship.fromPartyId === party.id ? { from: party.code, to: other } : { from: other, to: party.code };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    setTooLate(false);
    const issue = annulledOn === null ? checkTerminationDate(validTo, relationship, today) : null;
    setDateError(issue === null ? undefined : fieldMessage('terminationDate', issue));
    if (issue !== null) {
      document.getElementById(dateId)?.focus();
      return { kind: 'invalid' };
    }
    const request = { validTo: annulledOn ?? (validTo === '' ? today : validTo), reason: reason.trim() === '' ? null : reason.trim().slice(0, REASON_MAX) };
    const outcome = await attemptWrite(() => gateway.endRelationship(relationship.id, request, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await links.afterRelationshipWrite();
      snackbar.show({ text: annulledOn === null ? T.endedOk : T.annulledOk });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (annulledOn !== null && isDateRejection(outcome.error)) {
      setTooLate(true);
      return { kind: 'invalid' };
    }
    logProblem('R-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if (await loaded.reload()) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={annulledOn === null ? T.endTitle : T.annulTitle}
      confirmLabel={annulledOn === null ? T.endConfirm : T.annulConfirm}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={
        <>
          {tooLate && (
            <InlineNotice severity="error" announce title={T.annulTooLate}>
              {T.annulTooLateHint}
            </InlineNotice>
          )}
          <WriteNotice
            state={submit.state}
            onReload={() => void reload()}
            onDiscard={onClose}
            reloading={loaded.reloading}
            context={{ notFoundSubject: 'la relación' }}
            conflictText={T.conflict}
          />
        </>
      }
    >
      <p className="text-body-large text-on-surface">{`${names.from} → ${names.to} · ${kind === undefined ? relationship.kindCode : T.kindName(kind.name)}`}</p>
      <p className="tabular-nums">{`${T.from} ${formatCivilDate(relationship.validFrom)} – ${relationship.validTo === null ? T.open : formatCivilDate(relationship.validTo)}`}</p>
      <p>{annulledOn === null ? T.endBody(names.from, kind?.fromLabel ?? relationship.kindCode, names.to) : T.annulBody(relationship.validFrom)}</p>
      {annulledOn === null && (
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
      )}
      <TextAreaField label={T.reason} value={reason} max={REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

/** `400` del «hasta»: al anular, solo pasa si la relación empezó con el diálogo abierto. */
function isDateRejection(error: unknown): boolean {
  const problem = problemFrom(error);
  return problem?.code === 'validation.failed' && Object.hasOwn(problem.errors, 'validTo');
}

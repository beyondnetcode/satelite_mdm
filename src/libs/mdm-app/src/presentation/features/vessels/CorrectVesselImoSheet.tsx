import { hasProblemCode } from '@mdm/contracts';
import { ErrorSummary, InlineNotice, TextAreaField, TextField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { validateImoCorrection } from '../../../domain/vessel-product-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { VESSEL_FORM_TEXTS as F, correctionIssueText } from './texts.ts';
import { type CorrectionErrors, type EditProps } from './VesselFields.tsx';

/**
 * «Corregir el IMO» (PROP-MDM-009 §9.1; VS-07 con `vessel.correct_identifier`, DA-5): solo el Responsable de MDM. IMO nuevo con
 * su dígito de control y motivo obligatorio, que queda en la ficha junto al IMO anterior.
 */
export function CorrectVesselImoSheet({ item, cache, onClose, onShow }: EditProps & { readonly onShow: (imo: string) => void }) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const base = useId();
  const ids = { imoNumber: `${base}-imo`, reason: `${base}-reason` } as const;
  const [draft, setDraft] = useState({ imoNumber: '', reason: '' });
  const [errors, setErrors] = useState<CorrectionErrors>({});
  const [version, setVersion] = useState(item.version);
  const [reloading, setReloading] = useState(false);
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const issues = validateImoCorrection(item.imoNumber, draft);
    const found: CorrectionErrors = {};
    if (issues.imoNumber !== undefined) found.imoNumber = correctionIssueText('imoNumber', issues.imoNumber);
    if (issues.reason !== undefined) found.reason = correctionIssueText('reason', issues.reason);
    setErrors(found);
    if (found.imoNumber !== undefined || found.reason !== undefined) return { kind: 'invalid' };
    const imo = draft.imoNumber.trim();
    const outcome = await attemptWrite(() => gateway.correctVesselImo(item.vesselId, { imoNumber: imo, reason: draft.reason.trim() }, version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.corrected(imo) });
      onClose();
      onShow(imo);
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (hasProblemCode(outcome.error, 'logistics.vessel.imo_invalid') || hasProblemCode(outcome.error, 'logistics.vessel.imo_not_unique')) {
      setErrors({ imoNumber: problemSentence(outcome.error) });
      return { kind: 'invalid' };
    }
    logProblem('VS-07', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    setReloading(true);
    const fresh = await cache.reloadVessel(item.vesselId);
    setReloading(false);
    if (fresh === null) return;
    setVersion(fresh.version);
    submit.dismiss();
  }

  const summary = (['imoNumber', 'reason'] as const).flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: ids[field], message }];
  });
  return (
    <FormSheet
      title={F.correctTitle(item.imoNumber)}
      formId={formId}
      submitLabel={F.correct}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={draft.imoNumber !== '' || draft.reason !== ''}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={reloading} conflictText={F.conflict} context={{ notFoundSubject: 'la nave' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <InlineNotice severity="warning" title={F.correctNote} />
      <TextField
        fieldId={ids.imoNumber}
        data-autofocus=""
        label={F.newImo}
        required
        value={draft.imoNumber}
        maxLength={7}
        inputMode="numeric"
        autoComplete="off"
        readOnly={submit.pending}
        help={F.imoHelp}
        error={errors.imoNumber}
        onChange={(event) => {
          setDraft({ ...draft, imoNumber: event.target.value.replace(/\D/g, '') });
          setErrors((previous) => ({ ...previous, imoNumber: undefined }));
        }}
      />
      <TextAreaField
        fieldId={ids.reason}
        label={F.reason}
        required
        value={draft.reason}
        maxLength={500}
        readOnly={submit.pending}
        help={F.reasonHelp}
        error={errors.reason}
        onChange={(event) => {
          setDraft({ ...draft, reason: event.target.value });
          setErrors((previous) => ({ ...previous, reason: undefined }));
        }}
      />
    </FormSheet>
  );
}

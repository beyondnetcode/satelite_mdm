import { ErrorSummary, InlineNotice, TextField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { type VesselProductCache } from '../../../application/vessel-product-queries.ts';
import {
  EMPTY_VESSEL_DRAFT,
  changeVesselRequestOf,
  createVesselRequestOf,
  imoIssue,
  validateVessel,
  vesselDraftOf,
  type VesselDraft,
  type VesselField,
} from '../../../domain/vessel-product-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { VESSEL_FORM_TEXTS as F, vesselIssueText } from './texts.ts';
import { VesselFields, messagesOf, summaryOf, useFieldIds, vesselFieldRejection, type EditProps, type FieldErrors } from './VesselFields.tsx';

interface NewProps {
  readonly cache: VesselProductCache;
  readonly onClose: () => void;
  /** Tras crear, la lista busca esa nave por su IMO. */
  readonly onShow: (imo: string) => void;
}

/**
 * «Nueva nave» (PROP-MDM-009 §9.1; VS-02 con `vessel.maintain`): el IMO se valida al salir del campo con su dígito de control
 * (INV-VS-01) y no se edita después; la naviera, por combobox de organizaciones con el rol «Naviera» vigente.
 */
export function NewVesselSheet({ cache, onClose, onShow }: NewProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const ids = useFieldIds();
  const [draft, setDraft] = useState<VesselDraft>(EMPTY_VESSEL_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const saved = useRef(false);
  const change = (next: VesselDraft, field: VesselField): void => {
    setDraft(next);
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = messagesOf(validateVessel(draft, true));
    setErrors(found);
    const line = draft.shippingLine;
    if (line === null || Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = createVesselRequestOf(draft, line);
    const outcome = await attemptWrite(() => gateway.createVessel(request));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.created(request.imoNumber) });
      onClose();
      onShow(request.imoNumber);
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const rejection = vesselFieldRejection(outcome.error);
    if (rejection !== null) {
      setErrors(rejection);
      return { kind: 'invalid' };
    }
    logProblem('VS-02', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  const dirty = draft.imoNumber !== '' || draft.name !== '' || draft.flagCountryCode !== '' || draft.shippingLine !== null || draft.callSign !== '' || draft.mmsi !== '';
  const summary = summaryOf(errors, ids);
  return (
    <FormSheet
      title={F.newTitle}
      formId={formId}
      submitLabel={F.create}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} context={{ notFoundSubject: 'la nave' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <TextField
        fieldId={ids.imoNumber}
        data-autofocus=""
        label={F.imo}
        required
        value={draft.imoNumber}
        maxLength={7}
        inputMode="numeric"
        autoComplete="off"
        readOnly={submit.pending}
        help={F.imoHelp}
        error={errors.imoNumber}
        onChange={(event) => change({ ...draft, imoNumber: event.target.value.replace(/\D/g, '') }, 'imoNumber')}
        onBlur={() => {
          const issue = imoIssue(draft.imoNumber);
          if (issue !== null) setErrors((previous) => ({ ...previous, imoNumber: vesselIssueText('imoNumber', issue) }));
        }}
      />
      <VesselFields draft={draft} errors={errors} ids={ids} busy={submit.pending} onChange={change} />
    </FormSheet>
  );
}

/**
 * «Editar» (PROP-MDM-009 §9.1; VS-04 con `If-Match`): nombre, bandera, naviera, distintivo y MMSI. El IMO se ve de solo
 * lectura (INV-VS-06). Ante `412`, aviso con «Recargar y revisar», que adopta la versión nueva sin pisar lo escrito.
 */
export function EditVesselSheet({ item, cache, onClose }: EditProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const ids = useFieldIds();
  const initial = vesselDraftOf(item);
  const [draft, setDraft] = useState<VesselDraft>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [version, setVersion] = useState(item.version);
  const [reloading, setReloading] = useState(false);
  const saved = useRef(false);
  const change = (next: VesselDraft, field: VesselField): void => {
    setDraft(next);
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = messagesOf(validateVessel(draft, false));
    setErrors(found);
    const line = draft.shippingLine;
    if (line === null || Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.changeVessel(item.vesselId, changeVesselRequestOf(draft, line), version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.saved(item.imoNumber) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const rejection = vesselFieldRejection(outcome.error);
    if (rejection !== null) {
      setErrors(rejection);
      return { kind: 'invalid' };
    }
    logProblem('VS-04', outcome.error);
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

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const summary = summaryOf(errors, ids);
  return (
    <FormSheet
      title={F.editTitle(item.imoNumber)}
      formId={formId}
      submitLabel={F.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={reloading} conflictText={F.conflict} context={{ notFoundSubject: 'la nave' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <dl>
        <dt className="text-label-medium text-on-surface-variant">{F.imo}</dt>
        <dd className="text-body-large tabular-nums" translate="no">
          {item.imoNumber}
        </dd>
      </dl>
      <InlineNotice severity="info" title={F.imoFixed} />
      <VesselFields draft={draft} errors={errors} ids={ids} busy={submit.pending} onChange={change} ineligibleLine={item.shippingLine.isEligible ? null : item.shippingLine} />
    </FormSheet>
  );
}

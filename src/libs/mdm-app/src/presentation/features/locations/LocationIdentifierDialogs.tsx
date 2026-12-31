import { hasProblemCode, type SiteLocation, type SiteLocationIdentifier } from '@mdm/contracts';
import { DateField, SelectField, TextField, formatCivilDate, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedItem } from '../../../application/loaded-item.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import type { SiteLocationCache } from '../../../application/site-location-queries.ts';
import { useToday } from '../../../application/tenant-region.ts';
import { checkDate, type FieldIssue } from '../../../domain/field-rules.ts';
import { ADDABLE_SCHEMES, identifierValueIssue, toIdentifierRequest, type LocationIdentifierDraft } from '../../../domain/site-location-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { siteLabel } from './LocationPicker.tsx';
import { LOCATION_FORM_TEXTS as F, LOCATION_IDENTIFIER_TEXTS as T, SCHEME_NAMES } from './texts.ts';

interface Props {
  readonly location: SiteLocation;
  readonly cache: SiteLocationCache;
  readonly onClose: () => void;
}

function valueMessage(issue: FieldIssue): string {
  if (issue.kind === 'required') return T.required;
  return issue.kind === 'too_long' ? T.tooLong : T.glnInvalid;
}

interface Errors {
  readonly value?: string;
  readonly validFrom?: string;
}

function errorsOf(draft: LocationIdentifierDraft): Errors {
  const value = identifierValueIssue(draft);
  const date = checkDate(draft.validFrom, { required: false, notBefore: null });
  return { ...(value === null ? {} : { value: valueMessage(value) }), ...(date === null ? {} : { validFrom: T.dateInvalid }) };
}

/** «Agregar identificador» (LO-07). El mismo código no vale para dos sitios a la vez. */
export function AddLocationIdentifierSheet({ location, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedItem<SiteLocation>(location.version, () => cache.reload(location.id));
  const [draft, setDraft] = useState<LocationIdentifierDraft>({ scheme: 'GLN', value: '', validFrom: '' });
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = errorsOf(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      document.getElementById(`${formId}-${found.value === undefined ? 'validFrom' : 'value'}`)?.focus();
      return { kind: 'invalid' };
    }
    const outcome = await attemptWrite(() => gateway.addSiteLocationIdentifier(location.id, toIdentifierRequest(draft), loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.added });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (hasProblemCode(outcome.error, 'location.identifier.duplicate')) {
      setErrors({ value: problemSentence(outcome.error) });
      document.getElementById(`${formId}-value`)?.focus();
      return { kind: 'invalid' };
    }
    logProblem('LO-07', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<LocationIdentifierDraft>): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors({});
  }

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <FormSheet
      title={T.title(location.code)}
      formId={formId}
      submitLabel={T.submit}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={draft.value !== '' || draft.validFrom !== ''}
      onClose={onClose}
      notices={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={F.conflict} context={{ notFoundSubject: 'el sitio' }} />}
    >
      <SelectField
        fieldId={`${formId}-scheme`}
        data-autofocus=""
        label={T.scheme}
        required
        options={ADDABLE_SCHEMES.map((id) => ({ id, name: SCHEME_NAMES[id] }))}
        value={draft.scheme}
        onChange={(event) => change({ scheme: ADDABLE_SCHEMES.find((item) => item === event.target.value) ?? 'GLN' })}
      />
      <TextField
        fieldId={`${formId}-value`}
        label={T.value}
        required
        autoComplete="off"
        spellCheck={false}
        value={draft.value}
        maxLength={50}
        readOnly={submit.pending}
        help={draft.scheme === 'GLN' ? T.glnHelp : T.internalHelp}
        error={errors.value}
        onChange={(event) => change({ value: event.target.value })}
      />
      <DateField fieldId={`${formId}-validFrom`} label={T.validFrom} help={T.validFromHelp} value={draft.validFrom} error={errors.validFrom} onValueChange={(validFrom) => change({ validFrom })} />
    </FormSheet>
  );
}

function endDateMessage(validTo: string, from: string): string | undefined {
  const issue = checkDate(validTo, { required: true, notBefore: from });
  if (issue === null) return undefined;
  return issue.kind === 'before' ? T.before(formatCivilDate(from)) : T.dateInvalid;
}

/** Terminar un identificador (LO-08): no se borra, deja de regir. */
export function EndLocationIdentifierDialog({ location, identifier, cache, onClose }: Props & { readonly identifier: SiteLocationIdentifier }) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const dateId = useId();
  const loaded = useLoadedItem<SiteLocation>(location.version, () => cache.reload(location.id));
  const today = useToday();
  const [validTo, setValidTo] = useState(() => today);
  const [error, setError] = useState<string | undefined>(undefined);
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const message = endDateMessage(validTo, identifier.validFrom);
    setError(message);
    if (message !== undefined) {
      document.getElementById(dateId)?.focus();
      return { kind: 'invalid' };
    }
    const outcome = await attemptWrite(() => gateway.endSiteLocationIdentifier({ locationId: location.id, identifierId: identifier.identifierId }, { validTo, reason: null }, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.endedDone });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem('LO-08', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={T.endTitle(identifier.value)}
      confirmLabel={T.endConfirm}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={F.conflict} context={{ notFoundSubject: 'el sitio' }} />}
    >
      <p className="text-body-large text-on-surface">{siteLabel(location)}</p>
      <p>{T.endBody}</p>
      <DateField
        fieldId={dateId}
        label={T.endDate}
        value={validTo}
        error={error}
        onValueChange={(value) => {
          setValidTo(value);
          setError(undefined);
        }}
      />
    </ConfirmDialog>
  );
}

import type { Country } from '@mdm/contracts';
import { ErrorSummary, TextAreaField, TextField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedVersion, type GeoCatalogCache } from '../../../application/geo-catalog-writes.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { REASON_MAX } from '../../../domain/place-edit-form.ts';
import { COUNTRY_NAME_MAX, toUpdateCountryRequest, validateCountryNames, type CountryNamesDraft, type CountryNamesField } from '../../../domain/source-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { COUNTRY_EDIT_TEXTS as T, countryNamesFieldMessage } from './texts.ts';

interface CountryDialogProps {
  readonly country: Country;
  readonly cache: GeoCatalogCache<Country>;
  readonly onClose: () => void;
}

const ORDER: readonly CountryNamesField[] = ['officialName', 'englishName'];

function draftOf(country: Country): CountryNamesDraft {
  return { officialName: country.officialName, englishName: country.englishName ?? '' };
}

/**
 * D-GEO-19 «Cambiar nombre del país» (CO-04, `geo.approve`): nombre oficial y en inglés con la versión del país (la del
 * lugar país) con la que se abrió; ante `412`, «Recargar y revisar» conserva el borrador.
 */
export function RenameCountrySheet({ country, cache, onClose }: CountryDialogProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(country, country.alpha2, cache);
  const [initial] = useState(() => draftOf(country));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<CountryNamesField, string>>>({});
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const issues = validateCountryNames(draft);
    const found = Object.fromEntries(ORDER.flatMap((field) => {
      const issue = issues[field];
      return issue === undefined ? [] : [[field, countryNamesFieldMessage(field, issue)]];
    }));
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.updateCountry(country.alpha2, toUpdateCountryRequest(draft), loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem('CO-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft) setDraft(draftOf(fresh));
    submit.dismiss();
  }

  function change(field: CountryNamesField, value: string): void {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  const id = (field: CountryNamesField) => `${formId}-${field}`;
  const summary = ORDER.flatMap((field) => {
    const text = errors[field];
    return text === undefined ? [] : [{ fieldId: id(field), message: text }];
  });

  return (
    <FormSheet
      title={T.renameTitle(country.officialName)}
      formId={formId}
      submitLabel={T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={draft.officialName !== initial.officialName || draft.englishName !== initial.englishName}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            conflictText={T.conflict}
            context={{ notFoundSubject: T.notFoundSubject }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <TextField
        fieldId={id('officialName')}
        data-autofocus=""
        label={T.officialName}
        required
        value={draft.officialName}
        maxLength={COUNTRY_NAME_MAX}
        readOnly={submit.pending}
        help={T.officialNameHelp}
        error={errors.officialName}
        onChange={(event) => change('officialName', event.target.value)}
      />
      <TextField
        fieldId={id('englishName')}
        label={T.englishName}
        lang="en"
        value={draft.englishName}
        maxLength={COUNTRY_NAME_MAX}
        readOnly={submit.pending}
        help={T.englishNameHelp}
        error={errors.englishName}
        onChange={(event) => change('englishName', event.target.value)}
      />
    </FormSheet>
  );
}

interface StatusProps extends CountryDialogProps {
  /** `deactivate` (PL-09) o `reactivate` (PL-10) sobre el lugar país. */
  readonly action: 'deactivate' | 'reactivate';
}

/**
 * Desactivar o reactivar un país (US-GEO-024; PL-09 y PL-10 sobre el lugar país, `geo.maintain`): reversible, botón
 * primario y motivo opcional. Un país con lugares activos responde `409` `geo.place.has_children`, que se explica aquí.
 */
export function CountryStatusDialog({ country, action, cache, onClose }: StatusProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedVersion(country, country.alpha2, cache);
  const [reason, setReason] = useState('');
  const saved = useRef(false);
  const deactivating = action === 'deactivate';

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const request = { reason: reason.trim() === '' ? null : reason.trim().slice(0, REASON_MAX) };
    const outcome = await attemptWrite(() =>
      deactivating ? gateway.deactivatePlace(country.placeId, request, loaded.version) : gateway.reactivatePlace(country.placeId, request, loaded.version),
    );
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
      title={deactivating ? T.deactivateTitle(country.officialName) : T.reactivateTitle(country.officialName)}
      confirmLabel={deactivating ? T.deactivate : T.reactivate}
      tone="primary"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={T.toggleConflict} context={{ notFoundSubject: T.notFoundSubject }} />}
    >
      <p>{deactivating ? T.deactivateBody : T.reactivateBody}</p>
      {deactivating && <p>{T.deactivateChildrenNote}</p>}
      <TextAreaField label={T.reason} value={reason} max={REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

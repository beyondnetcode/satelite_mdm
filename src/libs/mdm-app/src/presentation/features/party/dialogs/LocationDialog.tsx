import type { Party } from '@mdm/contracts';
import { ErrorSummary, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { useLadder } from '../../../../application/place-ladder.ts';
import {
  draftFromLocation,
  EMPTY_LOCATION_DRAFT,
  isLocationDraftDirty,
  LOCATION_FIELDS,
  toLocationInput,
  type LocationDraft,
  type LocationField,
} from '../../../../domain/location-form.ts';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../../common/problem-text.ts';
import { LocationFields } from '../LocationFields.tsx';
import { locationErrors, locationRejection } from '../location-problems.ts';
import { DIALOG_TEXTS, LOCATION_TEXTS as T } from '../texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

type Errors = Partial<Record<LocationField, string>>;

/**
 * «Editar ubicación» (D-1057): país de Geografía y cascada territorial de la ubicación propia de la organización, sin
 * líneas de dirección. Viaja en el comando de datos generales (P-04) con los nombres tal como se abrieron y la versión
 * de apertura (`If-Match`); sin país, la ubicación se quita (`location: null`). Los `422` se pintan en su campo.
 */
export function LocationDialog({ party, cache, onClose }: PartyDialogProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(party.version, cache);
  const [names, setNames] = useState(() => ({ legalName: party.legalName, tradeName: party.tradeName }));
  const [initial, setInitial] = useState(() => draftFromLocation(party.location));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  const ladder = useLadder(draft.countryCode);
  const placeRequired = ladder.kind === 'levels';

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = locationErrors(draft, placeRequired);
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const location = toLocationInput(draft);
    const outcome = await attemptWrite(() => gateway.renameParty(party.id, { ...names, location }, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: location === null ? T.removed : T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = locationRejection(outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem('P-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: LocationDraft, field: LocationField): void {
    setDraft(next);
    // Otro país invalida también lo que se dijo del lugar.
    setErrors((previous) => (field === 'countryCode' ? {} : { ...previous, [field]: undefined }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh: Party | null = await loaded.reload();
    if (fresh === null) return;
    setNames({ legalName: fresh.legalName, tradeName: fresh.tradeName });
    const freshDraft = draftFromLocation(fresh.location);
    setInitial(freshDraft);
    if (!keepDraft) setDraft(freshDraft);
    submit.dismiss();
  }

  const summary = LOCATION_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: `${formId}-${field}`, message }];
  });

  return (
    <FormSheet
      title={T.dialogTitle}
      formId={formId}
      submitLabel={DIALOG_TEXTS.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isLocationDraftDirty(initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload(true)} onDiscard={() => void reload(false)} reloading={loaded.reloading} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <p className="text-body-medium text-on-surface-variant">{T.dialogHelp}</p>
      <div className="flex flex-col gap-4">
        <LocationFields
          initialFocus
          idOf={(field) => `${formId}-${field}`}
          draft={draft}
          onChange={change}
          errors={errors}
          placeRequired={placeRequired}
          readOnly={submit.pending}
          onClear={() => {
            change(EMPTY_LOCATION_DRAFT, 'countryCode');
            document.getElementById(`${formId}-countryCode`)?.focus();
          }}
        />
      </div>
    </FormSheet>
  );
}

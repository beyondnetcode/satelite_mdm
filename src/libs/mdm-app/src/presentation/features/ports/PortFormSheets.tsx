import { hasProblemCode, type Place } from '@mdm/contracts';
import { ErrorSummary, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedPlace } from '../../../application/place-writes.ts';
import { type PortCache } from '../../../application/port-queries.ts';
import { validatePortAttributes, type PortAttributesDraft } from '../../../domain/port-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { placePath } from '../../mdm-roots.ts';
import { PORT_FORM_TEXTS as F } from './texts.ts';
import { AttributeFields, messagesOf, summaryOf, useFieldIds, type FieldErrors } from './PortAttributeFields.tsx';

interface EditProps {
  readonly place: Place;
  readonly cache: PortCache;
  readonly onClose: () => void;
}

/**
 * D-CEX-10 en corrección (US-CEX-023; TL-04 con la versión del lugar, `geo.approve` y motivo): funciones, estado UNECE con
 * su fecha e IATA. El UN/LOCODE y el país se ven como texto. Ante `412`, D-CEX-15 conserva el borrador.
 */
export function EditPortSheet({ place, cache, onClose }: EditProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const countryName = useCountryName();
  const inApi = useInPartyApiArea();
  const formId = useId();
  const ids = useFieldIds();
  const loaded = useLoadedPlace(place.version, cache);
  const trade = place.tradeLocation;
  const unLocode = trade?.unLocode ?? '';
  const hadBorder = trade?.functions.includes('BORDER_CROSSING') === true;
  const [initial] = useState<PortAttributesDraft>(() => ({
    functions: (trade?.functions ?? []).filter((item) => item !== 'BORDER_CROSSING'),
    uneceStatus: trade?.uneceStatus ?? null,
    uneceStatusDate: trade?.uneceStatusDate ?? '',
    iataCode: trade?.iataCode ?? '',
    reason: '',
  }));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = messagesOf(validatePortAttributes(draft));
    setErrors(found);
    if (draft.uneceStatus === null || Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = {
      functions: draft.functions,
      uneceStatus: draft.uneceStatus,
      uneceStatusDate: draft.uneceStatusDate === '' ? null : draft.uneceStatusDate,
      iataCode: draft.iataCode.trim() === '' ? null : draft.iataCode.trim().toUpperCase(),
      reason: draft.reason.trim(),
    };
    const outcome = await attemptWrite(() => gateway.updateTradeAttributes(place.id, request, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.saved(place.officialName) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (hasProblemCode(outcome.error, 'geo.trade_location.function_deprecated')) {
      setErrors({ functions: problemSentence(outcome.error) });
      return { kind: 'invalid' };
    }
    logProblem('TL-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft && fresh.tradeLocation !== null) {
      setDraft({
        functions: fresh.tradeLocation.functions.filter((item) => item !== 'BORDER_CROSSING'),
        uneceStatus: fresh.tradeLocation.uneceStatus,
        uneceStatusDate: fresh.tradeLocation.uneceStatusDate ?? '',
        iataCode: fresh.tradeLocation.iataCode ?? '',
        reason: '',
      });
    }
    submit.dismiss();
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  return (
    <FormSheet
      title={F.editTitle(place.officialName, unLocode)}
      formId={formId}
      submitLabel={F.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload(true)} onDiscard={() => void reload(false)} reloading={loaded.reloading} conflictText={F.conflict} context={{ notFoundSubject: 'el lugar' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summaryOf(errors, ids) : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <dl className="grid gap-3 medium:grid-cols-2">
        <div>
          <dt className="text-label-medium text-on-surface-variant">{F.unLocode}</dt>
          <dd className="text-body-large tabular-nums" translate="no">{unLocode}</dd>
        </div>
        <div>
          <dt className="text-label-medium text-on-surface-variant">{F.country}</dt>
          <dd className="text-body-large">{countryName(place.countryCode)}</dd>
        </div>
      </dl>
      {trade?.origin === 'Unece' && <p className="text-body-small text-on-surface-variant">{F.importedNote}</p>}
      <p className="text-body-small text-on-surface-variant">
        {inApi ? F.nameFromUnece : F.nameNote}{' '}
        <Link to={placePath(place.id)} className="text-primary underline underline-offset-4">
          {place.officialName}
        </Link>
      </p>
      {hadBorder && <p className="text-body-small text-on-surface-variant">{F.borderNote}</p>}
      <AttributeFields
        ids={ids}
        errors={errors}
        {...draft}
        reasonHelp={F.editReasonHelp}
        readOnly={submit.pending}
        dateRequired={false}
        onChange={(change, field) => {
          setDraft((previous) => ({ ...previous, ...change }));
          setErrors((previous) => ({ ...previous, [field]: undefined }));
        }}
      />
    </FormSheet>
  );
}

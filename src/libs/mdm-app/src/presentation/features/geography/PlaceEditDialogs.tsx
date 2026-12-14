import { hasProblemCode, type CodeScheme, type Place, type Source } from '@mdm/contracts';
import { DateField, ErrorSummary, SelectField, TextAreaField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedPlace, type PlaceCache } from '../../../application/place-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { limaToday } from '../../../domain/field-rules.ts';
import {
  PLACE_CODE_MAX,
  PLACE_NAME_MAX,
  REASON_MAX,
  addableSchemes,
  normalizeCodeValue,
  officialNameLanguage,
  validateAddCode,
  validateCorrectName,
  type AddCodeIssue,
  type CorrectNameIssue,
} from '../../../domain/place-edit-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { PLACE_EDIT_TEXTS as T } from './texts.ts';

export interface PlaceDialogProps {
  readonly place: Place;
  readonly cache: PlaceCache;
  readonly onClose: () => void;
}

const NAME_ISSUES: Readonly<Record<CorrectNameIssue, string>> = {
  name_required: T.nameRequired,
  name_unchanged: T.nameUnchanged,
  reason_required: T.reasonRequired,
};

const CODE_ISSUES: Readonly<Record<AddCodeIssue, string>> = {
  scheme_required: T.schemeRequired,
  value_required: T.valueRequired,
  value_format: 'El código no tiene el formato de este sistema de códigos.',
  source_required: T.sourceRequired,
};

interface NameErrors {
  readonly officialName?: string | undefined;
  readonly reason?: string | undefined;
}

/**
 * Corregir el nombre oficial (PL-05, observación 29; `geo.maintain`): solo la grafía, con motivo obligatorio. Escribe con
 * la versión del lugar con la que se abrió el formulario; ante `412`, el aviso «Recargar y revisar» conserva el borrador.
 * El nombre anterior queda en el historial; un cambio de nombre por ley es una sucesión y no se hace aquí.
 */
export function CorrectPlaceNameSheet({ place, cache, onClose }: PlaceDialogProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedPlace(place.version, cache);
  const [initial] = useState(() => ({ officialName: place.officialName, reason: '' }));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<NameErrors>({});
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const issues = validateCorrectName(draft, place.officialName);
    const found: NameErrors = {
      ...(issues.officialName === undefined ? {} : { officialName: NAME_ISSUES[issues.officialName] }),
      ...(issues.reason === undefined ? {} : { reason: NAME_ISSUES[issues.reason] }),
    };
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = { languageCode: officialNameLanguage(place), officialName: draft.officialName.trim(), reason: draft.reason.trim() };
    const outcome = await attemptWrite(() => gateway.correctOfficialName(place.id, request, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (hasProblemCode(outcome.error, 'geo.name.duplicate')) {
      setErrors({ officialName: problemSentence(outcome.error) });
      return { kind: 'invalid' };
    }
    logProblem('PL-05', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft) setDraft({ officialName: fresh.officialName, reason: '' });
    submit.dismiss();
  }

  const nameId = `${formId}-name`;
  const reasonId = `${formId}-reason`;
  const summary = [
    ...(errors.officialName === undefined ? [] : [{ fieldId: nameId, message: errors.officialName }]),
    ...(errors.reason === undefined ? [] : [{ fieldId: reasonId, message: errors.reason }]),
  ];

  return (
    <FormSheet
      title={T.correctNameTitle(place.officialName)}
      formId={formId}
      submitLabel={T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={draft.officialName !== initial.officialName || draft.reason !== initial.reason}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            conflictText={T.conflict}
            context={{ notFoundSubject: T.notFound }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <TextField
        fieldId={nameId}
        data-autofocus=""
        label={T.nameLabel}
        required
        value={draft.officialName}
        maxLength={PLACE_NAME_MAX}
        readOnly={submit.pending}
        help={T.nameHelp}
        error={errors.officialName}
        onChange={(event) => {
          setDraft((previous) => ({ ...previous, officialName: event.target.value }));
          setErrors((previous) => ({ ...previous, officialName: undefined }));
        }}
      />
      <TextAreaField
        fieldId={reasonId}
        label={T.reasonLabel}
        required
        help={T.reasonHelp}
        value={draft.reason}
        max={REASON_MAX}
        currentValue={draft.reason}
        readOnly={submit.pending}
        error={errors.reason}
        onChange={(event) => {
          setDraft((previous) => ({ ...previous, reason: event.target.value }));
          setErrors((previous) => ({ ...previous, reason: undefined }));
        }}
      />
    </FormSheet>
  );
}

interface CodeErrors {
  readonly schemeCode?: string | undefined;
  readonly value?: string | undefined;
  readonly sourceCode?: string | undefined;
}

/** Rechazos del servidor que pertenecen a un campo del formulario de códigos. */
function codeRejection(error: unknown): CodeErrors | null {
  if (hasProblemCode(error, 'geo.code.invalid_format') || hasProblemCode(error, 'geo.code.duplicate') || hasProblemCode(error, 'geo.code.hierarchy_mismatch') || hasProblemCode(error, 'geo.code.country_mismatch')) {
    return { value: problemSentence(error) };
  }
  if (hasProblemCode(error, 'geo.scheme.unknown') || hasProblemCode(error, 'geo.scheme.not_applicable') || hasProblemCode(error, 'geo.code.current_exists')) return { schemeCode: problemSentence(error) };
  if (hasProblemCode(error, 'geo.source.unknown')) return { sourceCode: problemSentence(error) };
  return null;
}

/**
 * Agregar un código oficial no principal (CD-02, observación 29; `geo.maintain`): el sistema de códigos, el valor, desde
 * cuándo rige y la fuente. La fuente se propone según el sistema elegido. El código principal nace con el lugar.
 */
export function AddPlaceCodeSheet({ place, cache, onClose }: PlaceDialogProps) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedPlace(place.version, cache);
  const schemes = useQuery({
    queryKey: ['mdm', session.role, 'geo', 'code-schemes', place.countryCode, place.type],
    queryFn: ({ signal }) => gateway.listCodeSchemes({ countryCode: place.countryCode, appliesTo: place.type, includeInactive: false }, { signal }),
  });
  const sources = useQuery({ queryKey: ['mdm', session.role, 'geo', 'sources'], queryFn: ({ signal }) => gateway.listSources({ signal }) });
  const options: readonly CodeScheme[] = addableSchemes(schemes.data?.items ?? [], place);
  const [initial] = useState(() => ({ schemeCode: '', value: '', validFrom: limaToday(), sourceCode: '' }));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<CodeErrors>({});
  const saved = useRef(false);
  const scheme = options.find((item) => item.code === draft.schemeCode);
  const sourceItems: readonly Source[] = sources.data?.items ?? [];

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const issues = validateAddCode(draft, scheme);
    const found: CodeErrors = {
      ...(issues.schemeCode === undefined ? {} : { schemeCode: CODE_ISSUES[issues.schemeCode] }),
      ...(issues.value === undefined ? {} : { value: CODE_ISSUES[issues.value] }),
      ...(issues.sourceCode === undefined ? {} : { sourceCode: CODE_ISSUES[issues.sourceCode] }),
    };
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = {
      schemeCode: draft.schemeCode,
      value: normalizeCodeValue(draft.value),
      validFrom: draft.validFrom === '' ? null : draft.validFrom,
      sourceCode: draft.sourceCode,
      sourceVersion: null,
    };
    const outcome = await attemptWrite(() => gateway.addPlaceCode(place.id, request, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.codeAdded });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = codeRejection(outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem('CD-02', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    if ((await loaded.reload()) === null) return;
    if (!keepDraft) setDraft(initial);
    submit.dismiss();
  }

  const id = (field: string): string => `${formId}-${field}`;
  const summary = (['schemeCode', 'value', 'sourceCode'] as const).flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });
  const noSchemes = schemes.isSuccess && options.length === 0;

  return (
    <FormSheet
      title={T.addCodeTitle(place.officialName)}
      formId={formId}
      submitLabel={T.addCodeSubmit}
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={noSchemes}
      dirty={draft.schemeCode !== '' || draft.value !== ''}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            conflictText={T.conflict}
            context={{ notFoundSubject: T.notFound }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <SelectField
        fieldId={id('schemeCode')}
        data-autofocus=""
        label={T.schemeLabel}
        required
        options={options.map((item) => ({ id: item.code, name: item.name }))}
        value={draft.schemeCode}
        help={noSchemes ? T.schemeNone : T.schemeHelp}
        error={errors.schemeCode}
        disabled={submit.pending}
        onChange={(event) => {
          const chosen = options.find((item) => item.code === event.target.value);
          setDraft((previous) => ({ ...previous, schemeCode: event.target.value, sourceCode: chosen?.defaultSourceCode ?? previous.sourceCode }));
          setErrors((previous) => ({ ...previous, schemeCode: undefined }));
        }}
      />
      <TextField
        fieldId={id('value')}
        label={T.valueLabel}
        required
        autoCapitalize="characters"
        spellCheck={false}
        value={draft.value}
        maxLength={PLACE_CODE_MAX}
        readOnly={submit.pending}
        help={scheme === undefined ? undefined : `Longitud máxima: ${scheme.maxLength} caracteres.`}
        error={errors.value}
        onChange={(event) => {
          setDraft((previous) => ({ ...previous, value: event.target.value }));
          setErrors((previous) => ({ ...previous, value: undefined }));
        }}
      />
      <DateField fieldId={id('validFrom')} label={T.validFromLabel} help={T.validFromHelp} value={draft.validFrom} onValueChange={(value) => setDraft((previous) => ({ ...previous, validFrom: value }))} />
      <SelectField
        fieldId={id('sourceCode')}
        label={T.sourceLabel}
        required
        options={sourceItems.map((item) => ({ id: item.code, name: `${item.authority} (${item.code})` }))}
        value={draft.sourceCode}
        error={errors.sourceCode}
        disabled={submit.pending}
        onChange={(event) => {
          setDraft((previous) => ({ ...previous, sourceCode: event.target.value }));
          setErrors((previous) => ({ ...previous, sourceCode: undefined }));
        }}
      />
    </FormSheet>
  );
}

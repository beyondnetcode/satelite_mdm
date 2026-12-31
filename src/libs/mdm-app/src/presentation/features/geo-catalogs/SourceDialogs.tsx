import { REDISTRIBUTIONS, hasProblemCode, problemFrom, type Redistribution, type Source } from '@mdm/contracts';
import { DateField, ErrorSummary, InlineNotice, SelectField, TextAreaField, TextField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedVersion, type GeoCatalogCache } from '../../../application/geo-catalog-writes.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useToday } from '../../../application/tenant-region.ts';
import {
  ATTRIBUTION_MAX,
  EMPTY_SOURCE_DRAFT,
  EVIDENCE_MAX,
  LICENSE_NAME_MAX,
  LICENSE_URL_MAX,
  SOURCE_AUTHORITY_MAX,
  licenseDraftFrom,
  needsEvidence,
  normalizeSourceCode,
  toRegisterSourceRequest,
  toUpdateLicenseRequest,
  validateLicense,
  validateNewSource,
  type LicenseDraft,
  type LicenseField,
  type NewSourceDraft,
  type NewSourceField,
} from '../../../domain/source-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { REDISTRIBUTION_LABEL, SOURCE_DIALOG_TEXTS as T, sourceFieldMessage } from './texts.ts';

const redistributionOptions = () => REDISTRIBUTIONS.map((value) => ({ id: value, name: REDISTRIBUTION_LABEL[value] }));

function isRedistribution(value: string): value is Redistribution {
  return REDISTRIBUTIONS.some((item) => item === value);
}

/** `validation.failed` del servidor → el campo que nombra, si es de este formulario. */
function validationField<F extends string>(error: unknown, fields: readonly F[]): Partial<Record<F, string>> | null {
  const body = problemFrom(error);
  if (body?.code !== 'validation.failed') return null;
  const field = fields.find((candidate) => Object.hasOwn(body.errors, candidate));
  return field === undefined ? null : ({ [field]: T.checkField } as Partial<Record<F, string>>);
}

function withoutField<F extends string>(errors: Partial<Record<F, string>>, field: F): Partial<Record<F, string>> {
  // Aserción justificada: filtrar entradas de un objeto con claves `F` deja un objeto con un subconjunto de esas claves.
  return Object.fromEntries(Object.entries(errors).filter(([key]) => key !== field)) as Partial<Record<F, string>>;
}

const NEW_ORDER: readonly NewSourceField[] = ['code', 'authority', 'licenseName', 'licenseUrl', 'attributionText'];

interface NewSourceProps {
  /** Códigos ya registrados: no se reutilizan. */
  readonly takenCodes: readonly string[];
  readonly cache: GeoCatalogCache<Source>;
  readonly onClose: () => void;
}

/** D-GEO-17 «Nueva fuente» (SL-02): nace «Uso interno» y el formulario lo dice. `409` `geo.source.code_duplicate` en el código. */
export function NewSourceDialog({ takenCodes, cache, onClose }: NewSourceProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const [draft, setDraft] = useState<NewSourceDraft>(EMPTY_SOURCE_DRAFT);
  const [errors, setErrors] = useState<Partial<Record<NewSourceField, string>>>({});
  const saved = useRef(false);

  function localErrors(source: NewSourceDraft = draft): Partial<Record<NewSourceField, string>> {
    const issues = validateNewSource(source, takenCodes);
    return Object.fromEntries(NEW_ORDER.flatMap((field) => {
      const issue = issues[field];
      return issue === undefined ? [] : [[field, sourceFieldMessage(field, issue)]];
    }));
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = toRegisterSourceRequest(draft);
    const outcome = await attemptWrite(() => gateway.registerSource(request));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.created(request.code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = hasProblemCode(outcome.error, 'geo.source.code_duplicate') ? { code: problemSentence(outcome.error) } : validationField(outcome.error, NEW_ORDER);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem('SL-02', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(field: NewSourceField, value: string): void {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => withoutField(previous, field));
  }

  function blur(field: NewSourceField): void {
    const text = localErrors()[field];
    if (text !== undefined) setErrors((previous) => ({ ...previous, [field]: text }));
  }

  const id = (field: NewSourceField) => `${formId}-${field}`;
  const summary = NEW_ORDER.flatMap((field) => {
    const text = errors[field];
    return text === undefined ? [] : [{ fieldId: id(field), message: text }];
  });
  const normalizedCode = normalizeSourceCode(draft.code);
  const dirty = Object.values(draft).some((value) => value !== '');

  return (
    <FormSheet
      title={T.createTitle}
      formId={formId}
      submitLabel={T.create}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          <InlineNotice severity="info">{T.bornInternal}</InlineNotice>
        </>
      }
    >
      <TextField
        fieldId={id('code')}
        label={T.code}
        required
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        value={draft.code}
        maxLength={30}
        readOnly={submit.pending}
        help={normalizedCode !== '' && normalizedCode !== draft.code ? T.codePreview(normalizedCode) : T.codeHelp}
        error={errors.code}
        onChange={(event) => change('code', event.target.value)}
        onBlur={() => {
          setDraft((previous) => ({ ...previous, code: normalizeSourceCode(previous.code) }));
          blur('code');
        }}
      />
      <TextField fieldId={id('authority')} label={T.authority} required value={draft.authority} maxLength={SOURCE_AUTHORITY_MAX} readOnly={submit.pending} error={errors.authority} onChange={(event) => change('authority', event.target.value)} onBlur={() => blur('authority')} />
      <TextField fieldId={id('licenseName')} label={T.licenseName} required value={draft.licenseName} maxLength={LICENSE_NAME_MAX} readOnly={submit.pending} error={errors.licenseName} onChange={(event) => change('licenseName', event.target.value)} onBlur={() => blur('licenseName')} />
      <TextField
        fieldId={id('licenseUrl')}
        label={T.licenseUrl}
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={draft.licenseUrl}
        maxLength={LICENSE_URL_MAX}
        readOnly={submit.pending}
        help={T.licenseUrlHelp}
        error={errors.licenseUrl}
        onChange={(event) => change('licenseUrl', event.target.value)}
        onBlur={() => blur('licenseUrl')}
      />
      <TextAreaField
        fieldId={id('attributionText')}
        label={T.attribution}
        help={T.attributionHelp}
        value={draft.attributionText}
        max={ATTRIBUTION_MAX}
        currentValue={draft.attributionText}
        readOnly={submit.pending}
        error={errors.attributionText}
        onChange={(event) => change('attributionText', event.target.value)}
      />
    </FormSheet>
  );
}

const LICENSE_ORDER: readonly LicenseField[] = ['licenseName', 'licenseUrl', 'redistribution', 'attributionText', 'confirmedOn', 'evidenceRef'];

interface LicenseProps {
  readonly source: Source;
  readonly cache: GeoCatalogCache<Source>;
  readonly onClose: () => void;
}

/**
 * D-GEO-18 «Cambiar licencia» (SL-04): con la versión de la fuente con la que se abrió. Redistribuible exige fecha de
 * confirmación y evidencia (local y `422` `geo.source.evidence_required`). `412` con «Recargar y revisar».
 */
export function SourceLicenseDialog({ source, cache, onClose }: LicenseProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(source, source.code, cache);
  const [initial] = useState(() => licenseDraftFrom(source));
  const [draft, setDraft] = useState<LicenseDraft>(initial);
  const [errors, setErrors] = useState<Partial<Record<LicenseField, string>>>({});
  const saved = useRef(false);
  const today = useToday();
  const evidence = needsEvidence(draft.redistribution);

  function localErrors(next: LicenseDraft = draft): Partial<Record<LicenseField, string>> {
    const issues = validateLicense(next, today);
    return Object.fromEntries(LICENSE_ORDER.flatMap((field) => {
      const issue = issues[field];
      return issue === undefined ? [] : [[field, sourceFieldMessage(field, issue)]];
    }));
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.updateSourceLicense(source.code, toUpdateLicenseRequest(draft), loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.licenseSaved(source.code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = hasProblemCode(outcome.error, 'geo.source.evidence_required')
      ? { [draft.confirmedOn === '' ? 'confirmedOn' : 'evidenceRef']: problemSentence(outcome.error) }
      : validationField(outcome.error, LICENSE_ORDER);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem('SL-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<LicenseDraft>, field: LicenseField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => withoutField(previous, field));
  }

  function blur(field: LicenseField): void {
    const text = localErrors()[field];
    if (text !== undefined) setErrors((previous) => ({ ...previous, [field]: text }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft) setDraft(licenseDraftFrom(fresh));
    submit.dismiss();
  }

  const id = (field: LicenseField) => `${formId}-${field}`;
  const summary = LICENSE_ORDER.flatMap((field) => {
    const text = errors[field];
    return text === undefined ? [] : [{ fieldId: id(field), message: text }];
  });
  const dirty = (Object.keys(initial) as Array<keyof LicenseDraft>).some((key) => initial[key] !== draft[key]);

  return (
    <FormSheet
      title={T.licenseTitle(source.code)}
      formId={formId}
      submitLabel={T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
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
        fieldId={id('licenseName')}
        data-autofocus=""
        label={T.licenseName}
        required
        value={draft.licenseName}
        maxLength={LICENSE_NAME_MAX}
        readOnly={submit.pending}
        error={errors.licenseName}
        onChange={(event) => change({ licenseName: event.target.value }, 'licenseName')}
        onBlur={() => blur('licenseName')}
      />
      <TextField
        fieldId={id('licenseUrl')}
        label={T.licenseUrl}
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={draft.licenseUrl}
        maxLength={LICENSE_URL_MAX}
        readOnly={submit.pending}
        help={T.licenseUrlHelp}
        error={errors.licenseUrl}
        onChange={(event) => change({ licenseUrl: event.target.value }, 'licenseUrl')}
        onBlur={() => blur('licenseUrl')}
      />
      <SelectField
        fieldId={id('redistribution')}
        label={T.redistribution}
        required
        options={redistributionOptions()}
        value={draft.redistribution}
        disabled={submit.pending}
        help={T.redistributionHelp}
        error={errors.redistribution}
        onChange={(event) => {
          const value = event.target.value;
          if (isRedistribution(value)) change({ redistribution: value }, 'redistribution');
        }}
      />
      <TextAreaField
        fieldId={id('attributionText')}
        label={T.attribution}
        help={draft.redistribution === 'RedistributableWithAttribution' ? T.attributionRecommended : T.attributionHelp}
        value={draft.attributionText}
        max={ATTRIBUTION_MAX}
        currentValue={draft.attributionText}
        readOnly={submit.pending}
        error={errors.attributionText}
        onChange={(event) => change({ attributionText: event.target.value }, 'attributionText')}
      />
      <DateField
        fieldId={id('confirmedOn')}
        label={T.confirmedOn}
        required={evidence}
        help={T.confirmedOnHelp}
        value={draft.confirmedOn}
        error={errors.confirmedOn}
        onValueChange={(value) => change({ confirmedOn: value }, 'confirmedOn')}
      />
      <TextField
        fieldId={id('evidenceRef')}
        label={T.evidence}
        required={evidence}
        autoComplete="off"
        value={draft.evidenceRef}
        maxLength={EVIDENCE_MAX}
        readOnly={submit.pending}
        help={T.evidenceHelp}
        error={errors.evidenceRef}
        onChange={(event) => change({ evidenceRef: event.target.value }, 'evidenceRef')}
        onBlur={() => blur('evidenceRef')}
      />
    </FormSheet>
  );
}

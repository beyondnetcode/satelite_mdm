import { hasProblemCode, normalizeSchemeCode, problemFrom, type IdentifierScheme } from '@mdm/contracts';
import { Checkbox, TextField, useSnackbar } from '@suite/ui';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedIdentifierScheme, type IdentifierSchemeCache } from '../../../application/identifier-scheme-writes.ts';
import {
  IDENTIFIER_SCHEME_FIELDS,
  draftFromIdentifierScheme,
  emptyIdentifierSchemeDraft,
  isIdentifierSchemeDraftDirty,
  toCreateIdentifierSchemeRequest,
  toIdentifierSchemeInput,
  validateIdentifierSchemeDraft,
  type IdentifierSchemeDraft,
  type IdentifierSchemeField,
} from '../../../domain/identifier-scheme-form.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { CatalogDialogSheet } from '../../common/dialogs/CatalogDialogSheet.tsx';
import { CatalogCodeInput, CatalogNameField } from '../../common/dialogs/CatalogFields.tsx';
import { useCatalogSave } from '../../common/dialogs/use-catalog-save.ts';
import { fieldMessages, useDraftForm } from '../../common/dialogs/use-draft-form.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { PARTY_TYPE_LABEL } from '../role-types/texts.ts';
import { IDENTIFIER_SCHEME_DIALOG_TEXTS as T, identifierSchemeFieldMessage } from './texts.ts';

type Errors = Readonly<Partial<Record<IdentifierSchemeField, string>>>;

/** Error del servidor → campo (UX-MDM-001 §6.1, «Dónde»); `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown): Errors | null {
  const sentence = () => problemSentence(error);
  if (hasProblemCode(error, 'identifier_scheme.code_duplicate') || hasProblemCode(error, 'identifier_scheme.code_invalid')) return { code: sentence() };
  if (hasProblemCode(error, 'identifier_scheme.country_unknown')) return { countryCode: sentence() };
  if (hasProblemCode(error, 'identifier_scheme.pattern_invalid')) return { pattern: sentence() };
  if (hasProblemCode(error, 'identifier_scheme.length_invalid')) return { minLength: sentence() };
  if (hasProblemCode(error, 'identifier_scheme.example_invalid')) return { example: sentence() };
  const body = problemFrom(error);
  if (body?.code !== 'validation.failed') return null;
  const [field] = Object.keys(body.errors);
  if (field === undefined) return null;
  const known: readonly string[] = ['countryCode', 'code', 'name', 'issuingAuthority', 'allowedPartyTypes', 'minLength', 'maxLength', 'pattern', 'formatHint', 'example', 'iso6523Icd'];
  return known.includes(field) ? { [field]: 'Revisa este campo.' } : null;
}

interface Props {
  /** `null`: alta (C-14); un esquema: edición (C-15). */
  readonly scheme: IdentifierScheme | null;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly cache: IdentifierSchemeCache;
  readonly onClose: () => void;
}

/** Alta: sin versión (C-14 crea el agregado). */
function CreateIdentifierSchemeDialog(props: Omit<Props, 'scheme'>) {
  return <IdentifierSchemeForm {...props} scheme={null} version={null} />;
}

/** Edición: con la versión del esquema con la que se abrió (C-15 exige `If-Match`). */
function EditIdentifierSchemeDialog({ scheme, ...props }: Omit<Props, 'scheme'> & { readonly scheme: IdentifierScheme }) {
  const loaded = useLoadedIdentifierScheme(scheme, props.cache);
  return <IdentifierSchemeForm {...props} scheme={scheme} version={loaded} />;
}

interface FormProps extends Props {
  readonly version: ReturnType<typeof useLoadedIdentifierScheme> | null;
}

/**
 * Formulario de alta o edición de un tipo de documento (P-MDM-06, C-14 y C-15): país y código solo en el alta (después
 * son inmutables); nombre, a quién aplica, longitud y, si hace falta, patrón, pista y ejemplo. `412` con D-MDM-14;
 * `409` y `422` en su campo o en el aviso (`in_use`).
 */
function IdentifierSchemeForm({ scheme, takenCodes, cache, onClose, version }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const countryNameOf = useCountryName();
  const creating = scheme === null;
  const rules = { creating, takenCodes };
  const form = useDraftForm<IdentifierSchemeDraft, IdentifierSchemeField>({
    initial: () => (scheme === null ? emptyIdentifierSchemeDraft() : draftFromIdentifierScheme(scheme)),
    validate: (source) => fieldMessages(IDENTIFIER_SCHEME_FIELDS, validateIdentifierSchemeDraft(source, rules), (field, issue) => identifierSchemeFieldMessage(field, issue, { countryCode: source.countryCode })),
    order: IDENTIFIER_SCHEME_FIELDS,
  });
  const { draft, errors, change, blur, id } = form;

  const request = toCreateIdentifierSchemeRequest(draft);
  const submit = useCatalogSave({
    validate: form.localErrors,
    setErrors: form.setErrors,
    write: () => (scheme === null || version === null ? gateway.createIdentifierScheme(request) : gateway.changeIdentifierScheme(scheme.code, toIdentifierSchemeInput(draft), version.version)),
    afterWrite: () => cache.afterWrite(),
    successText: () => (creating ? T.created(request.code) : T.saved),
    showSnackbar: (text) => snackbar.show({ text }),
    onClose,
    rejection: rejectionErrors,
    operation: () => (creating ? 'C-14' : 'C-15'),
  });

  const partyTypesErrorId = `${id('allowedPartyTypes')}-error`;

  return (
    <CatalogDialogSheet
      form={form}
      submit={submit}
      version={version}
      fromItem={draftFromIdentifierScheme}
      title={scheme === null ? T.createTitle : T.editTitle(scheme.name)}
      submitLabel={creating ? T.create : T.save}
      dirty={isIdentifierSchemeDraftDirty(form.initial, draft)}
      conflictText={T.conflict}
      notFoundSubject="el tipo de documento"
      onClose={onClose}
    >
      {scheme === null ? (
        <>
          <CountrySelect
            fieldId={id('countryCode')}
            label={T.country}
            required
            value={draft.countryCode}
            readOnly={submit.pending}
            help={T.countryHelp}
            error={errors.countryCode}
            onChange={(countryCode) => change({ countryCode }, 'countryCode')}
          />
          <CatalogCodeInput form={form} pending={submit.pending} normalize={normalizeSchemeCode} texts={T} focusFirst={false} />
        </>
      ) : (
        <div className="flex flex-col gap-1">
          <p className="text-body-large text-on-surface">{T.countryFixed(countryNameOf(scheme.countryCode))}</p>
          <p className="text-body-large text-on-surface">{T.codeFixed(scheme.code)}</p>
        </div>
      )}
      <CatalogNameField form={form} pending={submit.pending} label={T.name} editing={scheme !== null} />
      <TextField
        fieldId={id('issuingAuthority')}
        label={T.issuingAuthority}
        value={draft.issuingAuthority}
        maxLength={200}
        readOnly={submit.pending}
        error={errors.issuingAuthority}
        onChange={(event) => change({ issuingAuthority: event.target.value }, 'issuingAuthority')}
        onBlur={() => blur('issuingAuthority')}
      />
      <fieldset aria-describedby={errors.allowedPartyTypes === undefined ? undefined : partyTypesErrorId} className="flex flex-col">
        <legend className="pb-1 text-body-medium text-on-surface-variant">{T.partyTypes}</legend>
        <Checkbox
          fieldId={id('allowedPartyTypes')}
          label={PARTY_TYPE_LABEL.ORGANIZATION}
          checked={draft.organization}
          readOnly={submit.pending}
          onChange={(checked) => change({ organization: checked }, 'allowedPartyTypes')}
        />
        <Checkbox label={PARTY_TYPE_LABEL.PERSON} checked={draft.person} readOnly={submit.pending} onChange={(checked) => change({ person: checked }, 'allowedPartyTypes')} />
        {errors.allowedPartyTypes !== undefined && (
          <p id={partyTypesErrorId} className="ps-8 text-body-small text-error">
            {errors.allowedPartyTypes}
          </p>
        )}
      </fieldset>
      <TextField
        fieldId={id('minLength')}
        label={T.minLength}
        required
        inputMode="numeric"
        autoComplete="off"
        value={draft.minLength}
        maxLength={2}
        readOnly={submit.pending}
        help={T.lengthHelp}
        error={errors.minLength}
        onChange={(event) => change({ minLength: event.target.value }, 'minLength')}
        onBlur={() => blur('minLength')}
      />
      <TextField
        fieldId={id('maxLength')}
        label={T.maxLength}
        required
        inputMode="numeric"
        autoComplete="off"
        value={draft.maxLength}
        maxLength={2}
        readOnly={submit.pending}
        error={errors.maxLength}
        onChange={(event) => change({ maxLength: event.target.value }, 'maxLength')}
        onBlur={() => blur('maxLength')}
      />
      <TextField
        fieldId={id('pattern')}
        label={T.pattern}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        value={draft.pattern}
        maxLength={200}
        readOnly={submit.pending}
        help={T.patternHelp}
        error={errors.pattern}
        onChange={(event) => change({ pattern: event.target.value }, 'pattern')}
        onBlur={() => blur('pattern')}
      />
      <TextField
        fieldId={id('formatHint')}
        label={T.formatHint}
        value={draft.formatHint}
        maxLength={200}
        readOnly={submit.pending}
        help={T.formatHintHelp}
        error={errors.formatHint}
        onChange={(event) => change({ formatHint: event.target.value }, 'formatHint')}
        onBlur={() => blur('formatHint')}
      />
      <TextField
        fieldId={id('example')}
        label={T.example}
        autoComplete="off"
        spellCheck={false}
        value={draft.example}
        maxLength={50}
        readOnly={submit.pending}
        help={T.exampleHelp}
        error={errors.example}
        onChange={(event) => change({ example: event.target.value }, 'example')}
        onBlur={() => blur('example')}
      />
      <TextField
        fieldId={id('iso6523Icd')}
        label={T.icd}
        inputMode="numeric"
        autoComplete="off"
        value={draft.iso6523Icd}
        maxLength={4}
        readOnly={submit.pending}
        help={T.icdHelp}
        error={errors.iso6523Icd}
        onChange={(event) => change({ iso6523Icd: event.target.value }, 'iso6523Icd')}
        onBlur={() => blur('iso6523Icd')}
      />
      <Checkbox label={T.fiscal} description={T.fiscalHelp} checked={draft.isFiscal} readOnly={submit.pending} onChange={(checked) => form.setDraft((previous) => ({ ...previous, isFiscal: checked }))} />
      {scheme !== null && <p className="text-body-small text-on-surface-variant">{T.inUseNote}</p>}
    </CatalogDialogSheet>
  );
}

/** Alta o edición según `scheme`. */
export function IdentifierSchemeDialog({ scheme, ...props }: Props) {
  return scheme === null ? <CreateIdentifierSchemeDialog {...props} /> : <EditIdentifierSchemeDialog {...props} scheme={scheme} />;
}

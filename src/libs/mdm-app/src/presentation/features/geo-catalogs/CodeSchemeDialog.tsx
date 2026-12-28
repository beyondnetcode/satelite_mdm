import { PLACE_TYPES, PREFIX_RULES, hasProblemCode, problemFrom, type CodeScheme, type PlaceType, type PrefixRule } from '@mdm/contracts';
import { Checkbox, ErrorSummary, LoadError, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoCatalogQueries, useLoadedVersion, type GeoCatalogCache, type LoadedVersion } from '../../../application/geo-catalog-writes.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import {
  draftFromCodeScheme,
  emptyCodeSchemeDraft,
  isCodeSchemeDraftDirty,
  normalizeCodeSchemeCode,
  toCodeSchemeInput,
  toRegisterCodeSchemeRequest,
  validateCodeSchemeDraft,
  SCHEME_AUTHORITY_MAX,
  SCHEME_NAME_MAX,
  SCHEME_PATTERN_MAX,
  type CodeSchemeDraft,
  type CodeSchemeField,
} from '../../../domain/code-scheme-form.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { CODE_SCHEME_COLUMNS, CODE_SCHEME_DIALOG_TEXTS as T, CODE_SCHEME_TEXTS, PLACE_TYPE_LABEL, PREFIX_RULE_LABEL, codeSchemeFieldMessage, placeTypesText } from './texts.ts';

type Field = CodeSchemeField | 'countryCode';
type Errors = Readonly<Partial<Record<Field, string>>>;

const ORDER: readonly Field[] = ['code', 'name', 'authority', 'countryCode', 'appliesTo', 'valuePattern', 'maxLength', 'prefixRule', 'defaultSourceCode'];
const KNOWN_FIELDS: readonly string[] = ORDER;
const prefixOptions = () => PREFIX_RULES.map((rule) => ({ id: rule, name: PREFIX_RULE_LABEL[rule] }));

function isPrefixRule(value: string): value is PrefixRule {
  return PREFIX_RULES.some((rule) => rule === value);
}

/** Error del servidor → campo (UX-MDM-002 D-GEO-15); `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown): Errors | null {
  const sentence = () => problemSentence(error);
  if (hasProblemCode(error, 'geo.scheme.code_duplicate') || hasProblemCode(error, 'geo.scheme.code_invalid')) return { code: sentence() };
  if (hasProblemCode(error, 'geo.scheme.country_unknown')) return { countryCode: sentence() };
  if (hasProblemCode(error, 'geo.source.unknown')) return { defaultSourceCode: sentence() };
  if (hasProblemCode(error, 'geo.scheme.in_use')) return { valuePattern: sentence() };
  const body = problemFrom(error);
  if (body?.code !== 'validation.failed') return null;
  const [field] = Object.keys(body.errors);
  return field !== undefined && KNOWN_FIELDS.includes(field) ? { [field]: T.checkField } : null;
}

interface Props {
  /** `null`: alta (SC-02); un esquema: edición (SC-04). */
  readonly scheme: CodeScheme | null;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly cache: GeoCatalogCache<CodeScheme>;
  readonly onClose: () => void;
}

function EditCodeSchemeDialog({ scheme, ...props }: Omit<Props, 'scheme'> & { readonly scheme: CodeScheme }) {
  const loaded = useLoadedVersion(scheme, scheme.code, props.cache);
  return <CodeSchemeForm {...props} scheme={scheme} version={loaded} />;
}

function Fixed({ label, value }: { readonly label: string; readonly value: string }) {
  return <p className="text-body-large text-on-surface">{T.fixed(label, value)}</p>;
}

/** Lo que comparten los grupos de campos del formulario. */
interface FieldsProps {
  readonly draft: CodeSchemeDraft;
  readonly errors: Errors;
  readonly pending: boolean;
  readonly id: (field: Field) => string;
  readonly change: (next: Partial<CodeSchemeDraft>, touched: Field) => void;
  readonly blur: (field: CodeSchemeField) => void;
  readonly normalizeCode: () => void;
}

/** Lo que solo se elige en el alta (SU-GEO-20): código, país y «Aplica a». */
function CreateFields({ draft, errors, pending, id, change, blur, normalizeCode }: FieldsProps) {
  const normalizedCode = normalizeCodeSchemeCode(draft.code);
  const helpId = `${id('appliesTo')}-help`;
  const errorId = `${id('appliesTo')}-error`;
  const toggleType = (type: PlaceType, checked: boolean) =>
    change({ appliesTo: checked ? [...draft.appliesTo, type] : draft.appliesTo.filter((item) => item !== type) }, 'appliesTo');
  return (
    <>
      <TextField
        fieldId={id('code')}
        label={T.code}
        required
        autoCapitalize="characters"
        spellCheck={false}
        autoComplete="off"
        value={draft.code}
        maxLength={40}
        readOnly={pending}
        help={normalizedCode !== '' && normalizedCode !== draft.code ? T.codePreview(normalizedCode) : T.codeHelp}
        error={errors.code}
        onChange={(event) => change({ code: event.target.value }, 'code')}
        onBlur={() => {
          normalizeCode();
          blur('code');
        }}
      />
      <CountrySelect fieldId={id('countryCode')} label={T.country} value={draft.countryCode} readOnly={pending} help={T.countryHelp} error={errors.countryCode} onChange={(countryCode) => change({ countryCode }, 'countryCode')} />
      <fieldset aria-describedby={errors.appliesTo === undefined ? helpId : `${helpId} ${errorId}`} className="flex flex-col">
        <legend className="pb-1 text-body-medium text-on-surface-variant">
          {T.appliesTo}
          <span aria-hidden="true"> *</span> <span className="sr-only">{T.required}</span>
        </legend>
        {PLACE_TYPES.map((type, index) => (
          <Checkbox
            key={type}
            {...(index === 0 ? { fieldId: id('appliesTo') } : {})}
            label={PLACE_TYPE_LABEL[type]}
            checked={draft.appliesTo.includes(type)}
            readOnly={pending}
            onChange={(checked) => toggleType(type, checked)}
          />
        ))}
        <p id={helpId} className="ps-8 text-body-small text-on-surface-variant">
          {T.appliesToHelp}
        </p>
        {errors.appliesTo !== undefined && (
          <p id={errorId} className="ps-8 text-body-small text-error">
            {errors.appliesTo}
          </p>
        )}
      </fieldset>
    </>
  );
}

/** Lo inmutable de un esquema ya creado, como texto. */
function FixedIdentity({ scheme }: { readonly scheme: CodeScheme }) {
  const countryNameOf = useCountryName();
  return (
    <div className="flex flex-col gap-1">
      <Fixed label={T.code} value={scheme.code} />
      <Fixed label={CODE_SCHEME_COLUMNS.country} value={scheme.countryCode === null ? CODE_SCHEME_TEXTS.global : countryNameOf(scheme.countryCode)} />
      <Fixed label={T.appliesTo} value={placeTypesText(scheme.appliesTo)} />
      <Fixed label={CODE_SCHEME_COLUMNS.canonical} value={scheme.isCanonical ? CODE_SCHEME_TEXTS.yes : CODE_SCHEME_TEXTS.no} />
    </div>
  );
}

/** Patrón y regla de prefijo: fijos si el esquema ya tiene códigos (RN-GEO-01, `geo.scheme.in_use`). */
function ShapeFields({ locked, ...props }: FieldsProps & { readonly locked: CodeScheme | null }) {
  const { draft, errors, pending, id, change, blur } = props;
  if (locked !== null) {
    return (
      <div className="flex flex-col gap-1">
        <Fixed label={T.valuePattern} value={locked.valuePattern} />
        <Fixed label={T.prefixRule} value={PREFIX_RULE_LABEL[locked.prefixRule]} />
        <p className="text-body-small text-on-surface-variant">{T.inUseNote(locked.codeCount)}</p>
      </div>
    );
  }
  return (
    <>
      <TextField
        fieldId={id('valuePattern')}
        label={T.valuePattern}
        required
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        translate="no"
        value={draft.valuePattern}
        maxLength={SCHEME_PATTERN_MAX}
        readOnly={pending}
        help={T.valuePatternHelp}
        error={errors.valuePattern}
        onChange={(event) => change({ valuePattern: event.target.value }, 'valuePattern')}
        onBlur={() => blur('valuePattern')}
      />
      <SelectField
        fieldId={id('prefixRule')}
        label={T.prefixRule}
        required
        options={prefixOptions()}
        value={draft.prefixRule}
        disabled={pending}
        help={T.prefixRuleHelp}
        error={errors.prefixRule}
        onChange={(event) => change({ prefixRule: isPrefixRule(event.target.value) ? event.target.value : '' }, 'prefixRule')}
      />
    </>
  );
}

/** Nombre, autoridad y longitud máxima: editables siempre. */
function TextFields({ draft, errors, pending, id, change, blur, editing }: FieldsProps & { readonly editing: boolean }) {
  return (
    <>
      <TextField
        fieldId={id('name')}
        {...(editing ? { 'data-autofocus': '' } : {})}
        label={T.name}
        required
        value={draft.name}
        maxLength={SCHEME_NAME_MAX}
        readOnly={pending}
        error={errors.name}
        onChange={(event) => change({ name: event.target.value }, 'name')}
        onBlur={() => blur('name')}
      />
      <TextField
        fieldId={id('authority')}
        label={T.authority}
        required
        value={draft.authority}
        maxLength={SCHEME_AUTHORITY_MAX}
        readOnly={pending}
        error={errors.authority}
        onChange={(event) => change({ authority: event.target.value }, 'authority')}
        onBlur={() => blur('authority')}
      />
    </>
  );
}

function MaxLengthField({ draft, errors, pending, id, change, blur }: FieldsProps) {
  return (
    <TextField
      fieldId={id('maxLength')}
      label={T.maxLength}
      required
      inputMode="numeric"
      autoComplete="off"
      value={draft.maxLength}
      maxLength={2}
      readOnly={pending}
      help={T.maxLengthHelp}
      error={errors.maxLength}
      onChange={(event) => change({ maxLength: event.target.value }, 'maxLength')}
      onBlur={() => blur('maxLength')}
    />
  );
}

/** Fuente por defecto, del catálogo SL-01 (la misma caché que los selectores de fuente de Geografía). */
function SourceField({ draft, errors, pending, id, change }: FieldsProps) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const sources = useQuery(geoCatalogQueries.sources(gateway, role));
  const options = (sources.data?.items ?? []).map((source) => ({ id: source.code, name: `${source.code} · ${source.authority}` }));
  if (sources.isError) return <LoadError subject={T.sourcesError} error={sources.error} onRetry={() => void sources.refetch()} />;
  return (
    <SelectField
      fieldId={id('defaultSourceCode')}
      label={T.defaultSource}
      required
      options={options}
      emptyText={sources.isPending ? T.sourcesLoading : T.sourcePlaceholder}
      value={draft.defaultSourceCode}
      disabled={pending || sources.isPending}
      aria-busy={sources.isPending}
      help={T.defaultSourceHelp}
      error={errors.defaultSourceCode}
      onChange={(event) => change({ defaultSourceCode: event.target.value }, 'defaultSourceCode')}
    />
  );
}

/**
 * Alta o edición de un esquema de código (D-GEO-15, SC-02 y SC-04). Código, país, «Aplica a» y «Canónico» solo en el
 * alta (SU-GEO-20); con códigos registrados, patrón y regla de prefijo fijos y longitud que solo crece. `412` con
 * «Recargar y revisar»; `409` y `422` en su campo.
 */
function CodeSchemeForm({ scheme, takenCodes, cache, onClose, version }: Props & { readonly version: LoadedVersion<CodeScheme> | null }) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const creating = scheme === null;
  const locked = scheme !== null && scheme.codeCount > 0 ? scheme : null;
  const [initial] = useState(() => (scheme === null ? emptyCodeSchemeDraft() : draftFromCodeScheme(scheme)));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  const rules = { creating, takenCodes, minMaxLength: locked?.maxLength ?? null };

  function localErrors(source: CodeSchemeDraft = draft): Errors {
    const issues = validateCodeSchemeDraft(source, rules);
    // Aserción justificada: las claves de `issues` son `CodeSchemeField`; `Object.entries` las devuelve como `string`.
    return Object.fromEntries(Object.entries(issues).map(([field, issue]) => [field, codeSchemeFieldMessage(field as CodeSchemeField, issue)]));
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = toRegisterCodeSchemeRequest(draft);
    const outcome = await attemptWrite(() =>
      scheme === null || version === null ? gateway.registerCodeScheme(request) : gateway.updateCodeScheme(scheme.code, toCodeSchemeInput(draft), version.version),
    );
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: creating ? T.created(request.code) : T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(creating ? 'SC-02' : 'SC-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    if (version === null) return;
    const fresh = await version.reload();
    if (fresh === null) return;
    if (!keepDraft) setDraft(draftFromCodeScheme(fresh));
    submit.dismiss();
  }

  const fields: FieldsProps = {
    draft,
    errors,
    pending: submit.pending,
    id: (field) => `${formId}-${field}`,
    change: (next, touched) => {
      setDraft((previous) => ({ ...previous, ...next }));
      setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== touched)));
    },
    blur: (field) => {
      const text = localErrors()[field];
      if (text !== undefined) setErrors((previous) => ({ ...previous, [field]: text }));
    },
    normalizeCode: () => setDraft((previous) => ({ ...previous, code: normalizeCodeSchemeCode(previous.code) })),
  };
  const summary = ORDER.flatMap((field) => {
    const text = errors[field];
    return text === undefined ? [] : [{ fieldId: fields.id(field), message: text }];
  });
  const conflictProps = version === null ? {} : { onReload: () => void reload(true), onDiscard: () => void reload(false), reloading: version.reloading, conflictText: T.conflict };

  return (
    <FormSheet
      title={scheme === null ? T.createTitle : T.editTitle(scheme.code)}
      formId={formId}
      submitLabel={creating ? T.create : T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isCodeSchemeDraftDirty(initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} {...conflictProps} context={{ notFoundSubject: T.notFoundSubject }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      {scheme === null ? <CreateFields {...fields} /> : <FixedIdentity scheme={scheme} />}
      <TextFields {...fields} editing={!creating} />
      <ShapeFields {...fields} locked={locked} />
      <MaxLengthField {...fields} />
      {creating && <Checkbox label={T.canonical} description={T.canonicalHelp} checked={draft.isCanonical} readOnly={submit.pending} onChange={(checked) => setDraft((previous) => ({ ...previous, isCanonical: checked }))} />}
      <SourceField {...fields} />
    </FormSheet>
  );
}

/** Alta o edición según `scheme`. */
export function CodeSchemeDialog({ scheme, ...props }: Props) {
  return scheme === null ? <CodeSchemeForm {...props} scheme={null} version={null} /> : <EditCodeSchemeDialog {...props} scheme={scheme} />;
}

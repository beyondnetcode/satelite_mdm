import { hasProblemCode, normalizeTaxCatalogCode, type MdmErrorCode } from '@mdm/contracts';
import { Button, DateField, ErrorSummary, Icon, IconButton, TextField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedTaxCatalogRow, type LoadedTaxCatalogRow, type TaxCatalogCache } from '../../../application/tax-catalog-queries.ts';
import { useToday } from '../../../application/tenant-region.ts';
import {
  TAX_CATALOG_NAME_UI_MAX,
  draftFromRow,
  emptyRate,
  emptyTaxCatalogDraft,
  hasErrors,
  isTaxCatalogDraftDirty,
  isVerified,
  toChangeAffectation,
  toChangeDetraction,
  toCreateAffectation,
  toCreateDetraction,
  validateTaxCatalogDraft,
  type RateDraft,
  type RateField,
  type TaxCatalogDraft,
  type TaxCatalogField,
  type TaxCatalogKind,
  type TaxCatalogRow,
} from '../../../domain/tax-catalog-form.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { TAX_CATALOG_DIALOG_TEXTS as T, TAX_CATALOG_KIND_TEXTS, TAX_CATALOG_TEXTS, taxCatalogIssueText } from './texts.ts';

/** Mensajes por campo: los del registro (`code`, `name`…) y los de cada tramo (`rates.0.ratePercent`). */
type Messages = Readonly<Record<string, string>>;

const FIELDS: readonly TaxCatalogField[] = ['countryCode', 'code', 'officialCode', 'name', 'rates'];
const RATE_FIELDS: readonly RateField[] = ['ratePercent', 'validFrom', 'validTo'];
const PREFIX: Readonly<Record<TaxCatalogKind, 'tax_affectation_type' | 'detraction_code'>> = { affectation: 'tax_affectation_type', detraction: 'detraction_code' };

const rateKey = (index: number, field: RateField) => `rates.${index}.${field}`;

/** Error del servidor → campo: `409` y `422` del registro en su campo; los de la tasa, en «Tasa por tramos». */
function rejectionMessages(error: unknown, kind: TaxCatalogKind): Messages | null {
  const prefix = PREFIX[kind];
  const code = (rule: string) => `${prefix}.${rule}` as MdmErrorCode;
  if (hasProblemCode(error, code('code_not_unique')) || hasProblemCode(error, code('code_invalid'))) return { code: problemSentence(error) };
  if (hasProblemCode(error, code('official_code_not_unique')) || hasProblemCode(error, code('official_code_invalid'))) return { officialCode: problemSentence(error) };
  if (hasProblemCode(error, 'detraction_code.rate_invalid') || hasProblemCode(error, 'detraction_code.rates_overlap')) return { rates: problemSentence(error) };
  const invalid = serverFieldIssue(error);
  if (invalid === null) return null;
  const nested = /^rates\[(\d+)\]\.(ratePercent|validFrom|validTo)$/.exec(invalid.field);
  if (nested !== null) return { [`rates.${nested[1]}.${nested[2]}`]: problemSentence(error) };
  return FIELDS.some((field) => field === invalid.field) ? { [invalid.field]: problemSentence(error) } : null;
}

interface Props {
  readonly kind: TaxCatalogKind;
  /** `null`: alta (SC-16 o SC-21) en el país del filtro; una fila: corrección (SC-18 o SC-23). */
  readonly row: TaxCatalogRow | null;
  readonly countryCode: string;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly cache: TaxCatalogCache;
  readonly onCreated: (code: string) => void;
  readonly onClose: () => void;
}

interface FormProps extends Props {
  readonly loaded: LoadedTaxCatalogRow | null;
}

function EditTaxCatalogDialog({ row, ...props }: Omit<Props, 'row'> & { readonly row: TaxCatalogRow }) {
  const loaded = useLoadedTaxCatalogRow(row, props.cache);
  return <TaxCatalogForm {...props} row={row} loaded={loaded} />;
}

interface RatesEditorProps {
  readonly formId: string;
  readonly rates: readonly RateDraft[];
  readonly messages: Messages;
  readonly readOnly: boolean;
  readonly onChange: (index: number, next: Partial<RateDraft>, field: RateField) => void;
  readonly onAdd: () => void;
  readonly onRemove: (index: number) => void;
}

/** Tramos de la tasa de detracción: uno por fila, en el orden en que se escriben; el servidor los ordena. */
function RatesEditor({ formId, rates, messages, readOnly, onChange, onAdd, onRemove }: RatesEditorProps) {
  return (
    <fieldset id={`${formId}-rates`} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      <legend className="text-title-small text-on-surface">{T.ratesTitle}</legend>
      <p className="text-body-medium text-on-surface-variant">{T.ratesHelp}</p>
      {messages.rates !== undefined && <p className="text-body-medium text-error">{messages.rates}</p>}
      {rates.length === 0 && <p className="text-body-medium text-on-surface-variant">{T.ratesNone}</p>}
      <ol className="flex flex-col gap-3">
        {rates.map((rate, index) => (
          // El tramo no tiene identidad propia hasta guardarse: la posición es su clave mientras se edita.
          <li key={index} className="flex flex-wrap items-start gap-3 rounded-md border border-outline-variant p-3">
            <TextField
              fieldId={`${formId}-${rateKey(index, 'ratePercent')}`}
              label={T.rate(index)}
              required
              inputMode="decimal"
              value={rate.ratePercent}
              readOnly={readOnly}
              help={T.rateHelp}
              error={messages[rateKey(index, 'ratePercent')]}
              onChange={(event) => onChange(index, { ratePercent: event.target.value }, 'ratePercent')}
            />
            <DateField
              fieldId={`${formId}-${rateKey(index, 'validFrom')}`}
              label={T.rateFrom(index)}
              required
              value={rate.validFrom}
              error={messages[rateKey(index, 'validFrom')]}
              onValueChange={(value) => onChange(index, { validFrom: value }, 'validFrom')}
            />
            <DateField
              fieldId={`${formId}-${rateKey(index, 'validTo')}`}
              label={T.rateTo(index)}
              help={T.rateToHelp}
              value={rate.validTo}
              error={messages[rateKey(index, 'validTo')]}
              onValueChange={(value) => onChange(index, { validTo: value }, 'validTo')}
            />
            <IconButton aria-label={T.removeRate(index)} disabled={readOnly} onClick={() => onRemove(index)}>
              <Icon name="close" />
            </IconButton>
          </li>
        ))}
      </ol>
      <Button variant="text" className="w-fit" disabled={readOnly} onClick={onAdd}>
        {T.addRate}
      </Button>
    </fieldset>
  );
}

/**
 * Alta o corrección de un registro tributario (UI-MDM-003 §7): en el alta, país (el del filtro por defecto), código con el
 * país como prefijo y código oficial, que después son inmutables; nombre; y en la detracción, los tramos de la tasa.
 * `412` con «Recargar y revisar»; `409` y `422` en su campo; `403` sin cerrar.
 */
function TaxCatalogForm({ kind, row, countryCode, takenCodes, cache, onCreated, onClose, loaded }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const texts = TAX_CATALOG_KIND_TEXTS[kind];
  const creating = row === null;
  const today = useToday();
  const [initial] = useState<TaxCatalogDraft>(() => (row === null ? emptyTaxCatalogDraft(countryCode) : draftFromRow(row)));
  const [draft, setDraft] = useState(initial);
  const [messages, setMessages] = useState<Messages>({});
  const saved = useRef(false);

  function localMessages(source: TaxCatalogDraft = draft): Messages {
    const found = validateTaxCatalogDraft(source, { creating, kind, takenCodes });
    const fields = FIELDS.flatMap((field) => {
      const issue = found.fields[field];
      return issue === undefined ? [] : [[field, taxCatalogIssueText(field, issue, texts)] as const];
    });
    const rates = [...found.rates].flatMap(([index, issues]) =>
      RATE_FIELDS.flatMap((field) => {
        const issue = issues[field];
        return issue === undefined ? [] : [[rateKey(index, field), taxCatalogIssueText(field, issue, texts)] as const];
      }),
    );
    return hasErrors(found) ? Object.fromEntries([...fields, ...rates]) : {};
  }

  async function send() {
    if (row === null) {
      return kind === 'affectation' ? gateway.createTaxAffectationType(toCreateAffectation(draft)) : gateway.createDetractionCode(toCreateDetraction(draft));
    }
    const key = { countryCode: row.countryCode, code: row.code };
    const version = loaded?.version ?? row.version;
    return kind === 'affectation'
      ? gateway.changeTaxAffectationType(key, toChangeAffectation(row.code, draft), version)
      : gateway.changeDetractionCode(key, toChangeDetraction(row.code, draft), version);
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localMessages();
    setMessages(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(send);
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      if (creating) onCreated(normalizeTaxCatalogCode(draft.code));
      else snackbar.show({ text: T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionMessages(outcome.error, kind);
    if (mapped !== null) {
      setMessages(mapped);
      return { kind: 'invalid' };
    }
    logProblem(creating ? (kind === 'affectation' ? 'SC-16' : 'SC-21') : kind === 'affectation' ? 'SC-18' : 'SC-23', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function forget(key: string): void {
    setMessages((previous) => Object.fromEntries(Object.entries(previous).filter(([name]) => name !== key && !(key === 'rates' && name.startsWith('rates')))));
  }

  function change(next: Partial<TaxCatalogDraft>, field: TaxCatalogField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    forget(field);
  }

  function changeRate(index: number, next: Partial<RateDraft>, field: RateField): void {
    setDraft((previous) => ({ ...previous, rates: previous.rates.map((rate, position) => (position === index ? { ...rate, ...next } : rate)) }));
    forget(rateKey(index, field));
    forget('rates');
  }

  function blur(field: TaxCatalogField): void {
    const message = localMessages()[field];
    if (message !== undefined) setMessages((previous) => ({ ...previous, [field]: message }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    if (loaded === null) return;
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft) setDraft(draftFromRow(fresh));
    submit.dismiss();
  }

  const id = (key: string) => `${formId}-${key}`;
  const summaryKeys = [...FIELDS.map(String), ...draft.rates.flatMap((_, index) => RATE_FIELDS.map((field) => rateKey(index, field)))];
  const summary = summaryKeys.flatMap((key) => {
    const message = messages[key];
    return message === undefined ? [] : [{ fieldId: id(key), message }];
  });
  const normalizedCode = normalizeTaxCatalogCode(draft.code);

  return (
    <FormSheet
      title={row === null ? T.createTitle(texts) : T.editTitle(row.name)}
      formId={formId}
      submitLabel={creating ? T.create : T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isTaxCatalogDraftDirty(initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            {...(loaded === null ? {} : { onReload: () => void reload(true), onDiscard: () => void reload(false), reloading: loaded.reloading, conflictText: T.conflict })}
            context={{ notFoundSubject: texts.subject }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      {row === null ? (
        <>
          <CountrySelect
            fieldId={id('countryCode')}
            label={TAX_CATALOG_TEXTS.country}
            required
            value={draft.countryCode}
            readOnly={submit.pending}
            error={messages.countryCode}
            onChange={(alpha2) => change({ countryCode: alpha2, code: draft.code === `${draft.countryCode}-` || draft.code === '' ? `${alpha2}-` : draft.code }, 'countryCode')}
          />
          <TextField
            fieldId={id('code')}
            data-autofocus=""
            label={T.code}
            required
            autoCapitalize="characters"
            spellCheck={false}
            value={draft.code}
            maxLength={50}
            readOnly={submit.pending}
            help={normalizedCode !== '' && normalizedCode !== draft.code ? T.codePreview(normalizedCode) : T.codeHelp(texts.codeExample)}
            error={messages.code}
            onChange={(event) => change({ code: event.target.value }, 'code')}
            onBlur={() => {
              setDraft((previous) => ({ ...previous, code: normalizeTaxCatalogCode(previous.code) }));
              blur('code');
            }}
          />
          <TextField
            fieldId={id('officialCode')}
            label={T.officialCode}
            required
            autoCapitalize="characters"
            spellCheck={false}
            value={draft.officialCode}
            maxLength={10}
            readOnly={submit.pending}
            help={texts.officialHelp}
            error={messages.officialCode}
            onChange={(event) => change({ officialCode: event.target.value }, 'officialCode')}
            onBlur={() => blur('officialCode')}
          />
        </>
      ) : (
        <>
          <p className="text-body-large text-on-surface">{T.fixed(row.code, row.officialCode, row.countryCode)}</p>
          {isVerified(row) && <p className="text-body-medium text-on-surface-variant">{T.verifiedWarning}</p>}
        </>
      )}
      <TextField
        fieldId={id('name')}
        {...(row === null ? {} : { 'data-autofocus': '' })}
        label={T.name}
        required
        value={draft.name}
        maxLength={TAX_CATALOG_NAME_UI_MAX}
        readOnly={submit.pending}
        help={T.nameHelp}
        error={messages.name}
        onChange={(event) => change({ name: event.target.value }, 'name')}
        onBlur={() => blur('name')}
      />
      {kind === 'detraction' && (
        <RatesEditor
          formId={formId}
          rates={draft.rates}
          messages={messages}
          readOnly={submit.pending}
          onChange={changeRate}
          onAdd={() => change({ rates: [...draft.rates, emptyRate(today)] }, 'rates')}
          onRemove={(index) => change({ rates: draft.rates.filter((_, position) => position !== index) }, 'rates')}
        />
      )}
    </FormSheet>
  );
}

/** Alta o corrección según `row`. */
export function TaxCatalogDialog({ row, ...props }: Props) {
  return row === null ? <TaxCatalogForm {...props} row={null} loaded={null} /> : <EditTaxCatalogDialog {...props} row={row} />;
}

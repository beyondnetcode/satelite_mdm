import { CURRENCY_MINOR_UNITS, hasProblemCode, type Currency } from '@mdm/contracts';
import { SelectField, TextField, useSnackbar } from '@suite/ui';
import type { CurrencyCache } from '../../../application/currency-queries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedItem, type LoadedItem } from '../../../application/loaded-item.ts';
import {
  CURRENCY_FIELDS,
  currencyIssues,
  draftOfCurrency,
  isCurrencyDraftDirty,
  normalizeCurrencyCode,
  toCurrencyInput,
  toRegisterCurrencyRequest,
  type CurrencyDraft,
  type CurrencyField,
} from '../../../domain/currency-form.ts';
import { CatalogDialogSheet } from '../../common/dialogs/CatalogDialogSheet.tsx';
import { CatalogCodeField, CatalogNameField } from '../../common/dialogs/CatalogFields.tsx';
import { useCatalogSave } from '../../common/dialogs/use-catalog-save.ts';
import { fieldMessages, useDraftForm, type FieldMessages } from '../../common/dialogs/use-draft-form.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { CURRENCY_DIALOG_TEXTS as T, currencyFieldMessage } from './texts.ts';

const MINOR_UNITS_OPTIONS = CURRENCY_MINOR_UNITS.map((units) => ({ id: String(units), name: String(units) }));

/** Error del servidor → campo; `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown): FieldMessages<CurrencyField> | null {
  if (hasProblemCode(error, 'currency.code_not_unique')) return { code: problemSentence(error) };
  if (hasProblemCode(error, 'currency.numeric_code_not_unique')) return { numericCode: problemSentence(error) };
  const invalid = serverFieldIssue(error);
  const field = CURRENCY_FIELDS.find((name) => name === invalid?.field);
  if (invalid === null || field === undefined) return null;
  const { kind } = invalid.issue;
  return { [field]: currencyFieldMessage(field, kind === 'too_long' || kind === 'format' ? kind : 'required') };
}

interface Props {
  /** `null`: alta (RS-05); una moneda: edición (RS-06). */
  readonly currency: Currency | null;
  /** El catálogo cargado, con las desactivadas: sus códigos no se reutilizan. */
  readonly all: readonly Currency[];
  readonly cache: CurrencyCache;
  readonly onClose: () => void;
}

/** Edición: con la versión con la que se abrió (RS-06 exige `If-Match`). */
function EditCurrencyDialog({ currency, ...props }: Props & { readonly currency: Currency }) {
  const loaded = useLoadedItem(currency.version, () => props.cache.reload(currency.code));
  return <CurrencyForm {...props} currency={currency} version={loaded} />;
}

/** Formulario de una moneda: el código solo en el alta y, siempre, su nombre, su código numérico y sus decimales. */
function CurrencyForm({ currency, all, cache, onClose, version }: Props & { readonly version: LoadedItem<Currency> | null }) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const form = useDraftForm<CurrencyDraft, CurrencyField>({
    initial: () => draftOfCurrency(currency),
    validate: (draft) => fieldMessages(CURRENCY_FIELDS, currencyIssues(draft, currency, all), currencyFieldMessage),
    order: CURRENCY_FIELDS,
  });
  const { draft, errors, change, blur, id } = form;
  const request = toRegisterCurrencyRequest(draft);
  const submit = useCatalogSave({
    validate: form.localErrors,
    setErrors: form.setErrors,
    write: () => (currency === null || version === null ? gateway.registerCurrency(request) : gateway.changeCurrency(currency.code, toCurrencyInput(draft), version.version)),
    afterWrite: () => cache.afterWrite(),
    successText: () => (currency === null ? T.created(request.code) : T.saved),
    showSnackbar: (text) => snackbar.show({ text }),
    onClose,
    rejection: rejectionErrors,
    operation: () => (currency === null ? 'RS-05' : 'RS-06'),
  });

  return (
    <CatalogDialogSheet
      form={form}
      submit={submit}
      version={version}
      fromItem={draftOfCurrency}
      title={currency === null ? T.createTitle : T.editTitle(currency.name)}
      submitLabel={currency === null ? T.create : T.save}
      dirty={isCurrencyDraftDirty(form.initial, draft)}
      conflictText={T.conflict}
      notFoundSubject="la moneda"
      onClose={onClose}
    >
      <CatalogCodeField form={form} pending={submit.pending} normalize={normalizeCurrencyCode} texts={T} fixed={currency?.code ?? null} />
      <CatalogNameField form={form} pending={submit.pending} label={T.name} editing={currency !== null} />
      <TextField
        fieldId={id('numericCode')}
        label={T.numericCode}
        required
        inputMode="numeric"
        maxLength={3}
        value={draft.numericCode}
        readOnly={submit.pending}
        help={T.numericCodeHelp}
        error={errors.numericCode}
        onChange={(event) => change({ numericCode: event.target.value }, 'numericCode')}
        onBlur={() => blur('numericCode')}
      />
      <SelectField
        fieldId={id('minorUnits')}
        label={T.minorUnits}
        required
        help={T.minorUnitsHelp}
        emptyText={T.choose}
        value={draft.minorUnits}
        options={MINOR_UNITS_OPTIONS}
        error={errors.minorUnits}
        onChange={(event) => change({ minorUnits: event.target.value }, 'minorUnits')}
      />
    </CatalogDialogSheet>
  );
}

/** Alta o edición según `currency`. */
export function CurrencyDialog({ currency, ...props }: Props) {
  return currency === null ? <CurrencyForm {...props} currency={null} version={null} /> : <EditCurrencyDialog {...props} currency={currency} />;
}

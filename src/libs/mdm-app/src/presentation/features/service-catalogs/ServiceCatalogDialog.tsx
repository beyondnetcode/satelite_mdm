import { MEASUREMENT_SYSTEMS, OFFICIAL_TAX_CODE_MAX, UNIT_DIMENSIONS, UNIT_FACTOR_MAX, UNIT_FACTOR_PATTERN, hasProblemCode, normalizeOfficialTaxCode, normalizeServiceCatalogCode, type CountryTaxCode, type MdmErrorCode } from '@mdm/contracts';
import { Button, ErrorSummary, Icon, IconButton, SelectField, TextField, intlLocale, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedServiceCatalogItem, type LoadedServiceCatalogItem, type ServiceCatalogCache } from '../../../application/service-catalog-queries.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import {
  conversionOf,
  draftFromServiceCatalogItem,
  emptyServiceCatalogDraft,
  isServiceCatalogDraftDirty,
  referenceUnitOf,
  serviceCatalogErrorKeys,
  validateServiceCatalogDraft,
  type ServiceCatalogDraft,
  type ServiceCatalogErrorKey,
  type ServiceCatalogItem,
  type ServiceCatalogKind,
} from '../../../domain/service-catalog-form.ts';
import { equivalenceOf, symbolOf } from '../../../domain/unit-measure.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { SERVICE_CATALOG_COMMON_TEXTS as C, SERVICE_CATALOG_STATE_TEXTS as STATE, SERVICE_CATALOG_TEXTS, serviceCatalogIssueText } from './texts.ts';

type Errors = Partial<Readonly<Record<ServiceCatalogErrorKey, string>>>;

/** Los `code` que van al campo «Código» (RC-07): repetido o mal formado. */
const CODE_PROBLEMS: Readonly<Record<ServiceCatalogKind, readonly MdmErrorCode[]>> = {
  categories: ['service_category.code_not_unique', 'service_category.code_invalid'],
  units: ['unit_of_measure.code_not_unique', 'unit_of_measure.code_invalid'],
};

/** Identificadores de operación para el registro de errores (PROPUESTA, SC-07/SC-08 y SC-12/SC-13). */
const OPERATIONS: Readonly<Record<ServiceCatalogKind, { readonly create: string; readonly change: string }>> = {
  categories: { create: 'SC-07', change: 'SC-08' },
  units: { create: 'SC-12', change: 'SC-13' },
};

function formatIssueOf(field: ServiceCatalogErrorKey): 'code_format' | 'unit_code_format' | 'tax_code_format' | 'factor_format' {
  if (field === 'code') return 'code_format';
  if (field === 'factor') return 'factor_format';
  return field.startsWith('taxCodes') ? 'tax_code_format' : 'unit_code_format';
}

/** Error del servidor → campo: el código repetido o inválido, en «Código»; la forma (`400`), en su campo. */
function rejectionErrors(kind: ServiceCatalogKind, draft: ServiceCatalogDraft, error: unknown): Errors | null {
  if (CODE_PROBLEMS[kind].some((code) => hasProblemCode(error, code))) return { code: problemSentence(error) };
  const invalid = serverFieldIssue(error);
  const named = invalid?.field === 'conversion.factor' ? 'factor' : invalid?.field;
  const field = serviceCatalogErrorKeys(kind, draft).find((item) => item === named);
  if (invalid === null || field === undefined) return null;
  switch (invalid.issue.kind) {
    case 'required':
      return { [field]: serviceCatalogIssueText(kind, field, { kind: 'required' }) };
    case 'format':
      return { [field]: serviceCatalogIssueText(kind, field, { kind: formatIssueOf(field) }) };
    default:
      return { [field]: problemSentence(error) };
  }
}

interface Props<T extends ServiceCatalogItem> {
  /** `null`: alta; un elemento: corrección. */
  readonly item: T | null;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly cache: ServiceCatalogCache<T>;
  /** Tras el alta, con el código creado: la pantalla ofrece «Activar ahora» (RC-11). */
  readonly onCreated: (code: string) => void;
  readonly onClose: () => void;
}

interface FormProps<T extends ServiceCatalogItem> extends Props<T> {
  readonly loaded: LoadedServiceCatalogItem<T> | null;
}

interface TaxCodesEditorProps {
  readonly rows: readonly CountryTaxCode[];
  readonly errors: Errors;
  readonly id: (field: ServiceCatalogErrorKey) => string;
  readonly readOnly: boolean;
  readonly onChange: (index: number, next: Partial<CountryTaxCode>) => void;
  readonly onCodeBlur: (index: number) => void;
  readonly onAdd: () => void;
  readonly onRemove: (index: number) => void;
}

/** Códigos tributarios de la unidad: una fila por país, con el país de la lista de Geografía. */
function TaxCodesEditor({ rows, errors, id, readOnly, onChange, onCodeBlur, onAdd, onRemove }: TaxCodesEditorProps) {
  return (
    <fieldset id={id('taxCodes')} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      <legend className="text-title-small text-on-surface">{C.taxCodesTitle}</legend>
      <p className="text-body-medium text-on-surface-variant">{C.taxCodesHelp}</p>
      {rows.length === 0 && <p className="text-body-medium text-on-surface-variant">{C.taxCodesNone}</p>}
      <ul className="flex flex-col gap-3">
        {rows.map((row, index) => (
          // La fila no tiene identidad propia hasta guardarse: la posición es su clave mientras se edita.
          <li key={index} className="flex flex-wrap items-start gap-3 rounded-md border border-outline-variant p-3">
            <CountrySelect
              fieldId={id(`taxCodes[${index}].countryCode`)}
              label={C.taxCountry(index)}
              required
              value={row.countryCode}
              readOnly={readOnly}
              help={C.taxCountryHelp}
              error={errors[`taxCodes[${index}].countryCode`]}
              onChange={(countryCode) => onChange(index, { countryCode })}
            />
            <TextField
              fieldId={id(`taxCodes[${index}].code`)}
              label={C.taxCode(index)}
              required
              autoCapitalize="characters"
              spellCheck={false}
              value={row.code}
              maxLength={OFFICIAL_TAX_CODE_MAX}
              readOnly={readOnly}
              help={C.taxCodeHelp}
              error={errors[`taxCodes[${index}].code`]}
              onChange={(event) => onChange(index, { code: event.target.value })}
              onBlur={() => onCodeBlur(index)}
            />
            <IconButton aria-label={C.removeTaxCode(index)} disabled={readOnly} onClick={() => onRemove(index)}>
              <Icon name="close" />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button variant="text" className="w-fit" disabled={readOnly} onClick={onAdd}>
        {C.addTaxCode}
      </Button>
    </fieldset>
  );
}

interface MeasureFieldsProps {
  readonly draft: ServiceCatalogDraft;
  readonly errors: Errors;
  readonly id: (field: ServiceCatalogErrorKey) => string;
  readonly readOnly: boolean;
  readonly onChange: (next: Partial<ServiceCatalogDraft>, field: ServiceCatalogErrorKey) => void;
  readonly onFactorBlur: () => void;
}

/** Qué mide la unidad y a cuánto equivale (D-109). La unidad de referencia la fija la magnitud; lo que se cuenta no se convierte. */
function MeasureFields({ draft, errors, id, readOnly, onChange, onFactorBlur }: MeasureFieldsProps) {
  const reference = referenceUnitOf(draft.dimension);
  const symbol = reference === null ? null : symbolOf(reference);
  const conversion = errors.factor === undefined ? conversionOf(draft) : null;
  const preview = conversion !== null && UNIT_FACTOR_PATTERN.test(conversion.factor) ? equivalenceOf({ conversion }, intlLocale()) : null;
  return (
    <>
      <SelectField
        fieldId={id('dimension')}
        label={C.dimension}
        help={C.dimensionHelp}
        emptyText={C.dimensionNone}
        disabled={readOnly}
        value={draft.dimension}
        options={UNIT_DIMENSIONS.map((id) => ({ id, name: C.dimensions[id] }))}
        // Un factor de kilos no vale en metros: al cambiar la magnitud se vuelve a escribir.
        onChange={(event) => onChange({ dimension: UNIT_DIMENSIONS.find((value) => value === event.target.value) ?? '', factor: '' }, 'factor')}
      />
      {symbol !== null && (
        <TextField
          fieldId={id('factor')}
          label={C.factor(symbol)}
          inputMode="decimal"
          value={draft.factor}
          maxLength={UNIT_FACTOR_MAX}
          readOnly={readOnly}
          help={preview === null ? C.factorHelp(symbol) : C.factorPreview(preview)}
          error={errors.factor}
          onChange={(event) => onChange({ factor: event.target.value }, 'factor')}
          onBlur={onFactorBlur}
        />
      )}
      <SelectField
        fieldId={id('measurementSystem')}
        label={C.system}
        help={C.systemHelp}
        emptyText={C.systemNone}
        disabled={readOnly}
        value={draft.measurementSystem}
        options={MEASUREMENT_SYSTEMS.map((id) => ({ id, name: STATE.systems[id] }))}
        onChange={(event) => onChange({ measurementSystem: MEASUREMENT_SYSTEMS.find((value) => value === event.target.value) ?? '' }, 'measurementSystem')}
      />
    </>
  );
}

function EditServiceCatalogDialog<T extends ServiceCatalogItem>({ item, ...props }: Omit<Props<T>, 'item'> & { readonly item: T }) {
  const loaded = useLoadedServiceCatalogItem(item, props.cache);
  return <ServiceCatalogForm {...props} item={item} loaded={loaded} />;
}

/**
 * D-SRV-04 «Nueva o editar categoría» y D-SRV-05 «Nueva o editar unidad» (UI-MDM-003 §6): código solo en el alta (se
 * normaliza al salir del campo y después es inmutable) y nombre; la unidad suma su código UN/ECE, lo que mide, su equivalencia y el tributario de cada país. `412` con
 * «Recargar y revisar»; `409` y `422` del código en su campo; `403` sin cerrar.
 */
function ServiceCatalogForm<T extends ServiceCatalogItem>({ item, takenCodes, cache, onCreated, onClose, loaded }: FormProps<T>) {
  const snackbar = useSnackbar();
  const formId = useId();
  const kind = cache.kind;
  const texts = SERVICE_CATALOG_TEXTS[kind];
  const tenantCountry = useTenantCountry();
  const creating = item === null;
  const [initial] = useState<ServiceCatalogDraft>(() => (item === null ? emptyServiceCatalogDraft() : draftFromServiceCatalogItem(item)));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);

  function localErrors(source: ServiceCatalogDraft = draft): Errors {
    const found = validateServiceCatalogDraft(source, { kind, creating, takenCodes });
    return Object.fromEntries(
      serviceCatalogErrorKeys(kind, source).flatMap((field) => {
        const issue = found[field];
        return issue === undefined ? [] : [[field, serviceCatalogIssueText(kind, field, issue)]];
      }),
    );
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => (item === null || loaded === null ? cache.writes.create(draft) : cache.writes.change(item.code, draft, loaded.version)));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      if (creating) onCreated(normalizeServiceCatalogCode(draft.code));
      else snackbar.show({ text: C.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(kind, draft, outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(creating ? OPERATIONS[kind].create : OPERATIONS[kind].change, outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<ServiceCatalogDraft>, field: ServiceCatalogErrorKey): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== field)));
  }

  /** Añadir o quitar una fila mueve las posiciones: los avisos de las filas se vuelven a calcular al guardar. */
  function changeTaxCodes(taxCodes: readonly CountryTaxCode[]): void {
    setDraft((previous) => ({ ...previous, taxCodes }));
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith('taxCodes'))));
  }

  function changeTaxCode(index: number, next: Partial<CountryTaxCode>): void {
    const taxCodes = draft.taxCodes.map((row, position) => (position === index ? { ...row, ...next } : row));
    // Cambiar un país puede resolver el aviso de repetido de otra fila.
    if (next.countryCode !== undefined) changeTaxCodes(taxCodes);
    else change({ taxCodes }, `taxCodes[${index}].code`);
  }

  function blurTaxCode(index: number): void {
    setDraft((previous) => ({
      ...previous,
      taxCodes: previous.taxCodes.map((row, position) => (position === index ? { ...row, code: normalizeOfficialTaxCode(row.code) } : row)),
    }));
    blur(`taxCodes[${index}].code`);
  }

  function blur(field: ServiceCatalogErrorKey): void {
    const message = localErrors()[field];
    if (message !== undefined) setErrors((previous) => ({ ...previous, [field]: message }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    if (loaded === null) return;
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft) setDraft(draftFromServiceCatalogItem(fresh));
    submit.dismiss();
  }

  const id = (field: ServiceCatalogErrorKey) => `${formId}-${field}`;
  const summary = serviceCatalogErrorKeys(kind, draft).flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });
  const normalizedCode = normalizeServiceCatalogCode(draft.code);

  return (
    <FormSheet
      title={item === null ? texts.createTitle : texts.editTitle(item.name)}
      formId={formId}
      submitLabel={creating ? C.create : C.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isServiceCatalogDraftDirty(initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            {...(loaded === null ? {} : { onReload: () => void reload(true), onDiscard: () => void reload(false), reloading: loaded.reloading, conflictText: texts.conflict })}
            context={{ notFoundSubject: texts.notFoundSubject }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <p className="text-body-medium text-on-surface-variant">{texts.help}</p>
      {item === null ? (
        <TextField
          fieldId={id('code')}
          data-autofocus=""
          label={C.code}
          required
          autoCapitalize="characters"
          spellCheck={false}
          value={draft.code}
          maxLength={50}
          readOnly={submit.pending}
          help={normalizedCode !== '' && normalizedCode !== draft.code ? C.codePreview(normalizedCode) : texts.codeHelp}
          error={errors.code}
          onChange={(event) => change({ code: event.target.value }, 'code')}
          onBlur={() => {
            setDraft((previous) => ({ ...previous, code: normalizeServiceCatalogCode(previous.code) }));
            blur('code');
          }}
        />
      ) : (
        <p className="text-body-large text-on-surface">{C.codeFixed(item.code)}</p>
      )}
      <TextField
        fieldId={id('name')}
        {...(item === null ? {} : { 'data-autofocus': '' })}
        label={C.name}
        required
        value={draft.name}
        maxLength={200}
        readOnly={submit.pending}
        help={texts.nameHelp}
        error={errors.name}
        onChange={(event) => change({ name: event.target.value }, 'name')}
        onBlur={() => blur('name')}
      />
      {kind === 'units' && (
        <>
          <TextField
            fieldId={id('unEce20Code')}
            label={C.unEce20Code}
            autoCapitalize="characters"
            spellCheck={false}
            value={draft.unEce20Code}
            maxLength={3}
            readOnly={submit.pending}
            help={C.unEce20CodeHelp}
            error={errors.unEce20Code}
            onChange={(event) => change({ unEce20Code: event.target.value }, 'unEce20Code')}
            onBlur={() => {
              setDraft((previous) => ({ ...previous, unEce20Code: previous.unEce20Code.trim().toUpperCase() }));
              blur('unEce20Code');
            }}
          />
          <MeasureFields draft={draft} errors={errors} id={id} readOnly={submit.pending} onChange={change} onFactorBlur={() => blur('factor')} />
          <TaxCodesEditor
            rows={draft.taxCodes}
            errors={errors}
            id={id}
            readOnly={submit.pending}
            onChange={changeTaxCode}
            onCodeBlur={blurTaxCode}
            onAdd={() => changeTaxCodes([...draft.taxCodes, { countryCode: draft.taxCodes.some((row) => row.countryCode === tenantCountry) ? '' : tenantCountry, code: '' }])}
            onRemove={(index) => changeTaxCodes(draft.taxCodes.filter((_, position) => position !== index))}
          />
        </>
      )}
    </FormSheet>
  );
}

/** Alta o corrección según `item`. */
export function ServiceCatalogDialog<T extends ServiceCatalogItem>({ item, ...props }: Props<T>) {
  return item === null ? <ServiceCatalogForm {...props} item={null} loaded={null} /> : <EditServiceCatalogDialog {...props} item={item} />;
}

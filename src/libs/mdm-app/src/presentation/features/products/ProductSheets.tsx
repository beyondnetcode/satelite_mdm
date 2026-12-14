import { hasProblemCode, normalizeProductCode, type MdmErrorCode, type Product } from '@mdm/contracts';
import { Checkbox, ErrorSummary, InlineNotice, LoadError, SelectField, TextAreaField, TextField, useSnackbar, type SelectOption } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { logisticsQueries } from '../../../application/logistics-queries.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { serviceQueries } from '../../../application/service-queries.ts';
import { type VesselProductCache } from '../../../application/vessel-product-queries.ts';
import {
  EMPTY_PRODUCT_DRAFT,
  PRODUCT_FIELDS,
  productDraftOf,
  productRequestOf,
  validateProduct,
  type ProductDraft,
  type ProductField,
  type ProductIssues,
} from '../../../domain/vessel-product-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { PRODUCT_FORM_TEXTS as F, productIssueText } from './texts.ts';

type FieldErrors = Partial<Record<ProductField, string>>;
type FieldIds = Readonly<Record<ProductField, string>>;

function messagesOf(issues: ProductIssues): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of PRODUCT_FIELDS) {
    const issue = issues[field];
    if (issue !== undefined) errors[field] = productIssueText(field, issue);
  }
  return errors;
}

function useFieldIds(): FieldIds {
  const base = useId();
  return Object.fromEntries(PRODUCT_FIELDS.map((field) => [field, `${base}-${field}`])) as Record<ProductField, string>;
}

function summaryOf(errors: FieldErrors, ids: FieldIds) {
  return PRODUCT_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: ids[field], message }];
  });
}

/** El campo al que pertenece cada rechazo del servidor (§3.13): se muestra junto a él, sin cerrar ni perder lo escrito. */
const FIELD_OF: ReadonlyArray<readonly [MdmErrorCode, ProductField]> = [
  ['logistics.code_invalid', 'code'],
  ['logistics.code_not_unique', 'code'],
  ['logistics.product.hs_code_invalid', 'hsCode'],
  ['logistics.product.product_types_invalid', 'productTypeCodes'],
  ['logistics.product.product_type_unknown', 'productTypeCodes'],
  ['logistics.product.product_type_inactive', 'productTypeCodes'],
  ['logistics.product.temperature_invalid', 'temperature'],
  ['logistics.product.dangerous_goods_division_unknown', 'dangerousGoodsDivisionCode'],
  ['logistics.product.dangerous_goods_division_inactive', 'dangerousGoodsDivisionCode'],
  ['logistics.product.un_number_invalid', 'unNumber'],
  ['logistics.product.unit_unknown', 'unitOfMeasureCode'],
  ['logistics.product.unit_inactive', 'unitOfMeasureCode'],
  ['logistics.product.weight_invalid', 'averageWeightKg'],
  ['logistics.product.volume_invalid', 'averageVolumeM3'],
];

/** El rechazo del servidor que pertenece a un campo, con su texto; `null` si no es de ninguno. */
export function productFieldRejection(error: unknown): FieldErrors | null {
  const field = FIELD_OF.find(([code]) => hasProblemCode(error, code))?.[1];
  return field === undefined ? null : { [field]: problemSentence(error) };
}

interface CatalogOption {
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
}

/** Lo activo y, siempre, lo ya elegido (aunque se haya desactivado, para no perderlo de vista). */
function offered(items: readonly CatalogOption[], chosen: readonly string[]): readonly CatalogOption[] {
  return items.filter((item) => item.active || chosen.includes(item.code));
}

/** Tipos de producto, unidades e IMO de los selectores del formulario. */
function useProductCatalogs() {
  const gateway = useMdmGateway();
  const types = useQuery(logisticsQueries.productTypes(gateway));
  const units = useQuery(serviceQueries.units(gateway, true));
  const divisions = useQuery(logisticsQueries.dangerousGoodsDivisions(gateway));
  const error = types.error ?? units.error ?? divisions.error;
  return {
    error,
    retry: () => {
      void types.refetch();
      void units.refetch();
      void divisions.refetch();
    },
    types: (types.data?.items ?? []).map((item) => ({ code: item.code, name: item.name, active: item.status === 'Active' })),
    units: (units.data?.items ?? []).map((item) => ({ code: item.code, name: item.name, active: item.isActive })),
    divisions: (divisions.data?.items ?? []).map((item) => ({ code: item.code, name: item.name, active: item.status === 'Active' })),
  };
}

function selectOptions(items: readonly CatalogOption[]): readonly SelectOption[] {
  return items.map((item) => ({ id: item.code, name: `${item.code} · ${item.name}` }));
}

interface FieldsProps {
  readonly draft: ProductDraft;
  readonly errors: FieldErrors;
  readonly ids: FieldIds;
  readonly busy: boolean;
  readonly onChange: (next: ProductDraft, field: ProductField) => void;
}

/** Todo lo editable del producto (PD-02 y PD-04), salvo el código. */
function ProductFields({ draft, errors, ids, busy, onChange }: FieldsProps) {
  const catalogs = useProductCatalogs();
  if (catalogs.error !== null) return <LoadError subject={F.catalogsSubject} error={catalogs.error} onRetry={catalogs.retry} />;
  const types = offered(catalogs.types, draft.productTypeCodes);
  const set = (field: ProductField, patch: Partial<ProductDraft>): void => onChange({ ...draft, ...patch }, field);
  const toggleType = (code: string, checked: boolean): void =>
    set('productTypeCodes', { productTypeCodes: checked ? [...draft.productTypeCodes, code] : draft.productTypeCodes.filter((item) => item !== code) });
  return (
    <>
      <TextField fieldId={ids.name} label={F.name} required value={draft.name} maxLength={200} readOnly={busy} error={errors.name} onChange={(event) => set('name', { name: event.target.value })} />
      <TextAreaField
        fieldId={ids.technicalDescription}
        label={F.description}
        value={draft.technicalDescription}
        maxLength={1000}
        readOnly={busy}
        error={errors.technicalDescription}
        onChange={(event) => set('technicalDescription', { technicalDescription: event.target.value })}
      />
      <TextField
        fieldId={ids.hsCode}
        label={F.hsCode}
        value={draft.hsCode}
        maxLength={13}
        inputMode="numeric"
        autoComplete="off"
        readOnly={busy}
        help={F.hsCodeHelp}
        error={errors.hsCode}
        onChange={(event) => set('hsCode', { hsCode: event.target.value })}
      />
      <fieldset id={ids.productTypeCodes} tabIndex={-1} className="flex flex-col gap-1 outline-none" aria-describedby={`${ids.productTypeCodes}-apoyo`}>
        <legend className="text-body-large">{F.types}</legend>
        <p id={`${ids.productTypeCodes}-apoyo`} className={errors.productTypeCodes === undefined ? 'text-body-small text-on-surface-variant' : 'text-body-small text-error'}>
          {errors.productTypeCodes ?? F.typesHelp}
        </p>
        {types.map((type) => (
          <Checkbox
            key={type.code}
            label={type.active ? `${type.code} · ${type.name}` : `${type.code} · ${type.name} (${F.typesInactive})`}
            checked={draft.productTypeCodes.includes(type.code)}
            readOnly={busy}
            onChange={(checked) => toggleType(type.code, checked)}
          />
        ))}
      </fieldset>
      <SelectField
        fieldId={ids.unitOfMeasureCode}
        label={F.unit}
        value={draft.unitOfMeasureCode}
        options={selectOptions(offered(catalogs.units, [draft.unitOfMeasureCode]))}
        emptyText={F.unitNone}
        disabled={busy}
        error={errors.unitOfMeasureCode}
        onChange={(event) => set('unitOfMeasureCode', { unitOfMeasureCode: event.target.value })}
      />
      <div className="grid gap-3 medium:grid-cols-2">
        <TextField
          fieldId={ids.temperature}
          label={F.temperatureMin}
          value={draft.storageTemperatureMinC}
          maxLength={6}
          inputMode="decimal"
          readOnly={busy}
          error={errors.temperature}
          help={F.temperatureHelp}
          onChange={(event) => set('temperature', { storageTemperatureMinC: event.target.value })}
        />
        <TextField label={F.temperatureMax} value={draft.storageTemperatureMaxC} maxLength={6} inputMode="decimal" readOnly={busy} onChange={(event) => set('temperature', { storageTemperatureMaxC: event.target.value })} />
      </div>
      <SelectField
        fieldId={ids.dangerousGoodsDivisionCode}
        label={F.division}
        value={draft.dangerousGoodsDivisionCode}
        options={selectOptions(offered(catalogs.divisions, [draft.dangerousGoodsDivisionCode]))}
        emptyText={F.divisionNone}
        disabled={busy}
        error={errors.dangerousGoodsDivisionCode}
        onChange={(event) => set('dangerousGoodsDivisionCode', { dangerousGoodsDivisionCode: event.target.value })}
      />
      <TextField
        fieldId={ids.unNumber}
        label={F.unNumber}
        value={draft.unNumber}
        maxLength={4}
        inputMode="numeric"
        autoComplete="off"
        readOnly={busy}
        help={F.unNumberHelp}
        error={errors.unNumber}
        onChange={(event) => set('unNumber', { unNumber: event.target.value.replace(/\D/g, '') })}
      />
      <div className="grid gap-3 medium:grid-cols-2">
        <TextField
          fieldId={ids.averageWeightKg}
          label={F.weight}
          value={draft.averageWeightKg}
          maxLength={12}
          inputMode="decimal"
          readOnly={busy}
          help={F.weightHelp}
          error={errors.averageWeightKg}
          onChange={(event) => set('averageWeightKg', { averageWeightKg: event.target.value })}
        />
        <TextField
          fieldId={ids.averageVolumeM3}
          label={F.volume}
          value={draft.averageVolumeM3}
          maxLength={10}
          inputMode="decimal"
          readOnly={busy}
          help={F.volumeHelp}
          error={errors.averageVolumeM3}
          onChange={(event) => set('averageVolumeM3', { averageVolumeM3: event.target.value })}
        />
      </div>
    </>
  );
}

interface NewProps {
  readonly cache: VesselProductCache;
  readonly onClose: () => void;
  /** Tras crear, la lista busca ese producto por su código. */
  readonly onShow: (code: string) => void;
}

/** «Nuevo producto» (PROP-MDM-009 §9.1; PD-02 con `product.maintain`): el código no se cambia después. */
export function NewProductSheet({ cache, onClose, onShow }: NewProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const ids = useFieldIds();
  const [draft, setDraft] = useState<ProductDraft>(EMPTY_PRODUCT_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const saved = useRef(false);
  const change = (next: ProductDraft, field: ProductField): void => {
    setDraft(next);
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = messagesOf(validateProduct(draft, true));
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = productRequestOf(draft, draft.code);
    const outcome = await attemptWrite(() => gateway.createProduct(request));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.created(request.code) });
      onClose();
      onShow(request.code);
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const rejection = productFieldRejection(outcome.error);
    if (rejection !== null) {
      setErrors(rejection);
      return { kind: 'invalid' };
    }
    logProblem('PD-02', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  const dirty = JSON.stringify(draft) !== JSON.stringify(EMPTY_PRODUCT_DRAFT);
  const summary = summaryOf(errors, ids);
  return (
    <FormSheet
      title={F.newTitle}
      formId={formId}
      submitLabel={F.create}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} context={{ notFoundSubject: 'el producto' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <TextField
        fieldId={ids.code}
        data-autofocus=""
        label={F.code}
        required
        value={draft.code}
        maxLength={30}
        autoComplete="off"
        spellCheck={false}
        readOnly={submit.pending}
        help={F.codeHelp}
        error={errors.code}
        onChange={(event) => change({ ...draft, code: normalizeProductCode(event.target.value) }, 'code')}
      />
      <ProductFields draft={draft} errors={errors} ids={ids} busy={submit.pending} onChange={change} />
    </FormSheet>
  );
}

interface EditProps {
  readonly item: Product;
  readonly cache: VesselProductCache;
  readonly onClose: () => void;
}

/** «Editar» (PROP-MDM-009 §9.1; PD-04 con `If-Match`): todo salvo el código. Ante `412`, «Recargar y revisar». */
export function EditProductSheet({ item, cache, onClose }: EditProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const ids = useFieldIds();
  const initial = productDraftOf(item);
  const [draft, setDraft] = useState<ProductDraft>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [version, setVersion] = useState(item.version);
  const [reloading, setReloading] = useState(false);
  const saved = useRef(false);
  const change = (next: ProductDraft, field: ProductField): void => {
    setDraft(next);
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = messagesOf(validateProduct(draft, false));
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.changeProduct(item.productId, productRequestOf(draft, item.code), version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.saved(item.code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const rejection = productFieldRejection(outcome.error);
    if (rejection !== null) {
      setErrors(rejection);
      return { kind: 'invalid' };
    }
    logProblem('PD-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    setReloading(true);
    const fresh = await cache.reloadProduct(item.productId);
    setReloading(false);
    if (fresh === null) return;
    setVersion(fresh.version);
    submit.dismiss();
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const summary = summaryOf(errors, ids);
  return (
    <FormSheet
      title={F.editTitle(item.code)}
      formId={formId}
      submitLabel={F.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={reloading} conflictText={F.conflict} context={{ notFoundSubject: 'el producto' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <dl>
        <dt className="text-label-medium text-on-surface-variant">{F.code}</dt>
        <dd className="text-body-large" translate="no">
          {item.code}
        </dd>
      </dl>
      <InlineNotice severity="info" title={F.codeFixed} />
      <ProductFields draft={draft} errors={errors} ids={ids} busy={submit.pending} onChange={change} />
    </FormSheet>
  );
}

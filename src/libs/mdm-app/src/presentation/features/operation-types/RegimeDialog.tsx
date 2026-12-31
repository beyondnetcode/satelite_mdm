import { KNOWN_REGIME_AXES, hasProblemCode, normalizeLogisticsCode, problemFrom, type OperationRegime, type OperationType } from '@mdm/contracts';
import { InlineNotice, SelectField } from '@suite/ui';
import { useId, useState } from 'react';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import {
  axisChangeAffects,
  axisOf,
  blockingTypeLabels,
  draftFromOperationRegime,
  emptyOperationRegimeDraft,
  isPendingValidation,
  toOperationRegimeChange,
  toOperationRegimeInput,
  validateOperationRegimeDraft,
  type OperationRegimeDraft,
  type OperationRegimeField,
} from '../../../domain/logistics-catalog.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { problemSentence } from '../../common/problem-text.ts';
import { CATALOG_FORM_TEXTS as F, catalogIssueText } from '../logistics-catalog/catalog-texts.ts';
import { CatalogFormSheet, CodeField, NameField, StatusAndPeriodFields } from '../logistics-catalog/CatalogFormFields.tsx';
import { useCatalogForm } from '../logistics-catalog/use-catalog-form.ts';
import { RegimeTypesList } from './RegimeTypes.tsx';
import { AXIS_LABEL, OPERATION_REGIME_DIALOG_TEXTS as T, OPERATION_REGIME_TEXTS, OPERATION_TOGGLE_TEXTS } from './texts.ts';

const FIELDS: readonly OperationRegimeField[] = ['code', 'countryCode', 'name', 'axis', 'validFrom', 'validTo'];

interface Props {
  /** `null`: alta (RG-02); un régimen: corrección (RG-04). */
  readonly item: OperationRegime | null;
  /** Nombre de cada código del catálogo cargado (activos e inactivos). */
  readonly takenCodes: ReadonlyMap<string, string>;
  /** Tipos de operación cargados: cambiar el eje de un régimen en uso pide confirmación (SU-CEX-07). */
  readonly operationTypes: readonly OperationType[];
  readonly cache: LogisticsCache;
  /** `logistics.approve`: encender «Activo» en un sembrado pendiente es validarlo (D-1062). */
  readonly canValidate: boolean;
  readonly onCreated: (code: string) => void;
  readonly onClose: () => void;
}

/** Rechazos propios del régimen que van a un campo (RC-07): el país desconocido en «País» y el periodo al revés. */
function rejectionErrors(error: unknown): Partial<Record<OperationRegimeField, string>> | null {
  if (hasProblemCode(error, 'logistics.country_unknown')) return { countryCode: problemSentence(error) };
  if (hasProblemCode(error, 'validation.valid_to_before_valid_from')) return { validTo: catalogIssueText('validTo', { kind: 'before' }) };
  return null;
}

/** RG-06 desde el interruptor (D-1062): qué tipos activos desactivar primero; `null` si el rechazo es otro. */
function explainHasActiveTypes(error: unknown, regime: { readonly name: string; readonly code: string; readonly types: readonly OperationType[] }): string | null {
  if (!hasProblemCode(error, 'logistics.regime_has_active_types')) return null;
  const labels = blockingTypeLabels(problemFrom(error)?.activeTypes, regime.types, regime.code);
  if (labels.length === 0) return `${OPERATION_TOGGLE_TEXTS.regimeInUseUnknown(regime.name)} ${OPERATION_TOGGLE_TEXTS.regimeInUseHint}`;
  return `${OPERATION_TOGGLE_TEXTS.regimeInUse(regime.name, labels.length)} ${OPERATION_TOGGLE_TEXTS.regimeHasActiveTypesHint(labels)}`;
}

/** Opciones de «Eje»: los conocidos y, si el régimen trae uno que la interfaz no conoce, ese tal cual. */
function axisOptions(current: string) {
  const known = KNOWN_REGIME_AXES.map((axis) => ({ id: axis, name: AXIS_LABEL[axis] }));
  return current === '' || axisOf(current) !== 'other' ? known : [{ id: current, name: `${AXIS_LABEL.other} (${current})` }, ...known];
}

/** En la corrección, el país y los tipos que usan el régimen, como texto: el país ya no cambia. */
function FixedRegimeFacts({ item, types }: { readonly item: OperationRegime; readonly types: readonly OperationType[] }) {
  const countryName = useCountryName();
  const headingId = useId();
  return (
    <>
      <p className="text-body-large text-on-surface">{T.countryFixed(countryName(item.countryCode))}</p>
      <section aria-labelledby={headingId} className="flex flex-col gap-1">
        <h3 id={headingId} className="text-title-small text-on-surface-variant">
          {OPERATION_REGIME_TEXTS.typesOf}
        </h3>
        <RegimeTypesList regime={item} types={types} />
      </section>
    </>
  );
}

/**
 * D-CEX-02 «Nuevo o editar régimen» (US-CEX-005): código y país solo en el alta (después son texto), nombre, eje, el
 * interruptor «Activo» y el periodo opcional (D-1062), como en D-CEX-01. Cambiar el eje de un régimen que usan tipos de
 * operación activos pide confirmación con su número (SU-CEX-07). `412` con «Recargar y revisar»; `409` y `422` en su
 * campo; `403` sin cerrar.
 */
export function RegimeDialog({ item, takenCodes, operationTypes, cache, canValidate, onCreated, onClose }: Props) {
  const gateway = useMdmGateway();
  const tenantCountry = useTenantCountry();
  const [confirmingAxis, setConfirmingAxis] = useState(false);
  const form = useCatalogForm<OperationRegime, OperationRegimeDraft, OperationRegimeField>({
    item,
    initial: () => (item === null ? emptyOperationRegimeDraft(tenantCountry) : draftFromOperationRegime(item)),
    canValidate,
    fields: FIELDS,
    validate: (draft) => validateOperationRegimeDraft(draft, { creating: item === null, takenCodes: [...takenCodes.keys()] }),
    message: (field, issue, draft) => {
      const owner = takenCodes.get(normalizeLogisticsCode(draft.code));
      return issue.kind === 'taken' && owner !== undefined ? F.codeTaken(owner) : catalogIssueText(field, issue);
    },
    // SU-CEX-07: el primer envío muestra el efecto; el segundo, con el aviso a la vista, guarda.
    holdBeforeWrite: (draft) => {
      if (confirmingAxis || axisChangeAffects(item, draft, operationTypes) === 0) return false;
      setConfirmingAxis(true);
      return true;
    },
    save: (draft, version, requested) =>
      version === null || item === null
        ? gateway.createOperationRegime({ ...toOperationRegimeInput(draft), ...requested })
        : gateway.changeOperationRegime(item.code, { ...toOperationRegimeChange({ ...draft, code: item.code }), ...requested }, version),
    explainStatus: (error, draft) => explainHasActiveTypes(error, { name: draft.name.trim(), code: normalizeLogisticsCode(draft.code), types: operationTypes }),
    rejection: rejectionErrors,
    operations: { create: 'RG-02', change: 'RG-04' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadOperationRegime(item.code)),
    fromItem: draftFromOperationRegime,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });
  const { draft, errors } = form;
  const affected = axisChangeAffects(item, draft, operationTypes);
  const axisNotice = confirmingAxis && affected > 0 && (
    <InlineNotice severity="warning" announce title={T.axisTitle}>
      {T.axisBody(affected)}
    </InlineNotice>
  );

  return (
    <CatalogFormSheet
      form={form}
      title={item === null ? T.createTitle : T.editTitle(item.name)}
      conflictText={T.conflict}
      notFoundSubject={T.notFoundSubject}
      onClose={onClose}
      {...(axisNotice === false ? {} : { submitLabel: F.confirmSave, notice: axisNotice })}
    >
      <p className="text-body-medium text-on-surface-variant">{T.help}</p>
      {item !== null && isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      <CodeField form={form} item={item} />
      {item === null ? (
        <CountrySelect
          fieldId={form.id('countryCode')}
          label={T.country}
          required
          value={draft.countryCode}
          readOnly={form.submit.pending}
          help={T.countryHelp}
          error={errors.countryCode}
          onChange={(value) => form.change({ countryCode: value }, 'countryCode')}
        />
      ) : (
        <FixedRegimeFacts item={item} types={operationTypes} />
      )}
      <NameField form={form} item={item} />
      <SelectField
        fieldId={form.id('axis')}
        label={T.axis}
        required
        options={axisOptions(draft.axis)}
        emptyText={T.axisEmpty}
        value={draft.axis}
        help={T.axisHelp}
        error={errors.axis}
        onChange={(event) => {
          form.change({ axis: event.target.value }, 'axis');
          setConfirmingAxis(false);
        }}
        onBlur={() => form.blur('axis')}
      />
      <StatusAndPeriodFields form={form} />
    </CatalogFormSheet>
  );
}

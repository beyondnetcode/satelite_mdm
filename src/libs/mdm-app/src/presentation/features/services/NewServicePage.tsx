import { normalizeServiceCode } from '@mdm/contracts';
import { Button, Checkbox, ErrorSummary, InlineNotice, LoadError, LoadingBar, SelectField, TextField, useDocumentTitle, useSnackbar, useWindowSizeClass } from '@suite/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { attemptWrite } from '../../../application/party-writes.ts';
import { servicesKey, useServiceGateway } from '../../../application/service-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import {
  emptyServiceDraft,
  isServiceDraftTouched,
  toCreateRequest,
  validateServiceDraft,
  type ServiceDraft,
  type ServiceField,
  type TreatmentDraft,
  type TreatmentField,
} from '../../../domain/service-form.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { logProblem } from '../../common/problem-text.ts';
import { MDM_TITLE_SUFFIX, SERVICES_PATH, servicePath } from '../../mdm-roots.ts';
import { DescriptiveFields, TreatmentFields, supplierRoleOptions } from './ServiceFields.tsx';
import { serviceProblemField } from './service-problems.ts';
import { ServiceWriteNotice } from './ServiceWriteNotice.tsx';
import { DETAIL_TEXTS, FORM_TEXTS as T, USAGE_LABEL, issueText } from './texts.ts';
import { useServiceCatalogs, type ServiceCatalogs } from './use-service-catalogs.ts';

type Errors = Partial<Readonly<Record<ServiceField, string>>>;

/** Orden de los campos en pantalla: el del resumen de errores. */
const FIELD_ORDER: readonly ServiceField[] = [
  'code',
  'name',
  'invoiceDescription',
  'categoryCode',
  'unitOfMeasureCode',
  'additionalDataProfileCode',
  'isIntegratedLogisticsService',
  'validFrom',
  'validTo',
  'usages',
  'supplierRoleTypeCode',
  'saleTax.taxAffectationTypeCode',
  'saleTax.validFrom',
  'purchaseTax.taxAffectationTypeCode',
  'purchaseTax.validFrom',
];

function TaxGroup({
  kind,
  draft,
  errors,
  idOf,
  onChange,
  catalogs,
  readOnly,
}: {
  readonly kind: 'saleTax' | 'purchaseTax';
  readonly draft: TreatmentDraft;
  readonly errors: Errors;
  readonly idOf: (field: ServiceField) => string;
  readonly onChange: (change: Partial<TreatmentDraft>) => void;
  readonly catalogs: ServiceCatalogs;
  readonly readOnly: boolean;
}) {
  const field = (name: TreatmentField): ServiceField => `${kind}.${name}`;
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="pb-2 text-title-small">{T.taxFor(USAGE_LABEL[kind === 'saleTax' ? 'SALE' : 'PURCHASE'])}</legend>
      <TreatmentFields
        draft={draft}
        errors={{ taxAffectationTypeCode: errors[field('taxAffectationTypeCode')], validFrom: errors[field('validFrom')] }}
        idOf={(name) => idOf(field(name))}
        onChange={onChange}
        catalogs={catalogs}
        required={false}
        readOnly={readOnly}
      />
    </fieldset>
  );
}

/** «Guardar borrador»: el único botón relleno de la vista, con progreso mientras se envía y sin perder el foco. */
function SaveButton({ pending, ready }: { readonly pending: boolean; readonly ready: boolean }) {
  return (
    <Button type="submit" variant="filled" pending={pending} aria-disabled={!ready ? true : undefined}>
      {pending ? T.saving : T.save}
    </Button>
  );
}

function ServiceForm({ catalogs }: { readonly catalogs: ServiceCatalogs }) {
  const { gateway, role } = useServiceGateway();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const navigate = useNavigate();
  const compact = useWindowSizeClass() === 'compact';
  const formId = useId();
  const tenantCountry = useTenantCountry();
  const [initial] = useState<ServiceDraft>(() => emptyServiceDraft(tenantCountry));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const saved = useRef(false);
  const idOf = (field: ServiceField) => `${formId}-${field.replace('.', '-')}`;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current || !catalogs.ready) return { kind: 'idle' };
    const found: Errors = Object.fromEntries(validateServiceDraft(draft).map(({ field, issue }) => [field, issueText(field, issue)]));
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = toCreateRequest(draft);
    const outcome = await attemptWrite(() => gateway.createService(request));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await queryClient.invalidateQueries({ queryKey: servicesKey(role) });
      snackbar.show({ text: T.saved });
      await navigate(servicePath(outcome.value.id));
      return { kind: 'idle' };
    }
    const error = outcome.kind === 'rejected' ? outcome.error : null;
    // Los `422` y `409` con campo se pintan en su campo (p. ej. `service.code_not_unique` en Código).
    const located = serviceProblemField(error);
    if (located !== null) {
      setErrors({ [located.field]: located.message });
      return { kind: 'invalid' };
    }
    logProblem('S-02', error);
    return { kind: 'failed', error };
  });

  function change(next: Partial<ServiceDraft>, field: ServiceField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  /** Se quitan los avisos de todo lo que cambia: con el país se vacían también la afectación y la detracción. */
  function changeTax(kind: 'saleTax' | 'purchaseTax', next: Partial<TreatmentDraft>): void {
    setDraft((previous) => ({ ...previous, [kind]: { ...previous[kind], ...next } }));
    setErrors((previous) => ({ ...previous, ...Object.fromEntries(Object.keys(next).map((name) => [`${kind}.${name}`, undefined])) }));
  }

  const summary = FIELD_ORDER.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: field === 'usages' ? idOf('usages') : idOf(field), message }];
  });
  const readOnly = submit.pending;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        if (catalogs.ready) submit.submit(event);
        else event.preventDefault();
      }}
      className={compact ? 'flex max-w-210 flex-col gap-6 pb-24' : 'flex max-w-210 flex-col gap-6 expanded:max-w-none'}
    >
      <ServiceWriteNotice state={submit.state} />
      <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
      <div className="grid gap-6 expanded:grid-cols-2">
        <fieldset className="flex flex-col gap-4">
          <legend className="pb-2 text-title-medium">{T.dataLegend}</legend>
          <TextField
            fieldId={idOf('code')}
            label={T.code}
            required
            maxLength={20}
            help={T.codeHelp}
            value={draft.code}
            error={errors.code}
            readOnly={readOnly}
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(event) => change({ code: event.target.value }, 'code')}
            onBlur={() => {
              if (draft.code.trim() !== '') setDraft((previous) => ({ ...previous, code: normalizeServiceCode(previous.code) }));
            }}
          />
          <DescriptiveFields
            draft={draft}
            errors={errors}
            idOf={idOf}
            onChange={(next, field) => change(next, field)}
            catalogs={catalogs}
            locked={false}
            integratedLocked={false}
            readOnly={readOnly}
          />
        </fieldset>
        <div className="flex flex-col gap-6">
          <fieldset className="flex flex-col gap-1" aria-describedby={errors.usages === undefined ? undefined : `${idOf('usages')}-error`}>
            <legend className="pb-2 text-title-medium">{T.usagesLegend}</legend>
            <Checkbox fieldId={idOf('usages')} label={T.sale} checked={draft.sale} readOnly={readOnly} onChange={(sale) => change({ sale }, 'usages')} />
            <Checkbox label={T.purchase} checked={draft.purchase} readOnly={readOnly} onChange={(purchase) => change({ purchase }, 'usages')} />
            {errors.usages !== undefined && (
              <p id={`${idOf('usages')}-error`} className="text-body-small text-error">
                {errors.usages}
              </p>
            )}
            {draft.purchase && (
              <SelectField
                fieldId={idOf('supplierRoleTypeCode')}
                label={T.supplierRole}
                help={T.supplierRoleHelp}
                emptyText={T.anySupplier}
                options={supplierRoleOptions(catalogs)}
                value={draft.supplierRoleTypeCode}
                error={errors.supplierRoleTypeCode}
                disabled={readOnly}
                className="pt-2"
                onChange={(event) => change({ supplierRoleTypeCode: event.target.value }, 'supplierRoleTypeCode')}
              />
            )}
          </fieldset>
          {(draft.sale || draft.purchase) && (
            <fieldset className="flex flex-col gap-4">
              <legend className="pb-1 text-title-medium">{T.taxLegend}</legend>
              <p className="text-body-medium text-on-surface-variant">{T.taxHelp}</p>
              {draft.sale && <TaxGroup kind="saleTax" draft={draft.saleTax} errors={errors} idOf={idOf} onChange={(next) => changeTax('saleTax', next)} catalogs={catalogs} readOnly={readOnly} />}
              {draft.purchase && (
                <TaxGroup kind="purchaseTax" draft={draft.purchaseTax} errors={errors} idOf={idOf} onChange={(next) => changeTax('purchaseTax', next)} catalogs={catalogs} readOnly={readOnly} />
              )}
            </fieldset>
          )}
        </div>
      </div>
      <div
        className={
          compact
            ? 'fixed inset-x-0 bottom-0 z-20 flex h-20 items-center justify-end gap-2 bg-surface-container px-4'
            : 'flex justify-end gap-2 border-t border-outline-variant pt-4'
        }
      >
        <Button onClick={() => (isServiceDraftTouched(initial, draft) ? setConfirmingCancel(true) : void navigate(SERVICES_PATH))}>{T.cancel}</Button>
        <SaveButton pending={submit.pending} ready={catalogs.ready} />
      </div>
      {confirmingCancel && (
        <ConfirmDialog
          title={T.discardTitle}
          confirmLabel={T.discard}
          tone="danger"
          pending={false}
          onSubmit={(event) => {
            event.preventDefault();
            void navigate(SERVICES_PATH);
          }}
          onCancel={() => setConfirmingCancel(false)}
        >
          <p>{T.discardBody}</p>
        </ConfirmDialog>
      )}
    </form>
  );
}

/**
 * P-SRV-03 «Nuevo servicio» (UI-MDM-003 §4): página completa con datos, usos y tributación opcional por uso. Guarda
 * un borrador (S-02) y lleva a su ficha. Sin `service.maintain` no se ofrece; si se llega por dirección, se explica
 * (el servidor respondería `403`).
 */
export function NewServicePage() {
  useDocumentTitle(T.newTitle, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const catalogs = useServiceCatalogs();
  return (
    <div className="flex flex-col gap-6 py-2">
      <BackLink to={SERVICES_PATH}>{DETAIL_TEXTS.back}</BackLink>
      <h1 className="text-headline-small">{T.newTitle}</h1>
      {!session.can('service.maintain') ? (
        <InlineNotice severity="neutral" title={T.noPermission}>
          Pide el permiso a tu responsable.
        </InlineNotice>
      ) : (
        <>
          {!catalogs.ready && catalogs.error === null && <LoadingBar subject={T.catalogsLoading} />}
          {catalogs.error !== null && <LoadError subject={T.catalogsLoading} error={catalogs.error} onRetry={catalogs.retry} />}
          <ServiceForm catalogs={catalogs} />
        </>
      )}
    </div>
  );
}

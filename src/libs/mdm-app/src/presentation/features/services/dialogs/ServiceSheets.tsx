import { USAGE_KINDS, findExternalSystem, type ExternalSystem, type Service, type ServiceUsage, type UsageKind } from '@mdm/contracts';
import { InlineNotice, LoadError, LoadingBar, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type ReactNode } from 'react';
import { mdmQueries } from '../../../../application/queries.ts';
import type { ServiceCache } from '../../../../application/service-queries.ts';
import { useServiceGateway } from '../../../../application/service-queries.ts';
import { useMdmSession } from '../../../../application/session-context.ts';
import { useTenantCountry } from '../../../../application/tenant-region.ts';
import { limaToday } from '../../../../domain/field-rules.ts';
import {
  descriptiveDraftOf,
  emptyTreatment,
  toTreatmentInput,
  toUpdateRequest,
  validateDescriptive,
  validateTreatment,
  type DescriptiveDraft,
  type TreatmentDraft,
  type TreatmentField,
} from '../../../../domain/service-form.ts';
import {
  CHOICE_FIELDS,
  EXTERNAL_KEY_MAX,
  REFERENCE_TEXT_FIELDS,
  emptyReferenceDraft,
  initialChoice,
  instanceOf,
  selectableSystems,
  validateReferenceDraft,
  type ExternalKeyChoice,
} from '../../../../domain/reference-form.ts';
import { EXTERNAL_KEY_TEXTS as K } from '../../../common/external-key-texts.ts';
import { ExternalKeyFields } from '../../../common/ExternalKeyFields.tsx';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { logProblem } from '../../../common/problem-text.ts';
import { serviceProblemField } from '../service-problems.ts';
import { DescriptiveFields, TreatmentFields, supplierRoleOptions } from '../ServiceFields.tsx';
import { ServiceWriteNotice } from '../ServiceWriteNotice.tsx';
import { DIALOG_TEXTS as D, FORM_TEXTS as F, USAGE_LABEL, issueText } from '../texts.ts';
import type { ServiceCatalogs } from '../use-service-catalogs.ts';
import { RequirementsList } from './RequirementsList.tsx';

interface SheetBase {
  readonly service: Service;
  readonly cache: ServiceCache;
  readonly catalogs: ServiceCatalogs;
  readonly onClose: () => void;
}

/** Envío común de las hojas: valida, escribe con la versión de la ficha, pinta en campo lo que tiene campo. */
function useSheetSubmit(options: {
  readonly operation: string;
  readonly validate: () => Record<string, string>;
  readonly write: () => Promise<unknown>;
  readonly success: string;
  readonly cache: ServiceCache;
  readonly onClose: () => void;
  readonly setErrors: (errors: Record<string, string>) => void;
}) {
  const snackbar = useSnackbar();
  const saved = useRef(false);
  return useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = options.validate();
    options.setErrors(found);
    const [first] = Object.keys(found);
    if (first !== undefined) return { kind: 'invalid' };
    const outcome = await options.cache.write(options.write);
    if (outcome.kind === 'saved') {
      saved.current = true;
      snackbar.show({ text: options.success });
      options.onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const located = serviceProblemField(outcome.error);
    if (located !== null) {
      options.setErrors({ [located.field]: located.message });
      return { kind: 'invalid' };
    }
    logProblem(options.operation, outcome.error);
    return { kind: 'failed', error: outcome.error };
  });
}

function Notices({ state, cache, children }: { readonly state: ReturnType<typeof useSubmitAction>['state']; readonly cache: ServiceCache; readonly children?: ReactNode }) {
  return (
    <>
      <ServiceWriteNotice state={state} onReload={() => void cache.refresh()} detail={(error) => <RequirementsList error={error} />} />
      {children}
    </>
  );
}

/**
 * Editar los datos (S-04): los ocho campos; tras activar, unidad e inicio fijos, y «servicio integral logístico» solo
 * lo cambia quien aprueba servicios (PROPUESTA heredada del paquete; el servidor decide y responde `403` igualmente).
 */
export function EditServiceSheet({ service, cache, catalogs, onClose }: SheetBase) {
  const { gateway } = useServiceGateway();
  const session = useMdmSession();
  const formId = useId();
  const [initial] = useState(() => descriptiveDraftOf(service));
  const [draft, setDraft] = useState<DescriptiveDraft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = useSheetSubmit({
    operation: 'S-04',
    validate: () => Object.fromEntries(validateDescriptive(draft).map(({ field, issue }) => [field, issueText(field, issue)])),
    write: () => gateway.updateService(service.id, toUpdateRequest(draft), service.version),
    success: F.updated(service.code),
    cache,
    onClose,
    setErrors,
  });
  return (
    <FormSheet
      title={F.editTitle(service.code)}
      formId={formId}
      submitLabel="Guardar"
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={!catalogs.ready}
      dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
      onClose={onClose}
      notices={<Notices state={submit.state} cache={cache} />}
    >
      <DescriptiveFields
        draft={draft}
        errors={errors}
        idOf={(field) => `${formId}-${field}`}
        onChange={(change, field) => {
          setDraft((previous) => ({ ...previous, ...change }));
          setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== field)));
        }}
        catalogs={catalogs}
        locked={service.firstActivatedAt !== null}
        integratedLocked={service.firstActivatedAt !== null && !session.can('service.approve')}
        readOnly={submit.pending}
      />
    </FormSheet>
  );
}

function treatmentErrors(errors: Readonly<Record<string, string | undefined>>): Partial<Record<TreatmentField, string | undefined>> {
  return { taxAffectationTypeCode: errors.taxAffectationTypeCode, validFrom: errors.validFrom };
}

/** Añadir un tratamiento (S-18): país, afectación, detracción opcional y «desde». */
export function AddTreatmentSheet({ service, usage, cache, catalogs, onClose }: SheetBase & { readonly usage: ServiceUsage }) {
  const { gateway } = useServiceGateway();
  const formId = useId();
  const tenantCountry = useTenantCountry();
  const [draft, setDraft] = useState<TreatmentDraft>(() => emptyTreatment(tenantCountry, limaToday()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = useSheetSubmit({
    operation: 'S-18',
    validate: () => Object.fromEntries(validateTreatment(draft, (name) => name, true).map(({ field, issue }) => [field, issueText(field, issue)])),
    write: () => gateway.addServiceTaxTreatment(service.id, usage.kind, toTreatmentInput(draft, null), service.version),
    success: D.treatmentAdded,
    cache,
    onClose,
    setErrors,
  });
  return (
    <FormSheet
      title={D.addTreatmentTitle(USAGE_LABEL[usage.kind])}
      formId={formId}
      submitLabel={D.addTreatmentConfirm}
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={!catalogs.ready}
      dirty={draft.taxAffectationTypeCode !== '' || draft.detractionCode !== ''}
      onClose={onClose}
      notices={<Notices state={submit.state} cache={cache} />}
    >
      <TreatmentFields
        draft={draft}
        errors={treatmentErrors(errors)}
        idOf={(field) => `${formId}-${field}`}
        onChange={(change) => setDraft((previous) => ({ ...previous, ...change }))}
        catalogs={catalogs}
        required
        readOnly={submit.pending}
      />
    </FormSheet>
  );
}

/** Añadir el uso que falta (S-13); en un servicio activo, con su tratamiento. */
export function AddUsageSheet({ service, cache, catalogs, onClose }: SheetBase) {
  const { gateway } = useServiceGateway();
  const formId = useId();
  const kind: UsageKind = USAGE_KINDS.find((item) => !service.usages.some((usage) => usage.kind === item)) ?? 'PURCHASE';
  const live = service.status === 'Active' || service.status === 'Blocked';
  const [supplierRole, setSupplierRole] = useState('');
  const tenantCountry = useTenantCountry();
  const [draft, setDraft] = useState<TreatmentDraft>(() => emptyTreatment(tenantCountry, live ? limaToday() : ''));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = useSheetSubmit({
    operation: 'S-13',
    validate: () => Object.fromEntries(validateTreatment(draft, (name) => name, live).map(({ field, issue }) => [field, issueText(field, issue)])),
    write: () =>
      gateway.addServiceUsage(
        service.id,
        {
          kind,
          requiredSupplierRoleTypeCode: kind === 'PURCHASE' && supplierRole !== '' ? supplierRole : null,
          taxTreatments: draft.taxAffectationTypeCode === '' ? [] : [toTreatmentInput(draft, service.validFrom)],
        },
        service.version,
      ),
    success: D.usageAdded(USAGE_LABEL[kind]),
    cache,
    onClose,
    setErrors,
  });
  return (
    <FormSheet
      title={`${D.addUsageTitle}: ${USAGE_LABEL[kind]}`}
      formId={formId}
      submitLabel={D.addUsageConfirm}
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={!catalogs.ready}
      dirty={draft.taxAffectationTypeCode !== '' || supplierRole !== ''}
      onClose={onClose}
      notices={<Notices state={submit.state} cache={cache}>{live && <InlineNotice severity="info">{D.addUsageActiveHelp}</InlineNotice>}</Notices>}
    >
      {kind === 'PURCHASE' && (
        <SelectField
          label={F.supplierRole}
          help={F.supplierRoleHelp}
          emptyText={F.anySupplier}
          options={supplierRoleOptions(catalogs)}
          value={supplierRole}
          onChange={(event) => setSupplierRole(event.target.value)}
        />
      )}
      <TreatmentFields
        draft={draft}
        errors={treatmentErrors(errors)}
        idOf={(field) => `${formId}-${field}`}
        onChange={(change) => setDraft((previous) => ({ ...previous, ...change }))}
        catalogs={catalogs}
        required={live}
        readOnly={submit.pending}
      />
    </FormSheet>
  );
}

/** Tipo de rol exigido al proveedor (S-14); vacío lo quita. */
export function SupplierRoleSheet({ service, usage, cache, catalogs, onClose }: SheetBase & { readonly usage: ServiceUsage }) {
  const { gateway } = useServiceGateway();
  const formId = useId();
  const initial = usage.requiredSupplierRoleTypeCode ?? '';
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = useSheetSubmit({
    operation: 'S-14',
    validate: () => ({}),
    write: () => gateway.updateServiceUsage(service.id, usage.kind, { requiredSupplierRoleTypeCode: value === '' ? null : value }, service.version),
    success: D.supplierRoleSaved,
    cache,
    onClose,
    setErrors,
  });
  return (
    <FormSheet
      title={D.supplierRoleTitle}
      formId={formId}
      submitLabel={D.supplierRoleConfirm}
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={!catalogs.ready}
      dirty={value !== initial}
      onClose={onClose}
      notices={<Notices state={submit.state} cache={cache} />}
    >
      <SelectField
        fieldId={`${formId}-supplierRoleTypeCode`}
        label={F.supplierRole}
        help={F.supplierRoleHelp}
        emptyText={F.anySupplier}
        options={supplierRoleOptions(catalogs)}
        value={value}
        error={errors.supplierRoleTypeCode}
        onChange={(event) => setValue(event.target.value)}
      />
    </FormSheet>
  );
}

/** Los tres datos del catálogo y la clave del servicio (el objeto lo fija la ruta). */
type ChoiceDraft = ExternalKeyChoice & { readonly externalKey: string };

/** Vincular con el ERP (S-23): crea otro agregado, sin `If-Match`. Carga el catálogo antes de abrir el formulario. */
export function LinkReferenceSheet({ service, cache, onClose }: Omit<SheetBase, 'catalogs'>) {
  const { gateway } = useServiceGateway();
  const catalog = useQuery(mdmQueries.externalSystems(gateway));
  if (catalog.data !== undefined) return <LinkReferenceForm service={service} systems={catalog.data.items} cache={cache} onClose={onClose} />;
  return (
    <FormSheet title={D.linkTitle} formId="vincular-servicio-carga" submitLabel={D.linkConfirm} onSubmit={(event) => event.preventDefault()} pending={false} disabled dirty={false} onClose={onClose}>
      {catalog.isError ? <LoadError subject={K.loading} error={catalog.error} onRetry={() => void catalog.refetch()} /> : <LoadingBar subject={K.loading} />}
    </FormSheet>
  );
}

/**
 * Sistema → Instancia (solo si el sistema las declara) → Tipo de objeto, del catálogo de sistemas externos y con la
 * misma regla que la organización (§3.7, G-564); la clave sigue siendo texto libre.
 */
function LinkReferenceForm({ service, systems, cache, onClose }: Omit<SheetBase, 'catalogs'> & { readonly systems: readonly ExternalSystem[] }) {
  const { gateway } = useServiceGateway();
  const formId = useId();
  const [initial] = useState<ChoiceDraft>(() => ({ ...initialChoice(systems, 'SERVICE'), externalKey: '' }));
  const [draft, setDraft] = useState<ChoiceDraft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Textos neutros (G-763): el nombre del sistema elegido; «el sistema externo» mientras no haya uno.
  const systemName = findExternalSystem(systems, draft.systemCode)?.name ?? D.externalSystemFallback;
  const submit = useSheetSubmit({
    operation: 'S-23',
    validate: () => {
      const issues = validateReferenceDraft({ ...emptyReferenceDraft(), ...draft }, systems);
      return Object.fromEntries(
        REFERENCE_TEXT_FIELDS.flatMap((field) => {
          const issue = issues[field];
          return issue === undefined ? [] : [[field, field === 'externalKey' ? D.requiredKey : K.required[field]]];
        }),
      );
    },
    write: () =>
      gateway.linkServiceExternalReference(service.id, {
        systemCode: draft.systemCode,
        systemInstance: instanceOf(draft),
        externalObjectType: draft.externalObjectType,
        externalKey: draft.externalKey.trim(),
      }),
    success: D.linked(systemName),
    cache,
    onClose,
    setErrors,
  });
  const noSystems = selectableSystems(systems).length === 0;
  return (
    <FormSheet
      title={D.linkTitle}
      formId={formId}
      submitLabel={D.linkConfirm}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
      onClose={onClose}
      notices={<Notices state={submit.state} cache={cache}>{noSystems && <InlineNotice severity="warning" title={K.noSystems} />}</Notices>}
    >
      <ExternalKeyFields
        systems={systems}
        target="SERVICE"
        choice={draft}
        errors={errors}
        readOnly={submit.pending}
        idPrefix={formId}
        initialFocus
        onChange={(next, field) => {
          setDraft((previous) => ({ ...previous, ...next }));
          const cleared = field === 'systemCode' ? CHOICE_FIELDS : [field];
          setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => !cleared.some((name) => name === key))));
        }}
      />
      <TextField
        fieldId={`${formId}-externalKey`}
        label={D.externalKey(systemName)}
        required
        maxLength={EXTERNAL_KEY_MAX}
        value={draft.externalKey}
        error={errors.externalKey}
        spellCheck={false}
        readOnly={submit.pending}
        onChange={(event) => {
          setDraft((previous) => ({ ...previous, externalKey: event.target.value }));
          setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== 'externalKey')));
        }}
      />
    </FormSheet>
  );
}

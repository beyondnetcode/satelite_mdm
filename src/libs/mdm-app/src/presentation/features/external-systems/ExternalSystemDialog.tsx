import { hasProblemCode, normalizeExternalSystemCode, type ExternalSystem, type SystemOrigin } from '@mdm/contracts';
import { Checkbox, InlineNotice, RadioGroup, useSnackbar } from '@suite/ui';
import { useLoadedExternalSystem, type ExternalSystemCache } from '../../../application/external-system-writes.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import {
  draftFromExternalSystem,
  emptyExternalSystemDraft,
  isExternalSystemDraftDirty,
  toCreateExternalSystemRequest,
  toExternalSystemInput,
  validateExternalSystemDraft,
  type ExternalSystemDraft,
} from '../../../domain/external-system-form.ts';
import { CatalogDialogSheet } from '../../common/dialogs/CatalogDialogSheet.tsx';
import { CatalogCodeField, CatalogDescriptionField, CatalogNameField } from '../../common/dialogs/CatalogFields.tsx';
import { useCatalogSave } from '../../common/dialogs/use-catalog-save.ts';
import { useDraftForm } from '../../common/dialogs/use-draft-form.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { EntryListEditor } from './EntryListEditor.tsx';
import { EXTERNAL_SYSTEM_DIALOG_TEXTS as T, ORIGIN_LABELS, externalSystemFieldMessage } from './texts.ts';

type Errors = Readonly<Record<string, string>>;


/** Error del servidor → campo (UX-MDM-001 §6.1, «Dónde»); `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown): Errors | null {
  if (hasProblemCode(error, 'external_system.code_duplicate') || hasProblemCode(error, 'external_system.code_invalid')) return { code: problemSentence(error) };
  // PROP-MDM-001 O-2: «De la suite» solo con una sigla de la suite; la procedencia de la suite no cambia.
  if (hasProblemCode(error, 'external_system.internal_code_unknown')) return { origin: problemSentence(error) };
  if (hasProblemCode(error, 'external_system.object_type_required')) return { objectTypes: problemSentence(error) };
  const invalid = serverFieldIssue(error);
  if (invalid === null) return null;
  if (invalid.field !== 'name' && invalid.field !== 'description') return null;
  return { [invalid.field]: externalSystemFieldMessage(invalid.field, invalid.issue.kind === 'too_long' ? { kind: 'too_long' } : { kind: 'required' }) };
}

interface Props {
  /** `null`: alta (C-10); un sistema: edición (C-11). */
  readonly system: ExternalSystem | null;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly cache: ExternalSystemCache;
  readonly onClose: () => void;
}

/** Alta: sin versión (C-10 crea el agregado). */
function CreateExternalSystemDialog(props: Omit<Props, 'system'>) {
  return <ExternalSystemForm {...props} system={null} version={null} />;
}

/** Edición: con la versión del sistema con la que se abrió (C-11 exige `If-Match`). */
function EditExternalSystemDialog({ system, ...props }: Omit<Props, 'system'> & { readonly system: ExternalSystem }) {
  const loaded = useLoadedExternalSystem(system, props.cache);
  return <ExternalSystemForm {...props} system={system} version={loaded} />;
}

interface FormProps extends Props {
  readonly version: ReturnType<typeof useLoadedExternalSystem> | null;
}

/**
 * Formulario de alta o edición de un sistema externo (P-MDM-05, G-564): código solo en el alta (se normaliza al salir
 * del campo y después es inmutable), nombre, descripción y las listas de instancias y de tipos de objeto. La edición agrega
 * y renombra; lo que ya existe no se quita, se desactiva. `412` con D-MDM-14; `409` y `422` en su campo.
 *
 * «Admite referencias externas» vuelve a mostrarse (D-107, G-751): sin ella ningún sistema puede dar códigos a los sitios. Los
 * tipos de objeto salen al marcarla, y también si el sistema ya los tenía, porque C-11 no deja quitarlos.
 */
function ExternalSystemForm({ system, takenCodes, cache, onClose, version }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const creating = system === null;
  const rules = { creating, takenCodes, active: system?.isActive ?? true };
  const form = useDraftForm<ExternalSystemDraft, string>({
    initial: () => (system === null ? emptyExternalSystemDraft() : draftFromExternalSystem(system)),
    validate: (source) =>
      Object.fromEntries(
        Object.entries(validateExternalSystemDraft(source, rules))
          .map(([key, issue]) => [key, externalSystemFieldMessage(key, issue)]),
      ),
  });
  const { formId, draft, errors, change, blur, id } = form;

  const request = toCreateExternalSystemRequest(draft);
  const submit = useCatalogSave({
    validate: form.localErrors,
    setErrors: form.setErrors,
    write: () => (system === null || version === null ? gateway.createExternalSystem(request) : gateway.changeExternalSystem(system.code, toExternalSystemInput(draft), version.version)),
    afterWrite: () => cache.afterWrite(),
    successText: () => (creating ? T.created(request.code) : T.saved),
    showSnackbar: (text) => snackbar.show({ text }),
    onClose,
    rejection: rejectionErrors,
    operation: () => (creating ? 'C-10' : 'C-11'),
  });


  return (
    <CatalogDialogSheet
      form={form}
      submit={submit}
      version={version}
      fromItem={draftFromExternalSystem}
      title={system === null ? T.createTitle : T.editTitle(system.name)}
      submitLabel={creating ? T.create : T.save}
      dirty={isExternalSystemDraftDirty(form.initial, draft)}
      conflictText={T.conflict}
      notFoundSubject="el sistema externo"
      onClose={onClose}
    >
      <CatalogCodeField form={form} pending={submit.pending} normalize={normalizeExternalSystemCode} texts={T} fixed={system?.code ?? null} />
      <OriginFields
        system={system}
        draft={draft}
        error={errors.origin}
        fieldId={id}
        readOnly={submit.pending}
        onOrigin={(origin) => change({ origin }, 'origin')}
      />
      <CatalogNameField form={form} pending={submit.pending} label={T.name} editing={system !== null} />
      <CatalogDescriptionField form={form} pending={submit.pending} label={T.description} />
      <EntryListEditor list="instances" entries={draft.instances} errors={errors} readOnly={submit.pending} idPrefix={formId} onChange={(instances, touched) => change({ instances }, touched)} onBlurField={blur} />
      <Checkbox
        fieldId={id('acceptsReferences')}
        label={T.acceptsReferences}
        description={T.acceptsReferencesHelp}
        checked={draft.acceptsReferences}
        readOnly={submit.pending}
        onChange={(acceptsReferences) => change({ acceptsReferences }, 'objectTypes')}
      />
      {(draft.acceptsReferences || draft.objectTypes.length > 0) && (
        <EntryListEditor list="objectTypes" entries={draft.objectTypes} errors={errors} readOnly={submit.pending} idPrefix={formId} onChange={(objectTypes, touched) => change({ objectTypes }, touched ?? 'objectTypes')} onBlurField={blur} />
      )}
    </CatalogDialogSheet>
  );
}

interface OriginProps {
  readonly system: ExternalSystem | null;
  readonly draft: ExternalSystemDraft;
  readonly error: string | undefined;
  readonly fieldId: (field: string) => string;
  readonly readOnly: boolean;
  readonly onOrigin: (origin: SystemOrigin) => void;
}

/**
 * Procedencia (PROP-MDM-006 §9.3, DA-18): «De la suite» solo en el alta y fija después; entre «Del grupo» y «De clientes» se
 * corrige al editar, con aviso si pasa a clientes.
 */
function OriginFields({ system, draft, error, fieldId, readOnly, onOrigin }: OriginProps) {
  return (
    <>
      {system?.origin === 'INTERNAL' ? (
        <p className="text-body-large text-on-surface">{T.originFixed(ORIGIN_LABELS.INTERNAL)}</p>
      ) : (
        <div className="flex flex-col gap-1">
          <RadioGroup<SystemOrigin>
            fieldId={fieldId('origin')}
            legend={T.origin}
            options={[
              ...(system === null ? [{ value: 'INTERNAL' as const, label: T.originInternal }] : []),
              { value: 'GROUP', label: T.originGroup },
              { value: 'CUSTOMER', label: T.originCustomer },
            ]}
            value={draft.origin}
            onChange={onOrigin}
            help={system === null ? T.originHelp : T.originEditHelp}
            readOnly={readOnly}
          />
          {error !== undefined && <p className="text-body-small text-error">{error}</p>}
        </div>
      )}
      {/* PROP-MDM-006 §3.4: pasar a clientes conserva los usos de las unidades, pero se avisa (WCAG 4.1.3). */}
      <div aria-live="polite">
        {system?.origin === 'GROUP' && draft.origin === 'CUSTOMER' && <InlineNotice severity="warning">{T.toCustomerNotice}</InlineNotice>}
      </div>
    </>
  );
}

/** Alta o edición según `system`. */
export function ExternalSystemDialog({ system, ...props }: Props) {
  return system === null ? <CreateExternalSystemDialog {...props} /> : <EditExternalSystemDialog {...props} system={system} />;
}

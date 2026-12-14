import { hasProblemCode, normalizeBusinessUnitCode, type BusinessUnit } from '@mdm/contracts';
import { useSnackbar } from '@suite/ui';
import { useLoadedBusinessUnit, type BusinessUnitCache } from '../../../application/business-unit-writes.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import {
  BUSINESS_UNIT_FIELDS,
  draftFromBusinessUnit,
  emptyBusinessUnitDraft,
  isBusinessUnitDraftDirty,
  toBusinessUnitInput,
  toCreateBusinessUnitRequest,
  validateBusinessUnitDraft,
  type BusinessUnitDraft,
  type BusinessUnitField,
} from '../../../domain/business-unit-form.ts';
import { CatalogDialogSheet } from '../../common/dialogs/CatalogDialogSheet.tsx';
import { CatalogCodeField, CatalogDescriptionField, CatalogNameField } from '../../common/dialogs/CatalogFields.tsx';
import { useCatalogSave } from '../../common/dialogs/use-catalog-save.ts';
import { fieldMessages, useDraftForm } from '../../common/dialogs/use-draft-form.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { BUSINESS_UNIT_DIALOG_TEXTS as T, businessUnitFieldMessage } from './texts.ts';

type Errors = Partial<Record<BusinessUnitField, string>>;


/** Error del servidor → campo (UX-MDM-001 §6.1, «Dónde»); `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown): Errors | null {
  if (hasProblemCode(error, 'business_unit.code_duplicate') || hasProblemCode(error, 'business_unit.code_invalid')) return { code: problemSentence(error) };
  const invalid = serverFieldIssue(error);
  const field = BUSINESS_UNIT_FIELDS.find((item) => item === invalid?.field);
  if (invalid === null || field === undefined) return null;
  return { [field]: businessUnitFieldMessage(field, invalid.issue.kind === 'too_long' ? { kind: 'too_long' } : { kind: 'required' }) };
}

interface Props {
  /** `null`: alta (C-28); un tipo: edición (C-29). */
  readonly unit: BusinessUnit | null;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly cache: BusinessUnitCache;
  readonly onClose: () => void;
}

interface FormProps extends Props {
  readonly version: ReturnType<typeof useLoadedBusinessUnit> | null;
}

/**
 * Alta o edición de una unidad de negocio (P-MDM-10; C-28, C-29): código solo en el alta (se normaliza al salir del campo y
 * después es inmutable), nombre y descripción. `412` con D-MDM-14; `409` y `422` en su campo.
 */
function BusinessUnitForm({ unit, takenCodes, cache, onClose, version }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const creating = unit === null;
  const rules = { creating, takenCodes };
  const form = useDraftForm<BusinessUnitDraft, BusinessUnitField>({
    initial: () => (unit === null ? emptyBusinessUnitDraft() : draftFromBusinessUnit(unit)),
    validate: (source) => fieldMessages(BUSINESS_UNIT_FIELDS, validateBusinessUnitDraft(source, rules), businessUnitFieldMessage),
    order: BUSINESS_UNIT_FIELDS,
  });
  const { draft } = form;

  const request = toCreateBusinessUnitRequest(draft);
  const submit = useCatalogSave({
    validate: form.localErrors,
    setErrors: form.setErrors,
    write: () => (unit === null || version === null ? gateway.createBusinessUnit(request) : gateway.changeBusinessUnit(unit.code, toBusinessUnitInput(draft), version.version)),
    afterWrite: () => cache.afterWrite(),
    successText: () => (creating ? T.created(request.code) : T.saved),
    showSnackbar: (text) => snackbar.show({ text }),
    onClose,
    rejection: rejectionErrors,
    operation: () => (creating ? 'C-28' : 'C-29'),
  });

  return (
    <CatalogDialogSheet
      form={form}
      submit={submit}
      version={version}
      fromItem={draftFromBusinessUnit}
      title={unit === null ? T.createTitle : T.editTitle(unit.name)}
      submitLabel={creating ? T.create : T.save}
      dirty={isBusinessUnitDraftDirty(form.initial, draft)}
      conflictText={T.conflict}
      notFoundSubject="la unidad de negocio"
      onClose={onClose}
    >
      <CatalogCodeField form={form} pending={submit.pending} normalize={normalizeBusinessUnitCode} texts={T} fixed={unit?.code ?? null} />
      <CatalogNameField form={form} pending={submit.pending} label={T.name} editing={unit !== null} />
      <CatalogDescriptionField form={form} pending={submit.pending} label={T.description} />
    </CatalogDialogSheet>
  );
}

function EditBusinessUnitDialog({ unit, ...props }: Omit<Props, 'type'> & { readonly unit: BusinessUnit }) {
  const loaded = useLoadedBusinessUnit(unit, props.cache);
  return <BusinessUnitForm {...props} unit={unit} version={loaded} />;
}

/** Alta (sin versión: C-28 crea el agregado) o edición (con la versión de la unidad con la que se abrió). */
export function BusinessUnitDialog({ unit, ...props }: Props) {
  return unit === null ? <BusinessUnitForm {...props} unit={null} version={null} /> : <EditBusinessUnitDialog {...props} unit={unit} />;
}

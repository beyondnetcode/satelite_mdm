import { hasProblemCode, normalizeContactTypeCode, type ContactType } from '@mdm/contracts';
import { useSnackbar } from '@suite/ui';
import { useLoadedContactType, type ContactTypeCache } from '../../../application/contact-type-writes.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import {
  CONTACT_TYPE_FIELDS,
  draftFromContactType,
  emptyContactTypeDraft,
  isContactTypeDraftDirty,
  toContactTypeInput,
  toCreateContactTypeRequest,
  validateContactTypeDraft,
  type ContactTypeDraft,
  type ContactTypeField,
} from '../../../domain/contact-type-form.ts';
import { CatalogDialogSheet } from '../../common/dialogs/CatalogDialogSheet.tsx';
import { CatalogCodeField, CatalogDescriptionField, CatalogNameField } from '../../common/dialogs/CatalogFields.tsx';
import { useCatalogSave } from '../../common/dialogs/use-catalog-save.ts';
import { fieldMessages, useDraftForm } from '../../common/dialogs/use-draft-form.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { CONTACT_TYPE_DIALOG_TEXTS as T, contactTypeFieldMessage } from './texts.ts';

type Errors = Partial<Record<ContactTypeField, string>>;


/** Error del servidor → campo (UX-MDM-001 §6.1, «Dónde»); `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown): Errors | null {
  if (hasProblemCode(error, 'contact_type.code_duplicate') || hasProblemCode(error, 'contact_type.code_invalid')) return { code: problemSentence(error) };
  const invalid = serverFieldIssue(error);
  const field = CONTACT_TYPE_FIELDS.find((item) => item === invalid?.field);
  if (invalid === null || field === undefined) return null;
  return { [field]: contactTypeFieldMessage(field, invalid.issue.kind === 'too_long' ? { kind: 'too_long' } : { kind: 'required' }) };
}

interface Props {
  /** `null`: alta (C-20); un tipo: edición (C-21). */
  readonly type: ContactType | null;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly cache: ContactTypeCache;
  readonly onClose: () => void;
}

interface FormProps extends Props {
  readonly version: ReturnType<typeof useLoadedContactType> | null;
}

/**
 * Alta o edición de un tipo de contacto (P-MDM-09; C-20, C-21): código solo en el alta (se normaliza al salir del campo y
 * después es inmutable), nombre y descripción. `412` con D-MDM-14; `409` y `422` en su campo.
 */
function ContactTypeForm({ type, takenCodes, cache, onClose, version }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const creating = type === null;
  const rules = { creating, takenCodes };
  const form = useDraftForm<ContactTypeDraft, ContactTypeField>({
    initial: () => (type === null ? emptyContactTypeDraft() : draftFromContactType(type)),
    validate: (source) => fieldMessages(CONTACT_TYPE_FIELDS, validateContactTypeDraft(source, rules), contactTypeFieldMessage),
    order: CONTACT_TYPE_FIELDS,
  });
  const { draft } = form;

  const request = toCreateContactTypeRequest(draft);
  const submit = useCatalogSave({
    validate: form.localErrors,
    setErrors: form.setErrors,
    write: () => (type === null || version === null ? gateway.createContactType(request) : gateway.changeContactType(type.code, toContactTypeInput(draft), version.version)),
    afterWrite: () => cache.afterWrite(),
    successText: () => (creating ? T.created(request.code) : T.saved),
    showSnackbar: (text) => snackbar.show({ text }),
    onClose,
    rejection: rejectionErrors,
    operation: () => (creating ? 'C-20' : 'C-21'),
  });

  return (
    <CatalogDialogSheet
      form={form}
      submit={submit}
      version={version}
      fromItem={draftFromContactType}
      title={type === null ? T.createTitle : T.editTitle(type.name)}
      submitLabel={creating ? T.create : T.save}
      dirty={isContactTypeDraftDirty(form.initial, draft)}
      conflictText={T.conflict}
      notFoundSubject="el tipo de contacto"
      onClose={onClose}
    >
      <CatalogCodeField form={form} pending={submit.pending} normalize={normalizeContactTypeCode} texts={T} fixed={type?.code ?? null} />
      <CatalogNameField form={form} pending={submit.pending} label={T.name} editing={type !== null} />
      <CatalogDescriptionField form={form} pending={submit.pending} label={T.description} />
    </CatalogDialogSheet>
  );
}

function EditContactTypeDialog({ type, ...props }: Omit<Props, 'type'> & { readonly type: ContactType }) {
  const loaded = useLoadedContactType(type, props.cache);
  return <ContactTypeForm {...props} type={type} version={loaded} />;
}

/** Alta (sin versión: C-20 crea el agregado) o edición (con la versión del tipo con la que se abrió). */
export function ContactTypeDialog({ type, ...props }: Props) {
  return type === null ? <ContactTypeForm {...props} type={null} version={null} /> : <EditContactTypeDialog {...props} type={type} />;
}

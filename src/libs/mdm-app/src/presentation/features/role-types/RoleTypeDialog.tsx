import { ROLE_NATURES, hasProblemCode, normalizeRoleTypeCode, type PartyRoleType } from '@mdm/contracts';
import { Button, Checkbox, InlineNotice, RadioGroup, TextField, useSnackbar } from '@suite/ui';
import { useBusinessPartnerSupport } from '../../../application/business-partner-support.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedRoleType, type RoleTypeCache } from '../../../application/role-type-writes.ts';
import {
  ROLE_TYPE_FIELDS,
  draftFromRoleType,
  emptyRoleTypeDraft,
  isRoleTypeDraftDirty,
  toCreateRoleTypeRequest,
  toRoleTypeInput,
  validateRoleTypeDraft,
  type RoleTypeDraft,
  type RoleTypeField,
} from '../../../domain/role-type-form.ts';
import { CatalogDialogSheet } from '../../common/dialogs/CatalogDialogSheet.tsx';
import { CatalogCodeField, CatalogDescriptionField, CatalogNameField } from '../../common/dialogs/CatalogFields.tsx';
import { useCatalogSave } from '../../common/dialogs/use-catalog-save.ts';
import { fieldMessages, useDraftForm } from '../../common/dialogs/use-draft-form.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { ROLE_TYPE_DIALOG_TEXTS as T, NATURE_LABEL, PARTY_TYPE_LABEL, roleTypeFieldMessage } from './texts.ts';
import { useRoleTypeImpact } from './use-role-type-impact.ts';

type Errors = Partial<Record<RoleTypeField, string>>;


/** Error del servidor → campo (UX-MDM-001 §6.1, «Dónde»); `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown): Errors | null {
  if (hasProblemCode(error, 'party_role_type.code_duplicate') || hasProblemCode(error, 'party_role_type.code_invalid')) return { code: problemSentence(error) };
  if (hasProblemCode(error, 'party_role_type.edifact_invalid')) return { unEdifact3035Code: problemSentence(error) };
  const invalid = serverFieldIssue(error);
  const field = ROLE_TYPE_FIELDS.find((item) => item === invalid?.field);
  if (invalid === null || field === undefined) return null;
  const issue = invalid.issue.kind === 'too_long' ? { kind: 'too_long' as const } : { kind: 'required' as const };
  return { [field]: roleTypeFieldMessage(field, issue) };
}

interface Props {
  /** `null`: alta (C-05); un tipo: edición (C-06). */
  readonly type: PartyRoleType | null;
  /** Códigos del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: readonly string[];
  readonly cache: RoleTypeCache;
  readonly onClose: () => void;
}

/** Alta: sin versión (C-05 crea el agregado). */
function CreateRoleTypeDialog(props: Omit<Props, 'type'>) {
  return <RoleTypeForm {...props} type={null} version={null} />;
}

/** Edición: con la versión del tipo con la que se abrió (C-06 exige `If-Match`). */
function EditRoleTypeDialog({ type, ...props }: Omit<Props, 'type'> & { readonly type: PartyRoleType }) {
  const loaded = useLoadedRoleType(type, props.cache);
  return <RoleTypeForm {...props} type={type} version={loaded} />;
}

interface FormProps extends Props {
  readonly version: ReturnType<typeof useLoadedRoleType> | null;
}

/**
 * Formulario de alta o edición de un tipo de rol (P-MDM-04, US-MDM-014; UX-MDM-001 §5.7; UI-MDM-001 §3.7): código solo
 * en el alta (se normaliza a MAYÚSCULAS_CON_GUION_BAJO al salir del campo y después es inmutable), nombre, descripción,
 * código UN/EDIFACT 3035 opcional, tipos de parte admitidos y «Exige identificador fiscal vigente». `412` con
 * D-MDM-14; `409` y `422` en su campo.
 */
function RoleTypeForm({ type, takenCodes, cache, onClose, version }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const creating = type === null;
  const rules = { creating, takenCodes };
  const form = useDraftForm<RoleTypeDraft, RoleTypeField>({
    initial: () => (type === null ? emptyRoleTypeDraft() : draftFromRoleType(type)),
    validate: (source) => fieldMessages(ROLE_TYPE_FIELDS, validateRoleTypeDraft(source, rules), roleTypeFieldMessage),
    order: ROLE_TYPE_FIELDS,
  });
  const { draft, errors, change, blur, id } = form;
  // 0.13.0 (G-604): con el impacto de las reglas propuestas a la vista, guardar de nuevo confirma el cambio.
  const impact = useRoleTypeImpact(type, draft);
  const shownImpact = impact.shown;
  // D-074: sin C-37, el servidor aún no admite el uso del rol.
  const natureSupported = useBusinessPartnerSupport();

  const request = toCreateRoleTypeRequest(draft);
  const submit = useCatalogSave({
    validate: form.localErrors,
    setErrors: form.setErrors,
    // Antes de guardar, cuántas organizaciones con este rol dejarían de cumplir la regla nueva (no bloquea: se avisa).
    beforeWrite: () => impact.review(),
    write: () => (type === null || version === null ? gateway.createRoleType(request) : gateway.changeRoleType(type.code, toRoleTypeInput(draft, type.nature), version.version)),
    afterWrite: () => cache.afterWrite(),
    successText: () => (creating ? T.created(request.code) : T.saved),
    showSnackbar: (text) => snackbar.show({ text }),
    onClose,
    rejection: rejectionErrors,
    operation: () => (creating ? 'C-05' : 'C-06'),
  });

  const partyTypesErrorId = `${id('allowedPartyTypes')}-error`;

  return (
    <CatalogDialogSheet
      form={form}
      submit={submit}
      version={version}
      fromItem={draftFromRoleType}
      title={type === null ? T.createTitle : T.editTitle(type.name)}
      submitLabel={creating ? T.create : shownImpact === null ? T.save : T.saveAnyway}
      dirty={isRoleTypeDraftDirty(form.initial, draft)}
      conflictText={T.conflict}
      notFoundSubject="el tipo de rol"
      onClose={onClose}
      notice={
        shownImpact !== null && (
          <InlineNotice
            severity="warning"
            title={T.impactTitle(shownImpact.affectedCount, shownImpact.partyCount)}
            actions={
              <Button onClick={() => void impact.download()} disabled={impact.downloading}>
                {impact.downloading ? T.impactDownloading : T.impactDownload}
              </Button>
            }
          >
            {T.impactBody}
          </InlineNotice>
        )
      }
    >
      <CatalogCodeField form={form} pending={submit.pending} normalize={normalizeRoleTypeCode} texts={T} fixed={type?.code ?? null} />
      <CatalogNameField form={form} pending={submit.pending} label={T.name} editing={type !== null} />
      <CatalogDescriptionField form={form} pending={submit.pending} label={T.description} />
      <TextField
        fieldId={id('unEdifact3035Code')}
        label={T.edifact}
        help={T.edifactHelp}
        autoCapitalize="characters"
        spellCheck={false}
        value={draft.unEdifact3035Code}
        maxLength={2}
        readOnly={submit.pending}
        error={errors.unEdifact3035Code}
        onChange={(event) => change({ unEdifact3035Code: event.target.value.toUpperCase() }, 'unEdifact3035Code')}
        onBlur={() => blur('unEdifact3035Code')}
      />
      <fieldset aria-describedby={errors.allowedPartyTypes === undefined ? undefined : partyTypesErrorId} className="flex flex-col">
        <legend className="pb-1 text-body-medium text-on-surface-variant">{T.partyTypes}</legend>
        <Checkbox
          fieldId={id('allowedPartyTypes')}
          label={PARTY_TYPE_LABEL.ORGANIZATION}
          checked={draft.organization}
          readOnly={submit.pending}
          onChange={(checked) => change({ organization: checked }, 'allowedPartyTypes')}
        />
        <Checkbox label={PARTY_TYPE_LABEL.PERSON} checked={draft.person} readOnly={submit.pending} onChange={(checked) => change({ person: checked }, 'allowedPartyTypes')} />
        {errors.allowedPartyTypes !== undefined && (
          <p id={partyTypesErrorId} className="ps-8 text-body-small text-error">
            {errors.allowedPartyTypes}
          </p>
        )}
      </fieldset>
      {natureSupported && (
        <RadioGroup
          legend={T.nature}
          help={T.natureHelp}
          options={ROLE_NATURES.map((value) => ({ value, label: NATURE_LABEL[value] }))}
          value={draft.nature}
          readOnly={submit.pending}
          onChange={(nature) => form.setDraft((previous) => ({ ...previous, nature }))}
        />
      )}
      <Checkbox
        label={T.fiscal}
        description={T.fiscalHelp}
        checked={draft.requiresFiscalIdentifier}
        readOnly={submit.pending}
        onChange={(checked) => form.setDraft((previous) => ({ ...previous, requiresFiscalIdentifier: checked }))}
      />
    </CatalogDialogSheet>
  );
}

/** Alta o edición según `type`. */
export function RoleTypeDialog({ type, ...props }: Props) {
  return type === null ? <CreateRoleTypeDialog {...props} /> : <EditRoleTypeDialog {...props} type={type} />;
}

import { hasProblemCode, normalizeContactPhone, type ContactType, type PartyContact } from '@mdm/contracts';
import { Checkbox, DateField, ErrorSummary, LoadError, LoadingBar, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { mdmQueries } from '../../../../application/queries.ts';
import { useMdmSession } from '../../../../application/session-context.ts';
import { useToday } from '../../../../application/tenant-region.ts';
import {
  CONTACT_FIELDS,
  currentPrimaryOf,
  draftFromContact,
  emptyContactDraft,
  isContactDraftDirty,
  toContactInput,
  validateContactDraft,
  type ContactDraft,
  type ContactField,
} from '../../../../domain/contact-form.ts';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../../common/problem-text.ts';
import { serverFieldIssue } from '../../../common/server-fields.ts';
import { CONTACT_DIALOG_TEXTS as T, contactFieldMessage, contactName } from '../contact-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

/** Alta (P-27) o cambio (P-28) de un contacto. */
export type ContactDialogMode = { readonly kind: 'add' } | { readonly kind: 'edit'; readonly contact: PartyContact };

type Errors = Partial<Record<ContactField, string>>;

const SERVER_FIELD: Readonly<Record<string, ContactField>> = {
  contactTypeCode: 'contactTypeCode',
  fullName: 'fullName',
  jobTitle: 'jobTitle',
  email: 'email',
  phone: 'phone',
  establishmentId: 'establishmentId',
  replacesPrimary: 'isPrimary',
  validFrom: 'validFrom',
  validTo: 'validTo',
};

/** Códigos de negocio (`409`, `422`) que se pintan en su campo; el resto, en el aviso del formulario. */
const FIELD_OF_CODE = [
  ['party_contact.type_unknown', 'contactTypeCode'],
  ['party_contact.type_inactive', 'contactTypeCode'],
  ['party_contact.establishment_not_found', 'establishmentId'],
  ['party_contact.establishment_closed', 'establishmentId'],
  ['party_contact.primary_exists', 'isPrimary'],
] as const;

/** Error del servidor → campo (UX-MDM-001 §6.1, «Dónde»); `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown, primaryName: string | undefined): Errors | null {
  const business = FIELD_OF_CODE.find(([code]) => hasProblemCode(error, code));
  if (business !== undefined) return { [business[1]]: problemSentence(error, primaryName === undefined ? {} : { contactPrimary: primaryName }) };
  const invalid = serverFieldIssue(error);
  const field = invalid === null ? undefined : SERVER_FIELD[invalid.field];
  if (invalid === null || field === undefined) return null;
  // Los códigos de forma concretos (`contact_channel_required`, `email_invalid`, `phone_invalid`) tienen su texto.
  return { [field]: problemSentence(error) };
}

interface FormProps extends PartyDialogProps {
  readonly mode: ContactDialogMode;
  readonly types: readonly ContactType[];
  readonly contacts: readonly PartyContact[];
}

/**
 * «Agregar contacto» y «Editar contacto» (API-MDM-002 0.20.0 §3.10 y §5.9, ADR-0294): tipo (activos del catálogo; al
 * editar se conserva uno desactivado), nombre completo, cargo, correo y teléfono (al menos uno; el teléfono se normaliza a
 * E.164 con su vista previa), establecimiento de la organización y «Principal», que con otro principal del tipo pide
 * «Reemplaza al principal actual». `412` con D-MDM-14; `409` y `422` en su campo.
 */
function ContactForm({ party, cache, onClose, mode, types, contacts }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(party.version, cache);
  const editing = mode.kind === 'edit' ? mode.contact : null;
  const [initial] = useState(() => (editing === null ? emptyContactDraft() : draftFromContact(editing)));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  const today = useToday();
  const primary = draft.contactTypeCode === '' ? undefined : currentPrimaryOf(contacts, draft.contactTypeCode, editing?.id ?? null);
  const typeOptions = types.filter((type) => type.isActive || type.code === editing?.contactTypeCode).map((type) => ({ id: type.code, name: type.name }));
  const inactiveType = types.some((type) => type.code === draft.contactTypeCode && !type.isActive);
  // Sedes elegibles: las no cerradas; al editar se conserva la guardada aunque se haya cerrado después (§3.10).
  const establishmentOptions = [
    { id: '', name: T.noEstablishment },
    ...party.establishments.filter((item) => !item.isClosed || item.id === editing?.establishmentId).map((item) => ({ id: item.id, name: `${item.code} · ${item.name}` })),
  ];
  const normalizedPhone = normalizeContactPhone(draft.phone);

  function localErrors(): Errors {
    const issues = validateContactDraft(draft, { today, currentPrimary: primary === undefined ? undefined : { name: contactName(primary) } });
    return Object.fromEntries(
      CONTACT_FIELDS.flatMap((field) => {
        const issue = issues[field];
        return issue === undefined ? [] : [[field, contactFieldMessage(field, issue)]];
      }),
    );
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = toContactInput(draft);
    const outcome = await attemptWrite(() =>
      editing === null ? gateway.addContact(party.id, request, loaded.version) : gateway.changeContact(party.id, editing.id, request, loaded.version),
    );
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: editing === null ? T.added(request.fullName) : T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(outcome.error, primary === undefined ? undefined : contactName(primary));
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(editing === null ? 'P-27' : 'P-28', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<ContactDraft>, field: ContactField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    // El canal es uno: escribir en el teléfono resuelve también «al menos uno» en el correo.
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== field && !(field === 'phone' && key === 'email'))));
  }

  function blur(field: ContactField): void {
    const message = localErrors()[field];
    if (message !== undefined) setErrors((previous) => ({ ...previous, [field]: message }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    if ((await loaded.reload()) === null) return;
    if (!keepDraft) setDraft(initial);
    submit.dismiss();
  }

  const id = (field: ContactField) => `${formId}-${field}`;
  const summary = CONTACT_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });

  return (
    <FormSheet
      title={editing === null ? T.addTitle : T.editTitle(contactName(editing))}
      formId={formId}
      submitLabel={editing === null ? T.addSubmit : T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isContactDraftDirty(initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            context={{ notFoundSubject: 'el contacto' }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <SelectField
        fieldId={id('contactTypeCode')}
        data-autofocus=""
        label={T.contactType}
        required
        options={typeOptions}
        value={draft.contactTypeCode}
        error={errors.contactTypeCode}
        help={inactiveType ? T.inactiveType : T.contactTypeHelp}
        onChange={(event) => change({ contactTypeCode: event.target.value, replacesPrimary: false }, 'contactTypeCode')}
      />
      <TextField
        fieldId={id('fullName')}
        label={T.fullName}
        required
        autoComplete="off"
        value={draft.fullName}
        maxLength={200}
        readOnly={submit.pending}
        error={errors.fullName}
        onChange={(event) => change({ fullName: event.target.value }, 'fullName')}
        onBlur={() => blur('fullName')}
      />
      <TextField
        fieldId={id('jobTitle')}
        label={T.jobTitle}
        autoComplete="off"
        value={draft.jobTitle}
        maxLength={100}
        readOnly={submit.pending}
        error={errors.jobTitle}
        onChange={(event) => change({ jobTitle: event.target.value }, 'jobTitle')}
        onBlur={() => blur('jobTitle')}
      />
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-title-medium">{T.channelsGroup}</legend>
        <TextField
          fieldId={id('email')}
          label={T.email}
          type="email"
          inputMode="email"
          autoComplete="off"
          spellCheck={false}
          value={draft.email}
          maxLength={254}
          readOnly={submit.pending}
          help={T.emailHelp}
          error={errors.email}
          onChange={(event) => change({ email: event.target.value }, 'email')}
          onBlur={() => blur('email')}
        />
        <TextField
          fieldId={id('phone')}
          label={T.phone}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={draft.phone}
          maxLength={30}
          readOnly={submit.pending}
          help={normalizedPhone !== null && normalizedPhone !== draft.phone ? T.phonePreview(normalizedPhone) : T.phoneHelp}
          error={errors.phone}
          onChange={(event) => change({ phone: event.target.value }, 'phone')}
          onBlur={() => blur('phone')}
        />
      </fieldset>
      <SelectField
        fieldId={id('establishmentId')}
        label={T.establishment}
        options={establishmentOptions}
        value={draft.establishmentId}
        error={errors.establishmentId}
        help={T.establishmentHelp}
        onChange={(event) => change({ establishmentId: event.target.value }, 'establishmentId')}
      />
      <Checkbox
        fieldId={id('isPrimary')}
        label={T.isPrimary}
        checked={draft.isPrimary}
        readOnly={submit.pending}
        error={errors.isPrimary}
        description={T.isPrimaryHelp}
        onChange={(checked) => change({ isPrimary: checked, replacesPrimary: checked && draft.replacesPrimary }, 'isPrimary')}
      />
      {/* El aviso de reemplazo aparece al marcar «Principal» si ya hay uno del tipo, y se anuncia (WCAG 4.1.3). */}
      <div aria-live="polite">
        {draft.isPrimary && primary !== undefined && (
          <Checkbox
            label={T.replacesPrimary}
            checked={draft.replacesPrimary}
            readOnly={submit.pending}
            description={T.replacesPrimaryHelp(contactName(primary))}
            onChange={(checked) => change({ replacesPrimary: checked }, 'isPrimary')}
          />
        )}
      </div>
      <DateField
        fieldId={id('validFrom')}
        label={T.validFrom}
        help={T.validFromHelp}
        value={draft.validFrom}
        error={errors.validFrom}
        onValueChange={(value) => change({ validFrom: value }, 'validFrom')}
      />
      <DateField
        fieldId={id('validTo')}
        label={T.validTo}
        help={T.validToHelp}
        value={draft.validTo}
        error={errors.validTo}
        onValueChange={(value) => change({ validTo: value }, 'validTo')}
      />
    </FormSheet>
  );
}

/** Carga el catálogo de tipos (C-19) y los contactos de la organización (P-26, para el principal) antes de abrir el formulario. */
export function ContactDialog(props: PartyDialogProps & { readonly mode: ContactDialogMode }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const types = useQuery(mdmQueries.contactTypes(gateway));
  const contacts = useQuery(mdmQueries.contacts(gateway, role, props.party.id, null));
  if (types.data !== undefined && contacts.data !== undefined) return <ContactForm {...props} types={types.data.items} contacts={contacts.data} />;
  const failed = types.isError ? types : contacts.isError ? contacts : null;
  return (
    <FormSheet
      title={props.mode.kind === 'edit' ? T.editTitle(contactName(props.mode.contact)) : T.addTitle}
      formId="mdm-contacto-cargando"
      submitLabel={props.mode.kind === 'add' ? T.addSubmit : T.save}
      onSubmit={(event) => event.preventDefault()}
      pending={false}
      disabled
      dirty={false}
      onClose={props.onClose}
    >
      {failed === null ? <LoadingBar subject={T.loadingTypes} /> : <LoadError subject={T.loadingTypes} error={failed.error} onRetry={() => void failed.refetch()} />}
    </FormSheet>
  );
}

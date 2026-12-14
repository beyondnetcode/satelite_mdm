import { hasProblemCode, type IdentifierScheme, type MdmErrorCode, type MdmGateway, type Tenant } from '@mdm/contracts';
import { ErrorSummary, LoadError, LoadingBar, RadioGroup, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../application/party-writes.ts';
import { mdmQueries } from '../../../application/queries.ts';
import type { TenantCache } from '../../../application/tenant-queries.ts';
import type { FieldIssue } from '../../../domain/field-rules.ts';
import {
  TENANT_DRAFT_FIELDS,
  emptyTenantDraft,
  isTenantDraftDirty,
  tenantDataDraft,
  toChangeTenantRequest,
  toRegisterTenantRequest,
  validateTenantDraft,
  type TenantDraft,
  type TenantDraftField,
  type TenantOrigin,
} from '../../../domain/tenant-form.ts';
import { fieldMessage, type FieldKind } from '../../common/field-messages.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { PartyPicker, type PickedParty } from '../party/dialogs/PartyPicker.tsx';
import { TENANT_DIALOG_TEXTS as T } from './texts.ts';

type Errors = Partial<Record<TenantDraftField, string>>;

const KIND: Readonly<Record<TenantDraftField, FieldKind>> = {
  code: 'code',
  name: 'tenantName',
  schemeCode: 'schemeCode',
  identifierValue: 'value',
  partyId: 'organization',
};

/** Errores del contrato que se pintan en su campo (UX-MDM-001 §6.1, «Dónde»). */
const FIELD_CODES: ReadonlyArray<readonly [TenantDraftField, readonly MdmErrorCode[]]> = [
  ['code', ['tenant.code_not_unique']],
  ['partyId', ['tenant.party_not_found', 'tenant.party_not_organization', 'tenant.party_not_linkable', 'tenant.party_already_linked']],
  ['identifierValue', ['party.identifier.invalid_format', 'party.identifier.check_digit_invalid']],
  ['schemeCode', ['party.identifier.scheme_unknown', 'party.identifier.scheme_not_allowed']],
];

/** Campo del cuerpo de T-02 o T-04 (`identifier.value`) → campo del formulario. */
function draftFieldOf(contractField: string): TenantDraftField | undefined {
  if (contractField === 'identifier.value') return 'identifierValue';
  if (contractField.startsWith('identifier.')) return 'schemeCode';
  return TENANT_DRAFT_FIELDS.find((field) => field === contractField);
}

function rejectionErrors(error: unknown): Errors | null {
  for (const [field, codes] of FIELD_CODES) {
    if (codes.some((code) => hasProblemCode(error, code))) return { [field]: problemSentence(error) };
  }
  const invalid = serverFieldIssue(error);
  const field = invalid === null ? undefined : draftFieldOf(invalid.field);
  return invalid === null || field === undefined ? null : { [field]: fieldMessage(KIND[field], invalid.issue) };
}

function messagesOf(issues: Partial<Record<TenantDraftField, FieldIssue>>): Errors {
  return Object.fromEntries(TENANT_DRAFT_FIELDS.flatMap((field) => (issues[field] === undefined ? [] : [[field, fieldMessage(KIND[field], issues[field])]])));
}

/** Alta (T-02) o datos propios del Tenant manual (T-04). */
export type TenantFormMode = { readonly kind: 'create' } | { readonly kind: 'edit'; readonly tenant: Tenant; readonly cache: TenantCache };

interface FormProps {
  readonly mode: TenantFormMode;
  readonly schemes: readonly IdentifierScheme[];
  /** Tras el alta: la ficha del Tenant nuevo. */
  readonly onCreated: (tenantId: string, code: string) => void;
  readonly onClose: () => void;
}

/** Lo que comparten los grupos de campos del formulario. */
interface FieldsProps {
  readonly draft: TenantDraft;
  readonly errors: Errors;
  readonly id: (field: TenantDraftField) => string;
  readonly pending: boolean;
  readonly change: (next: Partial<TenantDraft>, field: TenantDraftField) => void;
  readonly blur: (field: TenantDraftField) => void;
}

/** Alta: el código (inmutable después) y el origen de los datos. */
function CodeAndOrigin({ draft, errors, id, pending, change, blur }: FieldsProps) {
  return (
    <>
      <TextField
        fieldId={id('code')}
        data-autofocus=""
        label={T.code}
        required
        autoComplete="off"
        value={draft.code}
        maxLength={100}
        readOnly={pending}
        error={errors.code}
        help={T.codeHelp}
        onChange={(event) => change({ code: event.target.value }, 'code')}
        onBlur={() => blur('code')}
      />
      <RadioGroup<TenantOrigin>
        legend={T.originLegend}
        options={[
          { value: 'manual', label: T.originManual },
          { value: 'linked', label: T.originLinked },
        ]}
        value={draft.origin}
        onChange={(origin) => change({ origin }, 'partyId')}
        help={T.originHelp}
        readOnly={pending}
      />
    </>
  );
}

/** Datos propios del manual: nombre y, opcional, el identificador de un tipo de documento del catálogo. */
function OwnDataFields({ draft, errors, id, pending, change, blur, schemes, autofocus }: FieldsProps & { readonly schemes: readonly IdentifierScheme[]; readonly autofocus: boolean }) {
  const schemeOptions = [{ id: '', name: T.schemeNone }, ...schemes.map((scheme) => ({ id: scheme.code, name: `${scheme.name} (${scheme.countryCode})` }))];
  return (
    <>
      <TextField
        fieldId={id('name')}
        {...(autofocus ? { 'data-autofocus': '' } : {})}
        label={T.name}
        required
        autoComplete="organization"
        value={draft.name}
        maxLength={200}
        readOnly={pending}
        error={errors.name}
        onChange={(event) => change({ name: event.target.value }, 'name')}
        onBlur={() => blur('name')}
      />
      <SelectField
        fieldId={id('schemeCode')}
        label={T.scheme}
        options={schemeOptions}
        value={draft.schemeCode}
        error={errors.schemeCode}
        help={T.schemeHelp}
        onChange={(event) => change({ schemeCode: event.target.value }, 'schemeCode')}
      />
      <TextField
        fieldId={id('identifierValue')}
        label={T.value}
        autoComplete="off"
        inputMode="numeric"
        value={draft.identifierValue}
        maxLength={50}
        readOnly={pending}
        error={errors.identifierValue}
        onChange={(event) => change({ identifierValue: event.target.value }, 'identifierValue')}
        onBlur={() => blur('identifierValue')}
      />
    </>
  );
}

/** T-02 o T-04; devuelve el id del Tenant (el nuevo, en el alta). */
async function saveTenant(
  gateway: MdmGateway,
  { mode, draft, schemes, version }: { readonly mode: TenantFormMode; readonly draft: TenantDraft; readonly schemes: readonly IdentifierScheme[]; readonly version: number },
): Promise<string> {
  if (mode.kind === 'create') return (await gateway.registerTenant(toRegisterTenantRequest(draft, schemes))).id;
  await gateway.changeTenant(mode.tenant.id, toChangeTenantRequest(draft, schemes), version);
  return mode.tenant.id;
}

/** El alta no tiene versión que recargar: «Recargar y revisar» solo se ofrece al editar. */
const NOTHING_TO_RELOAD: Pick<TenantCache, 'reload'> = { reload: () => Promise.reject(new Error('El alta no tiene versión que recargar')) };

function TenantForm({ mode, schemes, onCreated, onClose }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const creating = mode.kind === 'create';
  const editing = mode.kind === 'edit' ? mode.tenant : null;
  const loaded = useLoadedVersion<Tenant>(editing?.version ?? 1, mode.kind === 'edit' ? mode.cache : NOTHING_TO_RELOAD);
  const [initial, setInitial] = useState<TenantDraft>(() => (editing === null ? emptyTenantDraft() : tenantDataDraft(editing)));
  const [draft, setDraft] = useState<TenantDraft>(initial);
  const [picked, setPicked] = useState<PickedParty | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  const rules = { creating, schemes };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = messagesOf(validateTenantDraft(draft, rules));
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => saveTenant(gateway, { mode, draft, schemes, version: loaded.version }));
    if (outcome.kind === 'saved') {
      saved.current = true;
      if (mode.kind === 'edit') {
        await mode.cache.afterWrite();
        snackbar.show({ text: T.saved });
        onClose();
      } else {
        snackbar.show({ text: T.created(draft.code.trim().toUpperCase()) });
        onCreated(outcome.value, draft.code.trim());
      }
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(creating ? 'T-02' : 'T-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<TenantDraft>, field: TenantDraftField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  function blur(field: TenantDraftField): void {
    const message = messagesOf(validateTenantDraft(draft, rules))[field];
    if (message !== undefined) setErrors((previous) => ({ ...previous, [field]: message }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft) {
      const next = tenantDataDraft(fresh);
      setInitial(next);
      setDraft(next);
    }
    submit.dismiss();
  }

  const id = (field: TenantDraftField) => `${formId}-${field}`;
  const summary = TENANT_DRAFT_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });
  const linked = creating && draft.origin === 'linked';
  const fields: FieldsProps = { draft, errors, id, pending: submit.pending, change, blur };
  const heading = editing === null ? { title: T.newTitle, submit: T.create } : { title: T.editTitle(editing.code), submit: T.save };
  const invalid = submit.state.kind === 'invalid';
  // «Recargar y revisar» solo al editar: el alta no tiene versión que recargar.
  const reloadProps = editing === null ? {} : { onReload: () => void reload(true), onDiscard: () => void reload(false), reloading: loaded.reloading };

  return (
    <FormSheet
      title={heading.title}
      formId={formId}
      submitLabel={heading.submit}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isTenantDraftDirty(initial, draft) || picked !== null}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} {...reloadProps} context={{ notFoundSubject: 'el inquilino' }} />
          <ErrorSummary errors={invalid ? summary : []} attempt={invalid ? submit.state.attempt : 0} />
        </>
      }
    >
      {editing === null ? <CodeAndOrigin {...fields} /> : <p className="text-body-large tabular-nums">{`${T.code}: ${editing.code}`}</p>}
      {linked ? (
        <PartyPicker
          fieldId={id('partyId')}
          excludeId=""
          picked={picked}
          onPick={(party) => {
            setPicked(party);
            change({ partyId: party?.id ?? null }, 'partyId');
          }}
          error={errors.partyId}
          readOnly={submit.pending}
          texts={{ label: T.organization, help: T.organizationHelp, empty: T.noMatches }}
        />
      ) : (
        <OwnDataFields {...fields} schemes={schemes} autofocus={!creating} />
      )}
    </FormSheet>
  );
}

/** Carga los tipos de documento (C-01) antes de abrir el formulario. */
export function TenantFormDialog({ mode, onCreated, onClose }: Omit<FormProps, 'schemes'>) {
  const gateway = useMdmGateway();
  const schemes = useQuery(mdmQueries.identifierSchemes(gateway));
  if (schemes.data !== undefined) return <TenantForm mode={mode} schemes={schemes.data.items} onCreated={onCreated} onClose={onClose} />;
  return (
    <FormSheet
      title={mode.kind === 'edit' ? T.editTitle(mode.tenant.code) : T.newTitle}
      formId="mdm-inquilino-cargando"
      submitLabel={mode.kind === 'edit' ? T.save : T.create}
      onSubmit={(event) => event.preventDefault()}
      pending={false}
      disabled
      dirty={false}
      onClose={onClose}
    >
      {schemes.isError ? <LoadError subject={T.schemesLoading} error={schemes.error} onRetry={() => void schemes.refetch()} /> : <LoadingBar subject={T.schemesLoading} />}
    </FormSheet>
  );
}

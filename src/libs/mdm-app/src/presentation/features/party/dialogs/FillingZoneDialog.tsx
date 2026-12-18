import { hasProblemCode, normalizeFillingCode, problemFrom, type Establishment, type FillingSite, type FillingZone } from '@mdm/contracts';
import { ErrorSummary, TextAreaField, TextField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import {
  FILLING_ZONE_FIELDS,
  draftFromFillingZone,
  emptyFillingZoneDraft,
  isFillingZoneDraftDirty,
  toAddFillingZoneRequest,
  toFillingZoneInput,
  validateFillingZoneDraft,
  type FillingZoneDraft,
  type FillingZoneField,
} from '../../../../domain/filling-site-form.ts';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../../common/problem-text.ts';
import { FILLING_SITE_DIALOG_TEXTS as D, fillingZoneFieldMessage } from '../filling-site-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';


/** Alta (F-08) o cambio (F-09) de una zona de llenado. */
export type FillingZoneDialogMode = { readonly kind: 'add' } | { readonly kind: 'edit'; readonly zone: FillingZone };

type Errors = Partial<Record<FillingZoneField, string>>;

const SERVER_FIELD: Readonly<Record<string, FillingZoneField>> = { code: 'code', name: 'name', maxSimultaneousContainers: 'maxSimultaneousContainers', observations: 'observations' };

const FIELD_OF_CODE = [
  ['filling_zone.code_not_unique', 'code'],
  ['filling_zone.capacity_exceeds_site', 'maxSimultaneousContainers'],
] as const;

function rejectionErrors(error: unknown): Errors | null {
  const business = FIELD_OF_CODE.find(([code]) => hasProblemCode(error, code));
  if (business !== undefined) return { [business[1]]: problemSentence(error) };
  const problem = problemFrom(error);
  if (problem?.code !== 'validation.failed') return null;
  const [name] = Object.keys(problem.errors);
  const field = name === undefined ? undefined : SERVER_FIELD[name];
  return field === undefined ? null : { [field]: problemSentence(error) };
}

interface Props extends PartyDialogProps {
  readonly establishment: Establishment;
  readonly site: FillingSite;
  readonly mode: FillingZoneDialogMode;
}

/**
 * «Añadir zona» y «Editar zona» (PROP-MDM-005 §3.4, F-08 y F-09): código (solo al añadir; único en el lugar), nombre,
 * capacidad (no supera la del lugar, `INV-PTY-26`) y observaciones. La zona no repite ubicación, horario ni condiciones:
 * valen las del lugar. `412` con «Recargar y revisar»; `409` y `422` en su campo.
 */
export function FillingZoneDialog({ party, cache, onClose, establishment, site, mode }: Props) {
  const T = D.zone;
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(party.version, cache);
  const editing = mode.kind === 'edit' ? mode.zone : null;
  const [initial] = useState(() => (editing === null ? emptyFillingZoneDraft() : draftFromFillingZone(editing)));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  const rules = { takenCodes: editing === null ? new Set(site.zones.map((zone) => zone.code)) : null, siteMax: site.maxSimultaneousContainers };
  const normalizedCode = normalizeFillingCode(draft.code);

  function localErrors(): Errors {
    const issues = validateFillingZoneDraft(draft, rules);
    return Object.fromEntries(
      FILLING_ZONE_FIELDS.flatMap((field) => {
        const issue = issues[field];
        return issue === undefined ? [] : [[field, fillingZoneFieldMessage(field, issue)]];
      }),
    );
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const ref = { partyId: party.id, establishmentId: establishment.id, fillingSiteId: site.id };
    const outcome = await attemptWrite(() =>
      editing === null
        ? gateway.addFillingZone(ref, toAddFillingZoneRequest(draft), loaded.version)
        : gateway.changeFillingZone({ ...ref, zoneId: editing.id }, toFillingZoneInput(draft), loaded.version),
    );
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: editing === null ? T.added(normalizedCode) : D.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(editing === null ? 'F-08' : 'F-09', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<FillingZoneDraft>, field: FillingZoneField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== field)));
  }

  function blur(field: FillingZoneField): void {
    const message = localErrors()[field];
    if (message !== undefined) setErrors((previous) => ({ ...previous, [field]: message }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    if ((await loaded.reload()) === null) return;
    if (!keepDraft) setDraft(initial);
    submit.dismiss();
  }

  const id = (field: FillingZoneField) => `${formId}-${field}`;
  const summary = FILLING_ZONE_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });

  return (
    <FormSheet
      title={editing === null ? T.addTitle(site.code) : T.editTitle(editing.code)}
      formId={formId}
      submitLabel={editing === null ? T.addSubmit : D.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isFillingZoneDraftDirty(initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            context={{ notFoundSubject: editing === null ? 'el lugar de llenado' : 'la zona de llenado' }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      {editing === null ? (
        <TextField
          fieldId={id('code')}
          data-autofocus=""
          label={T.code}
          required
          autoComplete="off"
          spellCheck={false}
          value={draft.code}
          maxLength={50}
          readOnly={submit.pending}
          help={normalizedCode !== '' && normalizedCode !== draft.code ? D.codePreview(normalizedCode) : T.codeHelp}
          error={errors.code}
          onChange={(event) => change({ code: event.target.value }, 'code')}
          onBlur={() => blur('code')}
        />
      ) : (
        <TextField fieldId={id('code')} label={T.code} value={editing.code} readOnly help={D.codeFixed} />
      )}
      <TextField
        fieldId={id('name')}
        {...(editing === null ? {} : { 'data-autofocus': '' })}
        label={T.name}
        required
        autoComplete="off"
        value={draft.name}
        maxLength={200}
        readOnly={submit.pending}
        help={T.nameHelp}
        error={errors.name}
        onChange={(event) => change({ name: event.target.value }, 'name')}
        onBlur={() => blur('name')}
      />
      <TextField
        fieldId={id('maxSimultaneousContainers')}
        label={T.capacity}
        inputMode="numeric"
        autoComplete="off"
        value={draft.maxSimultaneousContainers}
        maxLength={4}
        readOnly={submit.pending}
        help={T.capacityHelp(site.maxSimultaneousContainers)}
        error={errors.maxSimultaneousContainers}
        onChange={(event) => change({ maxSimultaneousContainers: event.target.value }, 'maxSimultaneousContainers')}
        onBlur={() => blur('maxSimultaneousContainers')}
      />
      <TextAreaField
        fieldId={id('observations')}
        label={T.observations}
        value={draft.observations}
        max={1000}
        currentValue={draft.observations}
        readOnly={submit.pending}
        error={errors.observations}
        onChange={(event) => change({ observations: event.target.value }, 'observations')}
        onBlur={() => blur('observations')}
      />
    </FormSheet>
  );
}

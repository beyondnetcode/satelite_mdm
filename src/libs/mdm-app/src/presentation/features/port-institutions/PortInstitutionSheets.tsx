import { hasProblemCode, type MdmErrorCode, type PortInstitution } from '@mdm/contracts';
import { Button, DetailsSheet, ErrorSummary, InlineNotice, TextField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import type { PortInstitutionCache } from '../../../application/port-institution-queries.ts';
import {
  EMPTY_PORT_INSTITUTION_DRAFT,
  PORT_INSTITUTION_FIELDS,
  changeDraftOf,
  changeRequestOf,
  createRequestOf,
  draftCode,
  gisisPlaceholder,
  normalizeSuffixInput,
  validateNewPortInstitution,
  validatePortInstitutionChange,
  withPicked,
  type NewPortInstitutionDraft,
  type PortInstitutionChangeDraft,
  type PortInstitutionField,
  type PortInstitutionIssues,
} from '../../../domain/port-institution-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { InstitutionPicker, SeaportPicker, institutionLabel, portLabel } from './PortInstitutionPickers.tsx';
import { PORT_INSTITUTION_COLUMNS as C, PORT_INSTITUTION_FORM_TEXTS as F, PORT_INSTITUTION_TEXTS as T, issueText } from './texts.ts';

type FieldErrors = Partial<Record<PortInstitutionField, string>>;

function messagesOf(issues: PortInstitutionIssues): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of PORT_INSTITUTION_FIELDS) {
    const issue = issues[field];
    if (issue !== undefined) errors[field] = issueText(field, issue);
  }
  return errors;
}

/** Ids de los campos, para que el resumen de errores lleve a cada uno. */
function useFieldIds(): Readonly<Record<PortInstitutionField, string>> {
  const base = useId();
  return { port: `${base}-port`, institution: `${base}-institution`, suffix: `${base}-suffix`, description: `${base}-description`, gisisNumber: `${base}-gisis` };
}

function summaryOf(errors: FieldErrors, ids: Readonly<Record<PortInstitutionField, string>>) {
  return PORT_INSTITUTION_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: ids[field], message }];
  });
}

/** El campo al que pertenece cada rechazo del servidor (§3.3): se muestra junto a él, sin cerrar ni perder lo escrito. */
const FIELD_OF: ReadonlyArray<readonly [MdmErrorCode, PortInstitutionField]> = [
  ['logistics.port_institution.port_unknown', 'port'],
  ['logistics.port_institution.port_inactive', 'port'],
  ['logistics.port_institution.institution_unknown', 'institution'],
  ['logistics.port_institution.institution_not_eligible', 'institution'],
  ['logistics.code_invalid', 'suffix'],
  ['logistics.port_institution.code_port_mismatch', 'suffix'],
  ['logistics.code_not_unique', 'suffix'],
  ['logistics.port_institution.gisis_invalid', 'gisisNumber'],
  ['logistics.port_institution.gisis_port_mismatch', 'gisisNumber'],
  ['logistics.port_institution.gisis_not_unique', 'gisisNumber'],
];

/** El rechazo del servidor que pertenece a un campo, con su texto; `null` si no es de ninguno. */
export function fieldRejection(error: unknown): FieldErrors | null {
  const field = FIELD_OF.find(([code]) => hasProblemCode(error, code))?.[1];
  return field === undefined ? null : { [field]: problemSentence(error) };
}

/** La asociación existente del par (`409` duplicate): la que se invita a reactivar o a ver. `null` si no se encontró. */
type Existing = Pick<PortInstitution, 'code' | 'status' | 'version'> | 'unknown';

interface NewProps {
  readonly cache: PortInstitutionCache;
  readonly onClose: () => void;
  /** Tras crear o reactivar, la lista busca esa asociación. */
  readonly onShow: (code: string) => void;
}

/**
 * «Nueva asociación» (PROP-MDM-008 §6; PI-02 con `logistics.maintain`): puerto y institución por combobox; al elegir los dos
 * se completan el código (prefijo fijo del UN/LOCODE y sufijo editable) y la descripción. El GISIS es opcional. Los errores
 * del servidor se muestran junto a su campo; el par repetido invita a reactivar o ver la asociación existente.
 */
export function NewPortInstitutionSheet({ cache, onClose, onShow }: NewProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const ids = useFieldIds();
  const [draft, setDraft] = useState<NewPortInstitutionDraft>(EMPTY_PORT_INSTITUTION_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [existing, setExisting] = useState<Existing | null>(null);
  const [reactivating, setReactivating] = useState(false);
  const saved = useRef(false);
  const code = draftCode(draft);
  const unLocode = draft.port?.unLocode ?? null;
  const change = (next: NewPortInstitutionDraft, field: PortInstitutionField): void => {
    setDraft(next);
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    if (field === 'port' || field === 'institution') setExisting(null);
  };

  /** La asociación del par, para ofrecer reactivarla o verla (PI-01 por institución: el filtro de UN/LOCODE es sobre la foto). */
  async function findExisting(placeId: string, partyId: string): Promise<Existing> {
    try {
      const page = await gateway.listPortInstitutions({ search: null, unLocode: null, institutionPartyId: partyId, status: null, limit: 200, cursor: null });
      return page.items.find((item) => item.port.placeId === placeId) ?? 'unknown';
    } catch (error: unknown) {
      logProblem('PI-01', error);
      return 'unknown';
    }
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    setExisting(null);
    const found = messagesOf(validateNewPortInstitution(draft));
    setErrors(found);
    const { port, institution } = draft;
    if (port === null || institution === null || Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = createRequestOf(draft, port, institution);
    const outcome = await attemptWrite(() => gateway.createPortInstitution(request));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.created(outcome.value.code) });
      onClose();
      onShow(outcome.value.code);
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (hasProblemCode(outcome.error, 'logistics.port_institution.duplicate')) {
      const match = await findExisting(port.placeId, institution.partyId);
      setExisting(match);
      setErrors({ institution: match === 'unknown' ? F.duplicateUnknown : match.status === 'Active' ? F.duplicateActive(match.code) : F.duplicateInactive(match.code) });
      return { kind: 'invalid' };
    }
    const rejection = fieldRejection(outcome.error);
    if (rejection !== null) {
      setErrors(rejection);
      return { kind: 'invalid' };
    }
    logProblem('PI-02', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  /** «Reactivar …» de la asociación existente del par (PI-05). */
  async function reactivate(target: Pick<PortInstitution, 'code' | 'version'>): Promise<void> {
    setReactivating(true);
    const outcome = await attemptWrite(() => gateway.activatePortInstitution(target.code, target.version));
    setReactivating(false);
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.reactivated(target.code) });
      onClose();
      onShow(target.code);
      return;
    }
    if (outcome.kind === 'rejected') logProblem('PI-05', outcome.error);
    setExisting('unknown');
    setErrors({ institution: outcome.kind === 'conflict' ? F.duplicateUnknown : problemSentence(outcome.error) });
  }

  const dirty = draft.port !== null || draft.institution !== null || draft.suffix !== '' || draft.description !== '' || draft.gisisNumber !== '';
  const summary = summaryOf(errors, ids);
  const busy = submit.pending || reactivating;

  return (
    <FormSheet
      title={F.newTitle}
      formId={formId}
      submitLabel={F.create}
      onSubmit={submit.submit}
      pending={busy}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} context={{ notFoundSubject: 'la asociación' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <SeaportPicker
        fieldId={ids.port}
        picked={draft.port}
        onPick={(port) => change(withPicked(draft, { port }), 'port')}
        error={errors.port}
        required
        readOnly={busy}
        includeInactive={false}
        initialFocus
      />
      <InstitutionPicker fieldId={ids.institution} picked={draft.institution} onPick={(institution) => change(withPicked(draft, { institution }), 'institution')} error={errors.institution} required readOnly={busy} />
      {existing !== null && existing !== 'unknown' && (
        <div className="-mt-2 flex flex-wrap gap-2">
          {existing.status === 'Inactive' ? (
            <Button variant="tonal" disabled={busy} aria-busy={reactivating} onClick={() => void reactivate(existing)}>
              {F.reactivateExisting(existing.code)}
            </Button>
          ) : (
            <Button
              variant="text"
              onClick={() => {
                onClose();
                onShow(existing.code);
              }}
            >
              {F.showExisting(existing.code)}
            </Button>
          )}
        </div>
      )}
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="mt-4 inline-flex h-6 min-w-16 items-center justify-center rounded-sm bg-surface-container-highest px-2 text-body-large tabular-nums" translate="no">
          {unLocode === null ? '·····-' : `${unLocode}-`}
        </span>
        <TextField
          fieldId={ids.suffix}
          className="flex-1"
          label={F.suffix}
          required
          value={draft.suffix}
          maxLength={14}
          autoComplete="off"
          spellCheck={false}
          readOnly={busy || draft.port === null}
          help={F.suffixHelp(code)}
          error={errors.suffix}
          onChange={(event) => change({ ...draft, suffix: normalizeSuffixInput(event.target.value) }, 'suffix')}
        />
      </div>
      <TextField
        fieldId={ids.description}
        label={F.description}
        value={draft.description}
        maxLength={200}
        readOnly={busy}
        help={F.descriptionHelp}
        error={errors.description}
        onChange={(event) => change({ ...draft, description: event.target.value }, 'description')}
      />
      <TextField
        fieldId={ids.gisisNumber}
        label={F.gisis}
        value={draft.gisisNumber}
        maxLength={10}
        autoComplete="off"
        spellCheck={false}
        placeholder={gisisPlaceholder(unLocode)}
        readOnly={busy}
        help={F.gisisHelp}
        error={errors.gisisNumber}
        onChange={(event) => change({ ...draft, gisisNumber: event.target.value.toUpperCase() }, 'gisisNumber')}
      />
    </FormSheet>
  );
}

interface EditProps {
  readonly item: PortInstitution;
  readonly cache: PortInstitutionCache;
  readonly onClose: () => void;
}

/** Dato de solo lectura de la hoja «Editar». */
function ReadOnlyValue({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div>
      <dt className="text-label-medium text-on-surface-variant">{label}</dt>
      <dd className="text-body-large break-words" translate="no">
        {value}
      </dd>
    </div>
  );
}

/**
 * «Editar» (PROP-MDM-008 §6; PI-04 con `If-Match`): descripción y GISIS. Puerto, institución y código se ven de solo lectura
 * (INV-PI-09). Ante `412`, aviso con «Recargar y revisar», que adopta la versión nueva sin pisar lo escrito.
 */
export function EditPortInstitutionSheet({ item, cache, onClose }: EditProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const ids = useFieldIds();
  const initial = changeDraftOf(item);
  const [draft, setDraft] = useState<PortInstitutionChangeDraft>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [version, setVersion] = useState(item.version);
  const [reloading, setReloading] = useState(false);
  const saved = useRef(false);
  const change = (next: PortInstitutionChangeDraft, field: PortInstitutionField): void => {
    setDraft(next);
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = messagesOf(validatePortInstitutionChange(draft, item.port.unLocode));
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.changePortInstitution(item.code, changeRequestOf(item.code, draft), version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: F.saved(item.code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const rejection = fieldRejection(outcome.error);
    if (rejection !== null) {
      setErrors(rejection);
      return { kind: 'invalid' };
    }
    logProblem('PI-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    setReloading(true);
    const fresh = await cache.reload(item.code);
    setReloading(false);
    if (fresh === null) return;
    setVersion(fresh.version);
    submit.dismiss();
  }

  const dirty = draft.description !== initial.description || draft.gisisNumber !== initial.gisisNumber;
  const summary = summaryOf(errors, ids);

  return (
    <FormSheet
      title={F.editTitle(item.code)}
      formId={formId}
      submitLabel={F.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={reloading} conflictText={F.conflict} context={{ notFoundSubject: 'la asociación' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <dl className="grid gap-3">
        <ReadOnlyValue label={F.readOnlyCode} value={item.code} />
        <ReadOnlyValue label={F.readOnlyPort} value={portLabel(item.port)} />
        <ReadOnlyValue label={F.readOnlyInstitution} value={institutionLabel(item.institution)} />
      </dl>
      <InlineNotice severity="info" title={F.fixedNote} />
      <TextField
        fieldId={ids.description}
        data-autofocus=""
        label={F.description}
        required
        value={draft.description}
        maxLength={200}
        readOnly={submit.pending}
        error={errors.description}
        onChange={(event) => change({ ...draft, description: event.target.value }, 'description')}
      />
      <TextField
        fieldId={ids.gisisNumber}
        label={F.gisis}
        value={draft.gisisNumber}
        maxLength={10}
        autoComplete="off"
        spellCheck={false}
        placeholder={gisisPlaceholder(item.port.unLocode)}
        readOnly={submit.pending}
        help={F.gisisHelp}
        error={errors.gisisNumber}
        onChange={(event) => change({ ...draft, gisisNumber: event.target.value.toUpperCase() }, 'gisisNumber')}
      />
    </FormSheet>
  );
}

interface DetailsProps {
  readonly item: PortInstitution;
  /** Avisos de la fila (puerto inactivo, institución no elegible), bajo los datos. */
  readonly children?: ReactNode;
  readonly onClose: () => void;
}

/**
 * «Ver» de quien no edita (sin `logistics.maintain`): los datos de la fila y de la hoja «Editar» en una hoja de detalles de
 * solo lectura (`DetailsSheet`), con los mismos formatos que la lista.
 */
export function PortInstitutionDetailsSheet({ item, children, onClose }: DetailsProps) {
  const items = [
    { label: C.code, value: item.code },
    { label: C.description, value: item.description },
    { label: C.port, value: portLabel(item.port) },
    { label: C.institution, value: institutionLabel(item.institution) },
    { label: C.gisis, value: item.gisisNumber ?? T.noGisis },
    { label: C.status, value: item.status === 'Active' ? T.active : T.inactive },
  ];
  return (
    <DetailsSheet title={F.viewTitle(item.code)} items={items} onClose={onClose}>
      {children}
    </DetailsSheet>
  );
}

import { hasProblemCode, normalizeFillingCode, problemFrom, type Establishment, type FillingSite, type FillingSiteKind } from '@mdm/contracts';
import { Checkbox, DateField, ErrorSummary, LoadError, LoadingBar, MultiMasterDataField, SelectField, TextAreaField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../../application/party-api.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { logisticsQueries } from '../../../../application/logistics-queries.ts';
import { mdmQueries } from '../../../../application/queries.ts';
import { useMdmSession } from '../../../../application/session-context.ts';
import { useToday } from '../../../../application/tenant-region.ts';
import {
  FILLING_SITE_FIELDS,
  dangerousGoodsFlagChange,
  dangerousGoodsOptions,
  draftFromFillingSite,
  emptyFillingSiteDraft,
  isFillingSiteDraftDirty,
  toFillingSiteInput,
  toOpenFillingSiteRequest,
  validateFillingSiteDraft,
  type FillingSiteDraft,
  type FillingSiteField,
} from '../../../../domain/filling-site-form.ts';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../../common/problem-text.ts';
import { LocationPicker } from '../../locations/LocationPicker.tsx';
import { FILLING_SITE_DIALOG_TEXTS as T, fillingSiteFieldMessage } from '../filling-site-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

/** Apertura (F-03) o cambio (F-04) de un lugar de llenado. */
export type FillingSiteDialogMode = { readonly kind: 'open' } | { readonly kind: 'edit'; readonly site: FillingSite };

type Errors = Partial<Record<FillingSiteField, string>>;

/** Campo del cuerpo (también `location.*`) → campo del formulario. */
const SERVER_FIELD: Readonly<Record<string, FillingSiteField>> = {
  code: 'code',
  name: 'name',
  kindCode: 'kindCode',
  validFrom: 'validFrom',
  validTo: 'validTo',
  // `mdm-api` pinta toda la ubicación en `location` (incompleta o fuera de rango): se marca en la latitud, el primer campo.
  location: 'latitude',
  'location.latitude': 'latitude',
  'location.longitude': 'longitude',
  'location.geofenceRadiusMeters': 'geofenceRadiusMeters',
  accessReference: 'accessReference',
  maxSimultaneousContainers: 'maxSimultaneousContainers',
  scheduleNotes: 'scheduleNotes',
  observations: 'observations',
  acceptedDangerousGoodsCodes: 'acceptedDangerousGoodsCodes',
};

/** Códigos de negocio y de forma (`400`, `409`, `422`) que se pintan en su campo; el resto, en el aviso del formulario. */
const FIELD_OF_CODE = [
  ['filling_site.code_not_unique', 'code'],
  ['filling_site.kind_not_supported', 'kindCode'],
  ['filling_zone.capacity_exceeds_site', 'maxSimultaneousContainers'],
  ['filling_site.dangerous_goods_not_accepted', 'acceptedDangerousGoodsCodes'],
  ['filling_site.dangerous_goods_unknown', 'acceptedDangerousGoodsCodes'],
  ['filling_site.dangerous_goods_inactive', 'acceptedDangerousGoodsCodes'],
  ['filling_site.location_not_found', 'locationId'],
  ['filling_site.location_not_usable', 'locationId'],
] as const;

function rejectionErrors(error: unknown): Errors | null {
  const business = FIELD_OF_CODE.find(([code]) => hasProblemCode(error, code));
  if (business !== undefined) return { [business[1]]: problemSentence(error) };
  // `400` `validation.failed`: un solo campo (también `location.*`); los rangos tienen su texto (`*_out_of_range`).
  const problem = problemFrom(error);
  if (problem?.code !== 'validation.failed') return null;
  const [name] = Object.keys(problem.errors);
  const field = name === undefined ? undefined : SERVER_FIELD[name];
  return field === undefined ? null : { [field]: problemSentence(error) };
}

interface FormProps extends PartyDialogProps {
  readonly establishment: Establishment;
  readonly mode: FillingSiteDialogMode;
  readonly kinds: readonly FillingSiteKind[];
  /** Lugares cargados del establecimiento: sus códigos ya están usados (`INV-PTY-21`). */
  readonly siblings: readonly FillingSite[];
}

interface DangerousGoodsFieldProps {
  readonly fieldId: string;
  readonly selection: readonly string[];
  /** El lugar que se edita (`null` al abrir): sus IMO se conservan aunque ya no se ofrezcan (§5.10). */
  readonly site: FillingSite | null;
  readonly today: string;
  readonly error: string | undefined;
  readonly onChange: (selection: readonly string[]) => void;
}

/**
 * «IMO admitidos (opcional)» (API-MDM-002 0.26.0 §5.10): los IMO activos y vigentes del catálogo de clases IMO,
 * `código · nombre` rotulados con su categoría, más los que el lugar ya tenía. El catálogo no bloquea el formulario: si
 * tarda, el campo espera; si falla, se dice con «Reintentar».
 */
function DangerousGoodsField({ fieldId, selection, site, today, error, onChange }: DangerousGoodsFieldProps) {
  const current = site?.acceptedDangerousGoodsCodes ?? [];
  const gateway = useMdmGateway();
  const divisions = useQuery(logisticsQueries.dangerousGoodsDivisions(gateway));
  const classes = useQuery(logisticsQueries.dangerousGoodsClasses(gateway));
  const failed = divisions.isError ? divisions : classes.isError ? classes : null;
  const ready = divisions.data !== undefined && classes.data !== undefined;
  const options = ready ? dangerousGoodsOptions(divisions.data.items, classes.data.items, today, current) : [];
  const keepsUnavailable = options.some((option) => option.unavailable && selection.includes(option.code));
  return (
    <div className="flex flex-col gap-1">
      <MultiMasterDataField
        fieldId={fieldId}
        label={T.acceptedDangerousGoods}
        options={options.map((option) => ({ id: option.code, name: T.dangerousGoodsOption(option) }))}
        selection={selection}
        onValueChange={onChange}
        loading={failed === null && !ready}
        emptyText={T.acceptedDangerousGoodsEmpty}
        help={keepsUnavailable ? `${T.acceptedDangerousGoodsHelp} ${T.acceptedDangerousGoodsUnavailable}` : T.acceptedDangerousGoodsHelp}
        error={error}
      />
      {failed !== null && <LoadError subject={T.loadingDangerousGoods} error={failed.error} onRetry={() => void failed.refetch()} />}
    </div>
  );
}

/**
 * «Abrir lugar de llenado» y «Editar lugar» (PROP-MDM-005 §3.4 y §4.2): código (solo al abrir, con su forma normalizada
 * a la vista), nombre, tipo del catálogo de solo lectura, condiciones (reefer, carga peligrosa, capacidad, horario,
 * acceso), ubicación opcional con su validación de rango y vigencia. El lugar hereda la dirección del establecimiento.
 * `412` con «Recargar y revisar»; `409`, `422` y los rangos en su campo.
 */
function FillingSiteForm({ party, cache, onClose, establishment, mode, kinds, siblings }: FormProps) {
  const gateway = useMdmGateway();
  // `mdm-api` aún no tiene el catálogo de clases IMO (G-801): allí solo se guarda la marca.
  const inPartyApi = useInPartyApiArea();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(party.version, cache);
  const editing = mode.kind === 'edit' ? mode.site : null;
  const [initial] = useState(() => (editing === null ? emptyFillingSiteDraft() : draftFromFillingSite(editing)));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  const today = useToday();
  const takenCodes = editing === null ? new Set(siblings.map((site) => site.code)) : null;
  const kindOptions = kinds.filter((kind) => kind.isActive || kind.code === editing?.kindCode).map((kind) => ({ id: kind.code, name: kind.name }));
  const inactiveKind = kinds.some((kind) => kind.code === draft.kindCode && !kind.isActive);
  const normalizedCode = normalizeFillingCode(draft.code);

  function localErrors(): Errors {
    const issues = validateFillingSiteDraft(draft, { today, takenCodes, zones: editing?.zones ?? [] });
    return Object.fromEntries(
      FILLING_SITE_FIELDS.flatMap((field) => {
        const issue = issues[field];
        return issue === undefined ? [] : [[field, fillingSiteFieldMessage(field, issue)]];
      }),
    );
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() =>
      editing === null
        ? gateway.openFillingSite(party.id, establishment.id, toOpenFillingSiteRequest(draft), loaded.version)
        : gateway.changeFillingSite({ partyId: party.id, establishmentId: establishment.id, fillingSiteId: editing.id }, toFillingSiteInput(draft, editing.locationId), loaded.version),
    );
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: editing === null ? T.opened(normalizedCode) : T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(editing === null ? 'F-03' : 'F-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<FillingSiteDraft>, ...fields: readonly FillingSiteField[]): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => !fields.some((field) => field === key))));
  }

  function blur(field: FillingSiteField): void {
    const message = localErrors()[field];
    if (message !== undefined) setErrors((previous) => ({ ...previous, [field]: message }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    if ((await loaded.reload()) === null) return;
    if (!keepDraft) setDraft(initial);
    submit.dismiss();
  }

  const id = (field: FillingSiteField) => `${formId}-${field}`;
  const summary = FILLING_SITE_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });
  const text = (field: 'name' | 'scheduleNotes' | 'accessReference', { label, help, maxLength, required = false }: { readonly label: string; readonly help: string; readonly maxLength: number; readonly required?: boolean }) => (
    <TextField
      fieldId={id(field)}
      label={label}
      required={required}
      autoComplete="off"
      value={draft[field]}
      maxLength={maxLength}
      readOnly={submit.pending}
      help={help}
      error={errors[field]}
      onChange={(event) => change({ [field]: event.target.value }, field)}
      onBlur={() => blur(field)}
    />
  );
  const decimal = (field: 'latitude' | 'longitude' | 'geofenceRadiusMeters' | 'maxSimultaneousContainers', label: string, help: string, whole: boolean) => (
    <TextField
      fieldId={id(field)}
      label={label}
      inputMode={whole ? 'numeric' : 'decimal'}
      autoComplete="off"
      spellCheck={false}
      value={draft[field]}
      maxLength={whole ? 4 : 12}
      readOnly={submit.pending}
      help={help}
      error={errors[field]}
      // Escribir un eje resuelve «van juntas» en el otro; el radio depende de los dos.
      onChange={(event) => change({ [field]: event.target.value }, field, ...(field === 'maxSimultaneousContainers' ? [] : (['latitude', 'longitude', 'geofenceRadiusMeters'] as const)))}
      onBlur={() => blur(field)}
    />
  );

  return (
    <FormSheet
      title={editing === null ? T.openTitle : T.editTitle(editing.code)}
      formId={formId}
      submitLabel={editing === null ? T.openSubmit : T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isFillingSiteDraftDirty(initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            context={{ notFoundSubject: editing === null ? 'el establecimiento' : 'el lugar de llenado' }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <p className="text-body-medium text-on-surface-variant">{T.establishment(establishment.code, establishment.name)}</p>
      {editing === null ? (
        <TextField
          fieldId={id('code')}
          data-autofocus=""
          label={T.code}
          required
          autoComplete="off"
          spellCheck={false}
          value={draft.code}
          maxLength={100}
          readOnly={submit.pending}
          help={normalizedCode !== '' && normalizedCode !== draft.code ? T.codePreview(normalizedCode) : T.codeHelp}
          error={errors.code}
          onChange={(event) => change({ code: event.target.value }, 'code')}
          onBlur={() => blur('code')}
        />
      ) : (
        <TextField fieldId={id('code')} label={T.code} value={editing.code} readOnly help={T.codeFixed} />
      )}
      {text('name', { label: T.name, help: T.nameHelp, maxLength: 200, required: true })}
      <SelectField
        fieldId={id('kindCode')}
        {...(editing === null ? {} : { 'data-autofocus': '' })}
        label={T.kind}
        required
        options={kindOptions}
        value={draft.kindCode}
        error={errors.kindCode}
        help={inactiveKind ? T.inactiveKind : T.kindHelp}
        onChange={(event) => change({ kindCode: event.target.value }, 'kindCode')}
      />
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-title-medium">{T.conditionsGroup}</legend>
        <Checkbox
          fieldId={`${formId}-acceptsReefer`}
          label={T.acceptsReefer}
          description={T.acceptsReeferHelp}
          checked={draft.acceptsReefer}
          readOnly={submit.pending}
          onChange={(checked) => change({ acceptsReefer: checked })}
        />
        <Checkbox
          fieldId={`${formId}-acceptsDangerousGoods`}
          label={T.acceptsDangerousGoods}
          checked={draft.acceptsDangerousGoods}
          readOnly={submit.pending}
          onChange={(checked) => change(dangerousGoodsFlagChange(checked), 'acceptedDangerousGoodsCodes')}
        />
        {draft.acceptsDangerousGoods && !inPartyApi && (
          <DangerousGoodsField
            fieldId={id('acceptedDangerousGoodsCodes')}
            selection={draft.acceptedDangerousGoodsCodes}
            site={editing}
            today={today}
            error={errors.acceptedDangerousGoodsCodes}
            onChange={(selection) => change({ acceptedDangerousGoodsCodes: selection }, 'acceptedDangerousGoodsCodes')}
          />
        )}
        {decimal('maxSimultaneousContainers', T.capacity, T.capacityHelp, true)}
        {text('scheduleNotes', { label: T.scheduleNotes, help: T.scheduleNotesHelp, maxLength: 500 })}
        {text('accessReference', { label: T.accessReference, help: T.accessReferenceHelp, maxLength: 300 })}
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-title-medium">{T.locationGroup}</legend>
        <p className="text-body-small text-on-surface-variant">{T.locationHelp}</p>
        <LocationPicker fieldId={id('locationId')} label={T.registeredSite} help={T.registeredSiteHelp} locationId={draft.locationId} readOnly={submit.pending} error={errors.locationId} onPick={(locationId) => change({ locationId }, 'locationId')} />
        {decimal('latitude', T.latitude, T.latitudeHelp, false)}
        {decimal('longitude', T.longitude, T.longitudeHelp, false)}
        {decimal('geofenceRadiusMeters', T.geofence, T.geofenceHelp, true)}
      </fieldset>
      <DateField
        fieldId={id('validFrom')}
        label={T.validFrom}
        help={T.validFromHelp}
        value={draft.validFrom}
        error={errors.validFrom}
        onValueChange={(value) => change({ validFrom: value }, 'validFrom', 'validTo')}
      />
      <DateField
        fieldId={id('validTo')}
        label={T.validTo}
        help={T.validToHelp}
        value={draft.validTo}
        error={errors.validTo}
        onValueChange={(value) => change({ validTo: value }, 'validTo')}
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

/** Carga el catálogo de tipos de lugar y los lugares del establecimiento (sus códigos) antes de abrir el formulario. */
export function FillingSiteDialog(props: PartyDialogProps & { readonly establishment: Establishment; readonly mode: FillingSiteDialogMode }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const kinds = useQuery(mdmQueries.fillingSiteKinds(gateway));
  const sites = useQuery(mdmQueries.fillingSites(gateway, role, { partyId: props.party.id, establishmentId: props.establishment.id }, null));
  if (kinds.data !== undefined && sites.data !== undefined) return <FillingSiteForm {...props} kinds={kinds.data.items} siblings={sites.data} />;
  const failed = kinds.isError ? kinds : sites.isError ? sites : null;
  return (
    <FormSheet
      title={props.mode.kind === 'edit' ? T.editTitle(props.mode.site.code) : T.openTitle}
      formId="mdm-lugar-llenado-cargando"
      submitLabel={props.mode.kind === 'open' ? T.openSubmit : T.save}
      onSubmit={(event) => event.preventDefault()}
      pending={false}
      disabled
      dirty={false}
      onClose={props.onClose}
    >
      {failed === null ? <LoadingBar subject={T.loadingKinds} /> : <LoadError subject={T.loadingKinds} error={failed.error} onRetry={() => void failed.refetch()} />}
    </FormSheet>
  );
}

import { hasProblemCode, type MdmErrorCode, type SiteLocation } from '@mdm/contracts';
import { DateField, ErrorSummary, InlineNotice, LoadError, LoadingBar, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useRef, type ReactNode } from 'react';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useLoadedItem } from '../../../application/loaded-item.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLadder } from '../../../application/place-ladder.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { siteLocationQueries, type SiteLocationCache } from '../../../application/site-location-queries.ts';
import { useTenantCountry, useToday } from '../../../application/tenant-region.ts';
import { type FieldIssue } from '../../../domain/field-rules.ts';
import {
  LOCATION_FIELDS,
  draftFromLocation,
  emptyLocationDraft,
  isLocationDraftDirty,
  isLocationPlaceRequired,
  similarQueryOf,
  toLocationInput,
  toRegisterLocationRequest,
  typeCoordinate,
  validateLocationDraft,
  type LocationDraft,
  type LocationField,
} from '../../../domain/site-location-form.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { fieldMessages, useDraftForm, type DraftForm, type FieldMessages } from '../../common/dialogs/use-draft-form.ts';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { ancestorIdsOf } from '../party/dialogs/site-dialog-model.ts';
import { PlaceCascade } from '../party/PlaceCascade.tsx';
import { LocationPicker, SimilarNotice, useSimilarLocations } from './LocationPicker.tsx';
import { PointProposalPanel } from './PointProposals.tsx';
import { LOCATION_FORM_TEXTS as F, PRECISION_NAMES, locationFieldMessage } from './texts.ts';

type Form = DraftForm<LocationDraft, LocationField>;
type TextKey = 'code' | 'name' | 'line1' | 'line2' | 'city' | 'region' | 'postalCode' | 'reference' | 'latitude' | 'longitude';

/** Campo del contrato → campo del formulario, donde no se llaman igual. */
const SERVER_FIELD: Readonly<Record<string, LocationField>> = {
  address: 'line1',
  'address.line1': 'line1',
  'address.line2': 'line2',
  'address.localityText': 'city',
  'address.administrativeAreaText': 'region',
  'address.postalCode': 'postalCode',
  'address.reference': 'reference',
  'point.latitude': 'latitude',
  'point.longitude': 'longitude',
};

const FIELD_OF_CODE: ReadonlyArray<readonly [MdmErrorCode, LocationField]> = [
  ['location.code_not_unique', 'code'],
  ['location.type_unknown', 'locationTypeCode'],
  ['location.address_cannot_be_removed', 'line1'],
  ['location.parent_not_found', 'parentLocationId'],
  ['location.parent_cycle', 'parentLocationId'],
  ['address.country_unknown', 'countryCode'],
  ['address.geo_place.not_found', 'geoPlaceId'],
  ['address.geo_place.not_active', 'geoPlaceId'],
  ['address.geo_place.country_mismatch', 'geoPlaceId'],
  ['address.geo_place.not_address_level', 'geoPlaceId'],
  ['address.geo_place.required', 'geoPlaceId'],
];

function contractField(name: string): LocationField | undefined {
  return SERVER_FIELD[name] ?? LOCATION_FIELDS.find((field) => field === name);
}

function rejectionOf(error: unknown): FieldMessages<LocationField> | null {
  const field = FIELD_OF_CODE.find(([code]) => hasProblemCode(error, code))?.[1];
  if (field !== undefined) return { [field]: problemSentence(error) };
  const invalid: { readonly field: string; readonly issue: FieldIssue } | null = serverFieldIssue(error);
  const target = invalid === null ? undefined : contractField(invalid.field);
  return invalid === null || target === undefined ? null : { [target]: locationFieldMessage(target, invalid.issue) };
}

interface PartProps {
  readonly form: Form;
  readonly busy: boolean;
}

function DraftText({ form, busy, field, label, help, required = false, max }: PartProps & { readonly field: TextKey; readonly label: string; readonly help?: string; readonly required?: boolean; readonly max: number }) {
  const coordinate = field === 'latitude' || field === 'longitude' ? field : null;
  return (
    <TextField
      fieldId={form.id(field)}
      label={label}
      required={required}
      autoComplete="off"
      value={form.draft[field]}
      maxLength={max}
      readOnly={busy}
      help={help}
      error={form.errors[field]}
      {...(coordinate !== null ? { inputMode: 'decimal' as const } : {})}
      onChange={(event) => form.change(coordinate === null ? { [field]: event.target.value } : typeCoordinate(form.draft, coordinate, event.target.value), field)}
      onBlur={() => form.blur(field)}
    />
  );
}

/** «Dónde está»: país, lugar y dirección. El país se fija al registrar. */
function WhereFields({ form, busy, creating, placeRequired }: PartProps & { readonly creating: boolean; readonly placeRequired: boolean }) {
  const { draft, errors, change, id } = form;
  const countryNameOf = useCountryName();
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-2 text-title-medium">{F.where}</legend>
      <p className="text-body-small text-on-surface-variant">{F.whereHelp}</p>
      {creating ? (
        <CountrySelect fieldId={id('countryCode')} label={F.country} required value={draft.countryCode} readOnly={busy} error={errors.countryCode} onChange={(countryCode) => change({ countryCode, geoPlaceId: '', ancestorIds: [] }, 'countryCode')} />
      ) : (
        <p id={id('countryCode')} className="text-body-medium">
          {F.countryFixed(countryNameOf(draft.countryCode))}
        </p>
      )}
      <PlaceCascade
        fieldId={id('geoPlaceId')}
        countryCode={draft.countryCode}
        selection={{ ancestorIds: draft.ancestorIds, geoPlaceId: draft.geoPlaceId }}
        onChange={(next) => change(next, 'geoPlaceId')}
        required={placeRequired}
        readOnly={busy}
        error={errors.geoPlaceId}
        previousText={null}
        freeFields={
          <>
            <DraftText form={form} busy={busy} field="region" label={F.region} max={100} />
            <DraftText form={form} busy={busy} field="city" label={F.city} max={100} />
          </>
        }
      />
      <DraftText form={form} busy={busy} field="line1" label={F.line1} max={200} />
      <DraftText form={form} busy={busy} field="line2" label={F.line2} max={200} />
      <DraftText form={form} busy={busy} field="postalCode" label={F.postalCode} max={20} />
      <DraftText form={form} busy={busy} field="reference" label={F.reference} max={200} />
    </fieldset>
  );
}

const PRECISIONS = ['Exact', 'Address', 'Locality', 'Area'] as const;

function PointFields({ form, busy }: PartProps) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-2 text-title-medium">{F.point}</legend>
      <PointProposalPanel
        draft={form.draft}
        initial={form.initial}
        busy={busy}
        onAccept={(patch) => {
          // Las coordenadas propuestas son válidas: lo que se decía de las anteriores ya no aplica.
          form.setErrors(Object.fromEntries(Object.entries(form.errors).filter(([field]) => field !== 'latitude' && field !== 'longitude')));
          form.change(patch, null);
        }}
        onKeepManual={(patch) => {
          form.change(patch, null);
          // El botón desaparece: el foco va al punto que se conserva.
          document.getElementById(form.id('latitude'))?.focus();
        }}
        onMissingAddress={() => form.setErrors({ ...form.errors, line1: locationFieldMessage('line1', { kind: 'required' }) })}
      />
      <p className="text-body-small text-on-surface-variant">{F.pointHelp}</p>
      <DraftText form={form} busy={busy} field="latitude" label={F.latitude} max={14} />
      <DraftText form={form} busy={busy} field="longitude" label={F.longitude} max={14} />
      <SelectField
        fieldId={form.id('precision')}
        label={F.precision}
        options={PRECISIONS.map((id) => ({ id, name: PRECISION_NAMES[id] }))}
        value={form.draft.precision}
        onChange={(event) => form.change({ precision: PRECISIONS.find((item) => item === event.target.value) ?? 'Address' }, null)}
      />
    </fieldset>
  );
}

function MoreFields({ form, busy, ownId }: PartProps & { readonly ownId: string | null }) {
  const { draft, errors, change, id } = form;
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-2 text-title-medium">{F.more}</legend>
      <LocationPicker
        fieldId={id('parentLocationId')}
        label={F.parent}
        locationId={draft.parentLocationId}
        accepts={(location) => location.id !== ownId}
        readOnly={busy}
        error={errors.parentLocationId}
        onPick={(parentLocationId) => change({ parentLocationId }, 'parentLocationId')}
      />
      <DateField fieldId={id('validFrom')} label={F.validFrom} help={F.validFromHelp} value={draft.validFrom} error={errors.validFrom} onValueChange={(validFrom) => change({ validFrom }, 'validFrom')} />
      <DateField fieldId={id('validTo')} label={F.validTo} value={draft.validTo} error={errors.validTo} onValueChange={(validTo) => change({ validTo }, 'validTo')} />
    </fieldset>
  );
}

interface SheetProps {
  /** `null`: se registra una nueva. */
  readonly item: SiteLocation | null;
  readonly cache: SiteLocationCache;
  readonly onClose: () => void;
  /** Tras registrar, la lista la busca. */
  readonly onShow: (code: string) => void;
}

interface FormProps extends SheetProps {
  readonly ancestorIds: readonly string[];
  readonly types: ReadonlyArray<{ readonly id: string; readonly name: string }>;
}

/** Cuántas sedes la usan: corregir la dirección les llega a todas. Un lugar de llenado no cuenta: su dirección es la de su sede. */
function UsesNotice({ locationId }: { readonly locationId: string }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const uses = useQuery(siteLocationQueries.uses(gateway, role, locationId));
  const count = uses.data?.items.filter((use) => use.kind === 'ESTABLISHMENT').length ?? 0;
  return count === 0 ? null : <InlineNotice severity="info" title={F.usedBy(count)} />;
}

function LocationForm({ item, cache, onClose, onShow, ancestorIds, types }: FormProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const tenantCountry = useTenantCountry();
  const saved = useRef(false);
  const today = useToday();
  const loaded = useLoadedItem<SiteLocation>(item?.version ?? 0, () => (item === null ? Promise.resolve(null) : cache.reload(item.id)));
  const rulesFor = (countryHasLadder: boolean) => ({ creating: item === null, countryHasLadder, hadAddress: item !== null && item.address !== null });
  const messagesOf = (draft: LocationDraft, hasLadder: boolean) => fieldMessages(LOCATION_FIELDS, validateLocationDraft(draft, rulesFor(hasLadder), today), locationFieldMessage);
  const form = useDraftForm<LocationDraft, LocationField>({
    initial: () => (item === null ? emptyLocationDraft(tenantCountry) : draftFromLocation(item, ancestorIds)),
    // Al salir de un campo no hace falta la escalera del país: solo decide si el lugar es obligatorio, y eso se mira al enviar.
    validate: (draft) => messagesOf(draft, false),
    order: LOCATION_FIELDS,
  });
  const { draft, errors, change, id } = form;
  const hasLadder = useLadder(draft.countryCode).kind === 'levels';
  const similar = useSimilarLocations(similarQueryOf(draft, item?.id ?? null));

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = messagesOf(draft, hasLadder);
    form.setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const request = toRegisterLocationRequest(draft);
    const outcome = await attemptWrite<unknown>(() => (item === null ? gateway.registerSiteLocation(request) : gateway.changeSiteLocation(item.id, toLocationInput(draft, item), loaded.version)));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: item === null ? F.created(request.code) : F.saved(item.code) });
      onClose();
      if (item === null) onShow(request.code);
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const rejection = rejectionOf(outcome.error);
    if (rejection !== null) {
      form.setErrors(rejection);
      return { kind: 'invalid' };
    }
    logProblem(item === null ? 'LO-02' : 'LO-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  const invalid = submit.state.kind === 'invalid' ? submit.state : null;
  const part = { form, busy: submit.pending };
  return (
    <FormSheet
      title={item === null ? F.newTitle : F.editTitle(item.code)}
      formId={form.formId}
      submitLabel={item === null ? F.create : F.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isLocationDraftDirty(form.initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={F.conflict} context={{ notFoundSubject: 'el sitio' }} />
          <ErrorSummary errors={invalid === null ? [] : form.summary} attempt={invalid?.attempt ?? 0} />
        </>
      }
    >
      {item !== null && <UsesNotice locationId={item.id} />}
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-title-medium">{F.data}</legend>
        {item === null ? <DraftText {...part} field="code" label={F.code} help={F.codeHelp} required max={100} /> : <p className="text-body-large tabular-nums">{F.immutableCode(item.code)}</p>}
        <DraftText {...part} field="name" label={F.name} required max={200} />
        <SelectField fieldId={id('locationTypeCode')} label={F.type} required options={types} value={draft.locationTypeCode} error={errors.locationTypeCode} onChange={(event) => change({ locationTypeCode: event.target.value }, 'locationTypeCode')} />
      </fieldset>
      <WhereFields {...part} creating={item === null} placeRequired={isLocationPlaceRequired(draft, rulesFor(hasLadder))} />
      <SimilarNotice similar={similar} />
      <PointFields {...part} />
      <MoreFields {...part} ownId={item?.id ?? null} />
    </FormSheet>
  );
}

function LoadingSheet({ title, onClose, children }: { readonly title: string; readonly onClose: () => void; readonly children: ReactNode }) {
  return (
    <FormSheet title={title} formId="mdm-sitio-cargando" submitLabel={F.save} onSubmit={(event) => event.preventDefault()} pending={false} disabled dirty={false} onClose={onClose}>
      {children}
    </FormSheet>
  );
}

/** Registrar (LO-02) o editar (LO-04) un sitio. Carga antes los tipos y, al editar, su lugar para precargar la cascada. */
export function LocationSheet(props: SheetProps) {
  const { item, onClose } = props;
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const placeId = item?.geoPlaceId ?? null;
  const types = useQuery(siteLocationQueries.types(gateway, role));
  const place = useQuery({ queryKey: ['mdm', role, 'geo', 'place', placeId], queryFn: ({ signal }) => gateway.getPlace(placeId ?? '', { signal }), enabled: placeId !== null });
  if (types.data !== undefined && (placeId === null || place.data !== undefined)) {
    const options = types.data.items.map((type) => ({ id: type.code, name: type.name }));
    // Un tipo retirado se conserva en el sitio que ya lo tiene.
    const kept = item === null || options.some((option) => option.id === item.locationTypeCode) ? [] : [{ id: item.locationTypeCode, name: item.locationTypeCode }];
    return <LocationForm {...props} ancestorIds={ancestorIdsOf(place.data)} types={[...options, ...kept]} />;
  }
  const failed = types.isError ? types : place.isError ? place : null;
  return (
    <LoadingSheet title={item === null ? F.newTitle : F.editTitle(item.code)} onClose={onClose}>
      {failed === null ? <LoadingBar subject={F.loading} /> : <LoadError subject={F.loading} error={failed.error} onRetry={() => void failed.refetch()} />}
    </LoadingSheet>
  );
}

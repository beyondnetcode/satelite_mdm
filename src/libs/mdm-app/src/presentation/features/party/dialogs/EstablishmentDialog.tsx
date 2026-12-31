import { hasProblemCode, type EstablishmentKind } from '@mdm/contracts';
import { Checkbox, ErrorSummary, LoadError, LoadingBar, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { useAddressFormat, useLadder } from '../../../../application/place-ladder.ts';
import { mdmQueries } from '../../../../application/queries.ts';
import { useMdmSession } from '../../../../application/session-context.ts';
import { siteLocationQueries } from '../../../../application/site-location-queries.ts';
import { useTenantCountry } from '../../../../application/tenant-region.ts';
import {
  ESTABLISHMENT_DRAFT_FIELDS,
  draftFromEstablishment,
  emptyEstablishmentDraft,
  establishmentRulesFor,
  findActivePrincipal,
  hasTaxEstablishmentCode,
  countryPatch,
  isEstablishmentDraftDirty,
  isFormatRequired,
  isPlaceRequired,
  normalizeCountry,
  textLimit,
  validateEstablishmentDraft,
  type EstablishmentDraft,
  type EstablishmentDraftField,
  type SiteRecord,
} from '../../../../domain/establishment-form.ts';
import { placeSelectionOf } from '../../../../domain/location-form.ts';
import { organizationCountryOf } from '../../../../domain/party-policy.ts';
import { fieldMessage } from '../../../common/field-messages.ts';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../../common/problem-text.ts';
import { serverFieldIssue } from '../../../common/server-fields.ts';
import { PlaceCascade } from '../PlaceCascade.tsx';
import { DIALOG_TEXTS as T } from '../texts.ts';
import { AbroadNotice, CountryField, SuggestionNotice } from './EstablishmentAddressParts.tsx';
import { PurposesField } from './PurposesField.tsx';
import { SimilarSites, SiteChoice } from './SiteChoice.tsx';
import type { PartyDialogProps } from './party-dialog.ts';
import {
  KIND,
  ancestorIdsOf,
  catalogRejection,
  draftFieldOf,
  previousAddressText,
  retiredKindOf,
  useLegacySuggestion,
  type EstablishmentDialogMode,
  type Errors,
  type LegacySuggestion,
  type SiteDialogTexts,
  type SiteOwner,
  type TextFieldName,
  writeSite,
} from './site-dialog-model.ts';


/** Textos del establecimiento de la organización (D-MDM-05). */
const ESTABLISHMENT_DIALOG_TEXTS: SiteDialogTexts = {
  openTitle: T.openEstablishmentTitle,
  editTitle: T.editEstablishmentTitle,
  opened: T.establishmentOpened,
  codeHelp: T.codeHelp,
  principalHelp: T.principalHelp,
};

interface FormProps {
  readonly owner: SiteOwner;
  readonly onClose: () => void;
  readonly mode: EstablishmentDialogMode;
  readonly kinds: readonly EstablishmentKind[];
  /** Lugares de los niveles superiores del lugar de la sede que se edita (de la ficha del lugar). */
  readonly ancestorIds: readonly string[];
  /** Lugar resuelto del ubigeo guardado de una sede sin lugar (U8), o `null`. */
  readonly suggestion: LegacySuggestion;
}

/** Lo que el país pide para una dirección (escalera y formato, CO-05 y CO-08) y cómo llama a sus partes. */
function useCountryAddress(country: string) {
  // G-781: el lugar es obligatorio porque la escalera del país lo pide, no porque el país sea «PE».
  const ladder = useLadder(country);
  const format = useAddressFormat(country);
  // Un país con formato propio nombra sus partes; el genérico usa los textos de la interfaz.
  const own = format?.isGeneric === false ? format.labels : null;
  return {
    countryHasLadder: ladder.kind === 'levels',
    requiredFields: format?.requiredFields ?? [],
    labels: own === null ? { region: T.region, city: T.city, postalCode: T.postalCode } : { region: own.administrativeArea, city: own.locality, postalCode: own.postalCode },
  };
}

/**
 * Anexo SUNAT del borrador (D-100): si se muestra y el borrador que se valida y se envía. Lo escrito antes de pasar a un
 * país sin anexo no viaja; si se vuelve a Perú, sigue ahí. El país es el de la dirección o el del sitio registrado.
 */
function useTaxCode(draft: EstablishmentDraft, initial: EstablishmentDraft) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [saved, setSaved] = useState(initial.taxEstablishmentCode);
  const site = useQuery({ ...siteLocationQueries.item(gateway, role, draft.locationId), enabled: draft.usesLocation && draft.locationId !== '' });
  const country = (draft.usesLocation ? site.data?.countryCode : undefined) ?? draft.countryCode;
  const shown = hasTaxEstablishmentCode(country, saved);
  return { shown, setSaved, effective: shown ? draft : { ...draft, taxEstablishmentCode: '' } };
}

/** Aviso de que ya hay otro principal. Un inactivo marcado no choca hasta reactivarlo (`INV-PTY-09` cuenta los activos). */
function principalWarningOf(draft: EstablishmentDraft, principal: SiteRecord | undefined, editing: SiteRecord | null): string | undefined {
  const clashes = draft.isPrincipal && (editing === null || editing.isActive);
  return clashes && principal !== undefined ? T.principalWarning(principal.code) : undefined;
}

interface OwnAddressProps {
  readonly owner: SiteOwner;
  readonly draft: EstablishmentDraft;
  readonly errors: Errors;
  readonly rules: ReturnType<typeof establishmentRulesFor>;
  readonly address: ReturnType<typeof useCountryAddress>;
  readonly country: string;
  readonly suggestion: FormProps['suggestion'];
  readonly pending: boolean;
  readonly id: (field: EstablishmentDraftField) => string;
  readonly text: (field: TextFieldName, label: string, extra?: Omit<ComponentProps<typeof TextField>, 'label'>) => ReactNode;
  readonly change: (next: Partial<EstablishmentDraft>, field: EstablishmentDraftField) => void;
  readonly changeCountry: (value: string) => void;
}

/** La dirección escrita aquí, con el formato de su país, cuando no se usa un sitio registrado. */
function OwnAddress({ owner, draft, errors, rules, address, country, suggestion, pending, id, text, change, changeCountry }: OwnAddressProps) {
  if (draft.usesLocation) return null;
  return (
    <>
      <CountryField fieldId={id('countryCode')} country={country} owner={owner} pending={pending} error={errors.countryCode} onChange={changeCountry} />
      <AbroadNotice country={country} owner={owner} />
      <SuggestionNotice suggestion={suggestion} geoPlaceId={draft.geoPlaceId} />
      <PlaceCascade
        fieldId={id('geoPlaceId')}
        countryCode={country}
        selection={{ ancestorIds: draft.ancestorIds, geoPlaceId: draft.geoPlaceId }}
        onChange={(next) => change(next, 'geoPlaceId')}
        required={isPlaceRequired(rules)}
        readOnly={pending}
        error={errors.geoPlaceId}
        previousText={previousAddressText(draft)}
        freeFields={
          <>
            {text('region', address.labels.region, { required: isFormatRequired(draft, rules, 'region'), autoComplete: 'address-level1' })}
            {text('city', address.labels.city, { required: isFormatRequired(draft, rules, 'city'), autoComplete: 'address-level2' })}
          </>
        }
      />
      {text('line1', T.line1, { required: true, autoComplete: 'address-line1' })}
      {text('line2', T.line2, { autoComplete: 'address-line2' })}
      {text('postalCode', address.labels.postalCode, { required: isFormatRequired(draft, rules, 'postalCode'), autoComplete: 'postal-code' })}
      {text('reference', T.reference, { autoComplete: 'off' })}
      <SimilarSites owner={owner} draft={draft} onUse={(locationId) => change({ usesLocation: true, locationId }, 'locationId')} />
    </>
  );
}

/**
 * D-MDM-05 «Abrir o editar establecimiento» (US-MDM-009; UX-MDM-001 §4.4 y §5.6; UI-MDM-001 §3.5): grupo
 * «Establecimiento» (código solo al abrir —después es inmutable—, tipo de C-03 con `isSupported`, nombre, anexo SUNAT
 * en Perú (D-100) y «Principal», con aviso que nombra al principal actual) y grupo «Ubicación» con `autocomplete`: el país primero,
 * de solo lectura con «Cambiar país» (D-1056), y después la cascada y las líneas. `principal_exists` y el código
 * repetido se pintan en su campo.
 */
function EstablishmentForm({ owner, onClose, mode, kinds, ancestorIds, suggestion }: FormProps) {
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(owner.version, owner);
  const creating = mode.kind === 'open';
  const editing = mode.kind === 'edit' ? mode.establishment : null;
  const [initial] = useState(() =>
    editing === null ? emptyEstablishmentDraft(owner.defaultCountryCode, owner.defaultPlace) : draftFromEstablishment(editing, ancestorIds, suggestion),
  );
  const [draft, setDraft] = useState(initial);
  const taxCode = useTaxCode(draft, initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  // Solo los admitidos en la primera entrega (sin almacén, G-547); al editar, se conserva el tipo vigente aunque no lo sea.
  const options = kinds.filter((kind) => kind.isSupported || kind.code === editing?.kindCode).map((kind) => ({ id: kind.code, name: kind.name }));
  const principal = findActivePrincipal(owner.sites, editing?.id ?? null);
  const country = normalizeCountry(draft.countryCode);
  const address = useCountryAddress(country);
  const rules = establishmentRulesFor(owner.sites, editing, address);
  const retiredKindCode = retiredKindOf(editing, kinds);

  function localErrors(): Errors {
    const issues = validateEstablishmentDraft(taxCode.effective, rules);
    return Object.fromEntries(
      ESTABLISHMENT_DRAFT_FIELDS.flatMap((field) => {
        const issue = issues[field];
        return issue === undefined ? [] : [[field, fieldMessage(KIND[field], issue)]];
      }),
    );
  }

  /** Error del servidor → campo (UX-MDM-001 §6.1, «Dónde»); `null` si va en el aviso del formulario. */
  function rejectionErrors(error: unknown): Errors | null {
    if (hasProblemCode(error, owner.conflicts.codeNotUnique)) return { code: problemSentence(error) };
    if (hasProblemCode(error, owner.conflicts.principalExists)) {
      return { isPrincipal: problemSentence(error, principal === undefined ? {} : { principal: { code: principal.code, name: principal.name } }) };
    }
    if (hasProblemCode(error, 'establishment.purpose_default_exists')) return { purposes: problemSentence(error) };
    const catalogOrPlace = catalogRejection(error);
    if (catalogOrPlace !== null) return catalogOrPlace;
    const invalid = serverFieldIssue(error);
    const field = invalid === null ? undefined : draftFieldOf(invalid.field);
    return invalid === null || field === undefined ? null : { [field]: fieldMessage(KIND[field], invalid.issue) };
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => writeSite(owner, taxCode.effective, { editing, version: loaded.version }));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await owner.afterWrite();
      snackbar.show({ text: creating ? owner.texts.opened : T.establishmentSaved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(creating ? owner.operations.open : owner.operations.change, outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<EstablishmentDraft>, field: EstablishmentDraftField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  /**
   * Otro país, otra escalera: lo elegido en la cascada ya no vale. Elegir el mismo país no toca la cascada: al editar
   * sin cambiar el país no se revalida el lugar (G-778).
   */
  function changeCountry(value: string): void {
    change(countryPatch(draft, value), 'countryCode');
    change({}, 'geoPlaceId');
  }

  function blur(field: EstablishmentDraftField): void {
    const message = localErrors()[field];
    if (message !== undefined) setErrors((previous) => ({ ...previous, [field]: message }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft) {
      const current = editing === null ? undefined : fresh.sites.find((item) => item.id === editing.id);
      const next = current === undefined ? initial : draftFromEstablishment(current, ancestorIds, suggestion);
      setDraft(next);
      taxCode.setSaved(next.taxEstablishmentCode);
    }
    submit.dismiss();
  }

  const id = (field: EstablishmentDraftField) => `${formId}-${field}`;
  const summary = ESTABLISHMENT_DRAFT_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });
  const dirty = isEstablishmentDraftDirty(initial, draft);

  /** Campo de texto del borrador, con su error, su límite y lo común. */
  function text(field: TextFieldName, label: string, extra: Omit<ComponentProps<typeof TextField>, 'label'> = {}, autofocus = false) {
    const limit = textLimit(field);
    return (
      <TextField
        fieldId={id(field)}
        label={label}
        value={draft[field]}
        maxLength={limit}
        readOnly={submit.pending}
        error={errors[field]}
        onChange={(event) => change({ [field]: event.target.value }, field)}
        onBlur={() => blur(field)}
        {...extra}
        {...(autofocus ? { 'data-autofocus': '' } : {})}
      />
    );
  }

  return (
    <FormSheet
      title={editing === null ? owner.texts.openTitle : owner.texts.editTitle(editing.code)}
      formId={formId}
      submitLabel={creating ? T.openSubmit : T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            context={{ notFoundSubject: 'el establecimiento' }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-title-medium">{T.establishmentGroup}</legend>
        {editing === null ? (
          text('code', T.establishmentCode, { required: true, autoComplete: 'off', help: owner.texts.codeHelp }, true)
        ) : (
          <p className="text-body-large tabular-nums">{T.immutableCode(editing.code)}</p>
        )}
        <SelectField
          fieldId={id('kindCode')}
          label={T.establishmentKind}
          required
          options={options}
          value={draft.kindCode}
          error={errors.kindCode}
          onChange={(event) => change({ kindCode: event.target.value }, 'kindCode')}
          help={draft.kindCode === retiredKindCode ? T.retiredKind : undefined}
          {...(editing === null ? {} : { 'data-autofocus': '' })}
        />
        {text('name', T.establishmentName, { required: true, autoComplete: 'off' })}
        {taxCode.shown && text('taxEstablishmentCode', T.taxCode, { inputMode: 'numeric', autoComplete: 'off', help: T.taxCodeHelp, maxLength: 4 })}
        <Checkbox
          fieldId={id('isPrincipal')}
          label={T.isPrincipal}
          checked={draft.isPrincipal}
          readOnly={submit.pending}
          error={errors.isPrincipal}
          description={principalWarningOf(draft, principal, editing) ?? owner.texts.principalHelp}
          onChange={(checked) => change({ isPrincipal: checked }, 'isPrincipal')}
        />
        <PurposesField
          fieldId={id('purposes')}
          purposes={draft.purposes}
          owner={owner}
          editing={editing}
          pending={submit.pending}
          error={errors.purposes}
          onChange={(purposes) => change({ purposes }, 'purposes')}
        />
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-title-medium">{T.addressGroup}</legend>
        <SiteChoice fieldId={id('locationId')} owner={owner} draft={draft} editing={editing} pending={submit.pending} error={errors.locationId} onChange={(next) => change(next, 'locationId')} />
        <OwnAddress {...{ owner, draft, errors, rules, address, country, suggestion, id, text, change, changeCountry }} pending={submit.pending} />
      </fieldset>
    </FormSheet>
  );
}

/** Carga los tipos de establecimiento (C-03) y, al editar una sede con lugar, el lugar, antes de abrir el formulario. */
function SiteDialog({ owner, mode, onClose }: { readonly owner: SiteOwner; readonly mode: EstablishmentDialogMode; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const kinds = useQuery(mdmQueries.establishmentKinds(gateway));
  // Al editar una sede con lugar, la ficha del lugar da los niveles superiores para precargar la cascada (PL-04).
  const placeId = mode.kind === 'edit' ? mode.establishment.address.geoPlaceId : null;
  const place = useQuery({
    queryKey: ['mdm', role, 'geo', 'place', placeId],
    queryFn: ({ signal }) => gateway.getPlace(placeId ?? '', { signal }),
    enabled: placeId !== null,
  });
  const legacy = useLegacySuggestion(mode);
  const title = mode.kind === 'edit' ? owner.texts.editTitle(mode.establishment.code) : owner.texts.openTitle;
  const placeReady = (placeId === null || place.data !== undefined) && !legacy.pending;
  if (kinds.data !== undefined && placeReady) {
    return <EstablishmentForm owner={owner} onClose={onClose} mode={mode} kinds={kinds.data.items} ancestorIds={ancestorIdsOf(place.data)} suggestion={legacy.suggestion} />;
  }
  return (
    <FormSheet
      title={title}
      formId="mdm-establecimiento-cargando"
      submitLabel={mode.kind === 'open' ? T.openSubmit : T.save}
      onSubmit={(event) => event.preventDefault()}
      pending={false}
      disabled
      dirty={false}
      onClose={onClose}
    >
      {kinds.isError ? (
        <LoadError subject={T.establishmentKindsSubject} error={kinds.error} onRetry={() => void kinds.refetch()} />
      ) : place.isError ? (
        <LoadError subject={T.placeLoadingSubject} error={place.error} onRetry={() => void place.refetch()} />
      ) : (
        <LoadingBar subject={T.establishmentKindsSubject} />
      )}
    </FormSheet>
  );
}

/** D-MDM-05 sobre la organización de la ficha (P-18, P-19). */
export function EstablishmentDialog({ party, cache, onClose, mode }: PartyDialogProps & { readonly mode: EstablishmentDialogMode }) {
  const gateway = useMdmGateway();
  const tenantCountry = useTenantCountry();
  const owner = useMemo<SiteOwner>(
    () => ({
      // D-1056 y D-1057: la sede nace en el país de la organización y, si tiene ubicación, con su cascada precargada.
      ...siteDefaultsOf(party, tenantCountry),
      version: party.version,
      sites: party.establishments,
      reload: async () => {
        const fresh = await cache.reload();
        return { version: fresh.version, sites: fresh.establishments };
      },
      afterWrite: cache.afterWrite,
      open: (request, ifMatch) => gateway.openEstablishment(party.id, request, ifMatch),
      change: (siteId, input, ifMatch) => gateway.changeEstablishment(party.id, siteId, input, ifMatch),
      located: {
        open: (request, ifMatch) => gateway.openEstablishment(party.id, request, ifMatch),
        change: (siteId, input, ifMatch) => gateway.changeEstablishment(party.id, siteId, input, ifMatch),
      },
      operations: { open: 'P-18', change: 'P-19' },
      conflicts: { codeNotUnique: 'establishment.code_not_unique', principalExists: 'establishment.principal_exists' },
      texts: ESTABLISHMENT_DIALOG_TEXTS,
      offersPurposes: true,
    }),
    [party, cache, gateway, tenantCountry],
  );
  return <SiteDialog owner={owner} mode={mode} onClose={onClose} />;
}

/**
 * País y lugar con los que nace una sede nueva de la organización: el país de su ubicación (D-1057) o el del primario
 * vigente (D-1056), y el lugar de su ubicación si lo tiene; sin país, el del tenant (D-070) y la cascada vacía.
 */
function siteDefaultsOf(party: PartyDialogProps['party'], tenantCountry: string): Pick<SiteOwner, 'defaultCountryCode' | 'defaultCountryOrigin' | 'defaultPlace'> {
  const country = organizationCountryOf(party);
  if (country === null) return { defaultCountryCode: tenantCountry, defaultCountryOrigin: 'fallback', defaultPlace: null };
  const place = placeSelectionOf(party.location);
  return {
    defaultCountryCode: country.code,
    defaultCountryOrigin: 'organization',
    defaultPlace: place.placeId === '' ? null : { ancestorIds: place.ancestorIds, geoPlaceId: place.placeId },
  };
}

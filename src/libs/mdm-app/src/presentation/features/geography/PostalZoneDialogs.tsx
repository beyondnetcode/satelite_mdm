import type { PlaceRef, PostalZone } from '@mdm/contracts';
import { DateField, ErrorSummary, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useId, useState } from 'react';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { OWN_SOURCE, useGeoChangeCache, useSourceCodes } from '../../../application/geo-change-queries.ts';
import type { PickedPlace } from '../../../domain/succession-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { GEO_CHANGE_TEXTS as C, POSTAL_ZONE_TEXTS as T } from './change-texts.ts';
import { ExpireDialog } from './ExpireDialog.tsx';
import { PlacesField } from './PlacesField.tsx';
import { useGeoWrite } from './use-geo-write.ts';

const POSTAL_CODE_MAX = 20;
const EMPTY = { code: '', validFrom: '', sourceCode: OWN_SOURCE };

/** Refresca la lista, avisa y cierra: lo que hacen las tres escrituras de una zona. */
function useZoneSaved(text: string, onClose: () => void): () => Promise<void> {
  const cache = useGeoChangeCache();
  const snackbar = useSnackbar();
  return async () => {
    await cache.afterPostalZone();
    snackbar.show({ text });
    onClose();
  };
}

/** Registrar una zona postal del país elegido (PZ-02, `geo.maintain`). La forma del código la comprueba el servidor con la del país. */
export function RegisterPostalZoneSheet({ countryCode, onClose }: { readonly countryCode: string; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const countryName = useCountryName();
  const formId = useId();
  const sources = useSourceCodes();
  const [draft, setDraft] = useState(EMPTY);
  const [places, setPlaces] = useState<readonly PickedPlace[]>([]);
  const [error, setError] = useState<string | undefined>(undefined);
  const onSaved = useZoneSaved(T.registered, onClose);
  const change = (part: Partial<typeof EMPTY>): void => setDraft((previous) => ({ ...previous, ...part }));
  const codeId = `${formId}-code`;
  const submit = useGeoWrite({
    operation: 'PZ-02',
    validate: () => {
      const missing = draft.code.trim() === '';
      setError(missing ? T.codeRequired : undefined);
      return !missing;
    },
    write: () =>
      gateway.registerPostalZone({
        countryCode,
        code: draft.code.trim(),
        placeIds: places.map((place) => place.id),
        validFrom: draft.validFrom === '' ? null : draft.validFrom,
        sourceCode: draft.sourceCode,
        sourceVersion: null,
      }),
    onSaved,
  });
  return (
    <FormSheet
      title={T.register}
      formId={formId}
      submitLabel={C.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={places.length > 0 || JSON.stringify(draft) !== JSON.stringify(EMPTY)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} />
          <ErrorSummary errors={submit.state.kind === 'invalid' && error !== undefined ? [{ fieldId: codeId, message: error }] : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          <p className="text-body-medium">{T.country}: {countryName(countryCode)}</p>
        </>
      }
    >
      <TextField
        fieldId={codeId}
        data-autofocus=""
        label={T.code}
        required
        value={draft.code}
        maxLength={POSTAL_CODE_MAX}
        readOnly={submit.pending}
        error={error}
        onChange={(event) => {
          change({ code: event.target.value });
          setError(undefined);
        }}
      />
      <PlacesField label={T.places} fieldId={`${formId}-places`} help={T.placesHelp} picked={places} scope={{ countryCode, level: null, type: null }} readOnly={submit.pending} onChange={setPlaces} />
      <DateField label={C.validFrom} help={C.dateHelp} value={draft.validFrom} onValueChange={(validFrom) => change({ validFrom })} />
      <SelectField label={C.source} required value={draft.sourceCode} options={sources.map((code) => ({ id: code, name: code }))} onChange={(event) => change({ sourceCode: event.target.value })} />
    </FormSheet>
  );
}

const pickedOf = (zone: PostalZone) => (place: PlaceRef): PickedPlace => ({ id: place.id, label: place.officialName, countryCode: zone.countryCode, level: place.level });

/** Cambiar los lugares de una zona (PZ-04): se guarda la lista entera. */
export function ZonePlacesSheet({ zone, onClose }: { readonly zone: PostalZone; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const formId = useId();
  const [initial] = useState(() => zone.places.map(pickedOf(zone)));
  const [places, setPlaces] = useState<readonly PickedPlace[]>(initial);
  const onSaved = useZoneSaved(T.placesSaved, onClose);
  const cache = useGeoChangeCache();
  const submit = useGeoWrite({ operation: 'PZ-04', write: () => gateway.replacePostalZonePlaces(zone.id, places.map((place) => place.id), zone.version), onSaved });
  return (
    <FormSheet
      title={T.editPlacesOf(zone.code)}
      formId={formId}
      submitLabel={C.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={places !== initial}
      onClose={onClose}
      notices={<WriteNotice state={submit.state} onReload={() => void cache.afterPostalZone().then(onClose)} onDiscard={onClose} conflictText={C.conflict} context={{ notFoundSubject: 'la zona postal' }} />}
    >
      <PlacesField label={T.places} fieldId={`${formId}-places`} help={T.placesHelp} picked={places} scope={{ countryCode: zone.countryCode, level: null, type: null }} readOnly={submit.pending} onChange={setPlaces} initialFocus />
    </FormSheet>
  );
}

export function ExpirePostalZoneDialog({ zone, onClose }: { readonly zone: PostalZone; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const cache = useGeoChangeCache();
  const onSaved = useZoneSaved(T.expired, onClose);
  return (
    <ExpireDialog
      title={T.expireTitle(zone.code)}
      body={T.expireBody}
      operation="PZ-05"
      validFrom={zone.validFrom}
      write={(request) => gateway.expirePostalZone(zone.id, request, zone.version)}
      onSaved={onSaved}
      onReload={() => cache.afterPostalZone().then(onClose)}
      onClose={onClose}
      context={{ notFoundSubject: 'la zona postal' }}
    />
  );
}

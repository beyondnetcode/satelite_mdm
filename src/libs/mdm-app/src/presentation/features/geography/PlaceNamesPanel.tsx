import { ADDABLE_NAME_KINDS, type Place, type PlaceNameItem } from '@mdm/contracts';
import { Button, Checkbox, DateField, ErrorSummary, SelectField, TextField, formatCivilDate, useSnackbar } from '@suite/ui';
import { useId, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { OWN_SOURCE, useSourceCodes } from '../../../application/geo-change-queries.ts';
import { useLoadedPlace, type PlaceCache } from '../../../application/place-writes.ts';
import { PLACE_NAME_MAX } from '../../../domain/place-edit-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { DEFAULT_NAME_KIND, GEO_CHANGE_TEXTS as C, PLACE_NAMES_TEXTS as T } from './change-texts.ts';
import { ExpireDialog } from './ExpireDialog.tsx';
import { useGeoWrite } from './use-geo-write.ts';

interface SheetProps {
  readonly place: Place;
  readonly cache: PlaceCache;
  readonly onClose: () => void;
}

const LANGUAGE = /^[a-z]{2,3}(-[A-Z]{2})?$/;
const EMPTY = { name: '', kind: DEFAULT_NAME_KIND, languageCode: 'es', isPreferred: false, validFrom: '', sourceCode: OWN_SOURCE };

/** Agregar un nombre que no es el oficial (PL-07, `geo.maintain`), con su fuente. */
function AddNameSheet({ place, cache, onClose }: SheetProps) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const sources = useSourceCodes();
  const loaded = useLoadedPlace(place.version, cache);
  const [draft, setDraft] = useState(EMPTY);
  const [checked, setChecked] = useState(false);
  const change = (part: Partial<typeof EMPTY>): void => setDraft((previous) => ({ ...previous, ...part }));
  const ids = { name: `${formId}-name`, language: `${formId}-language` };
  const name = draft.name.trim();
  const errors = [
    ...(name !== '' && name.length <= PLACE_NAME_MAX ? [] : [{ fieldId: ids.name, message: T.nameRequired }]),
    ...(LANGUAGE.test(draft.languageCode.trim()) ? [] : [{ fieldId: ids.language, message: T.languageInvalid }]),
  ];
  const errorOf = (fieldId: string): string | undefined => (checked ? errors.find((item) => item.fieldId === fieldId)?.message : undefined);
  const submit = useGeoWrite({
    operation: 'PL-07',
    validate: () => {
      setChecked(true);
      return errors.length === 0;
    },
    write: () =>
      gateway.addPlaceName(
        place.id,
        { ...draft, name, languageCode: draft.languageCode.trim(), validFrom: draft.validFrom === '' ? null : draft.validFrom, sourceVersion: null },
        loaded.version,
      ),
    onSaved: async () => {
      await cache.afterWrite();
      snackbar.show({ text: T.added });
      onClose();
    },
  });
  const reload = async (): Promise<void> => {
    if ((await loaded.reload()) !== null) submit.dismiss();
  };
  return (
    <FormSheet
      title={T.addTitle(place.officialName)}
      formId={formId}
      submitLabel={C.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={JSON.stringify(draft) !== JSON.stringify(EMPTY)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={C.conflict} context={{ notFoundSubject: 'el lugar' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? errors : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <TextField fieldId={ids.name} data-autofocus="" label={T.name} required value={draft.name} maxLength={PLACE_NAME_MAX} readOnly={submit.pending} error={errorOf(ids.name)} onChange={(event) => change({ name: event.target.value })} />
      <SelectField
        label={T.kind}
        required
        help={T.kindHelp}
        value={draft.kind}
        options={ADDABLE_NAME_KINDS.map((kind) => ({ id: kind, name: T.kinds[kind] }))}
        onChange={(event) => change({ kind: ADDABLE_NAME_KINDS.find((kind) => kind === event.target.value) ?? DEFAULT_NAME_KIND })}
      />
      <TextField fieldId={ids.language} label={T.language} required help={T.languageHelp} value={draft.languageCode} maxLength={6} readOnly={submit.pending} error={errorOf(ids.language)} onChange={(event) => change({ languageCode: event.target.value })} />
      <Checkbox label={T.preferred} checked={draft.isPreferred} readOnly={submit.pending} onChange={(isPreferred) => change({ isPreferred })} />
      <DateField label={C.validFrom} help={C.dateHelp} value={draft.validFrom} onValueChange={(validFrom) => change({ validFrom })} />
      <SelectField label={C.source} required value={draft.sourceCode} options={sources.map((code) => ({ id: code, name: code }))} onChange={(event) => change({ sourceCode: event.target.value })} />
    </FormSheet>
  );
}

function ExpireNameDialog({ place, cache, name, onClose }: SheetProps & { readonly name: PlaceNameItem }) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedPlace(place.version, cache);
  return (
    <ExpireDialog
      title={T.expireTitle(name.name)}
      body={T.expireBody}
      operation="PL-08"
      validFrom={name.validFrom}
      write={(request) => gateway.expirePlaceName(place.id, name.nameId, request, loaded.version)}
      onSaved={async () => {
        await cache.afterWrite();
        snackbar.show({ text: T.expired });
        onClose();
      }}
      onReload={loaded.reload}
      onClose={onClose}
      context={{ notFoundSubject: 'el lugar' }}
    />
  );
}

function detailOf(name: PlaceNameItem): string {
  const from = name.validFrom === null ? '' : `${formatCivilDate(name.validFrom)} — `;
  const parts = [T.kinds[name.kind], name.languageCode, `${from}${name.validTo === null ? T.noEnd : formatCivilDate(name.validTo)}`, name.source.code];
  return parts.join(' · ');
}

/** Nombres del lugar (PL-07 y PL-08): el oficial se corrige arriba; los demás se agregan y se vencen aquí. */
export function PlaceNamesPanel({ place, cache, canMaintain }: { readonly place: Place; readonly cache: PlaceCache; readonly canMaintain: boolean }) {
  const [open, setOpen] = useState<'none' | 'add' | PlaceNameItem>('none');
  const close = (): void => setOpen('none');
  const editable = canMaintain && place.status !== 'Historical';
  return (
    <section aria-labelledby="place-names-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="place-names-heading" className="text-title-large">{T.heading}</h2>
        {editable && <Button variant="outlined" onClick={() => setOpen('add')}>{T.add}</Button>}
      </div>
      <ul className="divide-y divide-outline-variant">
        {place.names.map((name) => (
          <li key={name.nameId} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className="flex flex-col">
              <span className="text-body-medium-emphasized">
                {name.name}
                {name.isPreferred && name.kind !== 'Official' && <span className="ms-2 text-body-small text-on-surface-variant">({T.preferredTag})</span>}
              </span>
              <span className="text-body-small text-on-surface-variant">{detailOf(name)}</span>
            </span>
            {editable && name.validTo === null && name.kind !== 'Official' && (
              <Button variant="text" aria-label={T.expireOf(name.name)} onClick={() => setOpen(name)}>{C.expire}</Button>
            )}
          </li>
        ))}
      </ul>
      {open === 'add' && <AddNameSheet place={place} cache={cache} onClose={close} />}
      {typeof open === 'object' && <ExpireNameDialog place={place} cache={cache} name={open} onClose={close} />}
    </section>
  );
}

import { Checkbox } from '@suite/ui';
import { similarQueryOf, emptyLocationDraft } from '../../../../domain/site-location-form.ts';
import { normalizeCountry, type EstablishmentDraft, type SiteRecord } from '../../../../domain/establishment-form.ts';
import { LocationPicker, SimilarNotice, useSimilarLocations } from '../../locations/LocationPicker.tsx';
import { DIALOG_TEXTS as T } from '../texts.ts';
import type { SiteOwner } from './site-dialog-model.ts';

interface ChoiceProps {
  readonly fieldId: string;
  readonly owner: Pick<SiteOwner, 'located'>;
  readonly draft: EstablishmentDraft;
  /** Si ya usa un sitio registrado, puede cambiar de sitio, pero no volver a escribir su dirección. */
  readonly editing: SiteRecord | null;
  readonly pending: boolean;
  readonly error: string | undefined;
  readonly onChange: (next: Partial<EstablishmentDraft>) => void;
}

/** De dónde sale la dirección (ADR-MDM-003): escrita aquí o la de un sitio registrado, que comparten todos los que lo usan. */
export function SiteChoice({ fieldId, owner, draft, editing, pending, error, onChange }: ChoiceProps) {
  if (owner.located === null) return null;
  const fixed = (editing?.locationId ?? null) !== null;
  return (
    <>
      {!fixed && (
        <Checkbox
          label={T.useRegisteredSite}
          description={T.useRegisteredSiteHelp}
          checked={draft.usesLocation}
          readOnly={pending}
          onChange={(usesLocation) => onChange({ usesLocation })}
        />
      )}
      {draft.usesLocation && (
        <LocationPicker
          fieldId={fieldId}
          locationId={draft.locationId}
          accepts={(location) => location.address !== null}
          required
          readOnly={pending}
          error={error}
          onPick={(locationId) => onChange({ locationId })}
        />
      )}
    </>
  );
}

/** Mientras se escribe la dirección: si ya hay un sitio en ella, se ofrece usarlo en vez de repetirla. */
export function SimilarSites({ owner, draft, onUse }: { readonly owner: Pick<SiteOwner, 'located'>; readonly draft: EstablishmentDraft; readonly onUse: (locationId: string) => void }) {
  const { line1, geoPlaceId } = draft;
  const query = owner.located === null || line1.trim() === '' ? null : similarQueryOf({ ...emptyLocationDraft(normalizeCountry(draft.countryCode)), line1, geoPlaceId }, null);
  return <SimilarNotice similar={useSimilarLocations(query)} onUse={onUse} />;
}

import { Button, InlineNotice } from '@suite/ui';
import { useEffect, useRef, useState } from 'react';
import { useCountryName } from '../../../../application/countries.ts';
import { CountryLabel } from '../../../common/CountryLabel.tsx';
import { CountrySelect } from '../../../common/CountrySelect.tsx';
import { DIALOG_TEXTS as T } from '../texts.ts';
import type { LegacySuggestion, SiteOwner } from './site-dialog-model.ts';

/* Piezas del grupo «Ubicación» de D-MDM-05: el país con «Cambiar país» y los avisos de sede en el extranjero y de lugar propuesto (G-1867). */

interface CountryViewProps {
  readonly country: string;
  readonly owner: Pick<SiteOwner, 'defaultCountryCode' | 'defaultCountryOrigin'>;
}

/** El país de quien contiene la sede, si lo tiene (D-1056): el Tenant y la Party sin primario vigente no lo tienen. */
function ownerCountryOf(owner: CountryViewProps['owner']): string | null {
  return owner.defaultCountryOrigin === 'organization' ? owner.defaultCountryCode : null;
}

/**
 * País de solo lectura con «Cambiar país» (D-1056). El botón se describe con el país actual, así que el lector de
 * pantalla anuncia los dos; abre la lista de países, que recibe el foco.
 */
function FixedCountry({ fieldId, country, owner, disabled, onChange }: CountryViewProps & { readonly fieldId: string; readonly disabled: boolean; readonly onChange: () => void }) {
  const countryNameOf = useCountryName();
  const name = countryNameOf(country);
  const ownerCountry = ownerCountryOf(owner);
  const value =
    country === ownerCountry
      ? T.countryOfOrganization(name, country)
      : ownerCountry === null && country === owner.defaultCountryCode
        ? T.countryByDefault(name, country)
        : T.countryOfSite(name, country);
  const labelId = `${fieldId}-label`;
  const valueId = `${fieldId}-value`;
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-col gap-1">
        <span id={labelId} className="text-body-small text-on-surface-variant">
          {T.country}
        </span>
        <span id={valueId} className="text-body-large">
          <CountryLabel code={country} text={value} />
        </span>
      </div>
      <Button variant="outlined" onClick={onChange} disabled={disabled} aria-describedby={valueId}>
        {T.changeCountry}
      </Button>
    </div>
  );
}

interface CountryFieldProps extends CountryViewProps {
  readonly fieldId: string;
  readonly pending: boolean;
  readonly error: string | undefined;
  readonly onChange: (alpha2: string) => void;
}

/**
 * País de la sede (D-1056): de solo lectura hasta que la persona pulsa «Cambiar país», que abre la lista de Geografía
 * y le da el foco. Con un error en el país, la lista queda a la vista para corregirlo (y el resumen de errores la enlaza).
 */
export function CountryField({ fieldId, country, owner, pending, error, onChange }: CountryFieldProps) {
  const [changing, setChanging] = useState(false);
  const focusList = useRef(false);
  useEffect(() => {
    if (!focusList.current) return;
    focusList.current = false;
    document.getElementById(fieldId)?.focus();
  }, [changing, fieldId]);
  if (!changing && error === undefined) {
    const start = (): void => {
      focusList.current = true;
      setChanging(true);
    };
    return <FixedCountry fieldId={fieldId} country={country} owner={owner} disabled={pending} onChange={start} />;
  }
  return <CountrySelect fieldId={fieldId} label={T.country} required value={country} onChange={onChange} readOnly={pending} error={error} help={T.changeCountryHelp} />;
}

/** Aviso informativo, que no bloquea, si la sede queda fuera del país de la organización (D-1056). Se anuncia al aparecer. */
export function AbroadNotice({ country, owner }: CountryViewProps) {
  const countryNameOf = useCountryName();
  const ownerCountry = ownerCountryOf(owner);
  const abroad = ownerCountry !== null && country !== '' && country !== ownerCountry;
  return <div aria-live="polite">{abroad && <InlineNotice severity="info" title={T.countryAbroad(countryNameOf(ownerCountry))} />}</div>;
}

/** Aviso de que el lugar viene preseleccionado desde el ubigeo; deja de verse si la persona elige otro. */
export function SuggestionNotice({ suggestion, geoPlaceId }: { readonly suggestion: LegacySuggestion; readonly geoPlaceId: string }) {
  if (suggestion?.geoPlaceId !== geoPlaceId) return null;
  return <InlineNotice severity="info" title={T.placeSuggested(suggestion.ubigeo)} />;
}

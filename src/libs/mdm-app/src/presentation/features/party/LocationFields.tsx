import { Button } from '@suite/ui';
import { withCountry, type LocationDraft, type LocationField } from '../../../domain/location-form.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { PlaceCascade } from './PlaceCascade.tsx';
import { LOCATION_TEXTS as T } from './texts.ts';

interface Props {
  /** `id` del control de cada campo: el resumen de errores enlaza a él. */
  readonly idOf: (field: LocationField) => string;
  readonly draft: LocationDraft;
  readonly onChange: (next: LocationDraft, field: LocationField) => void;
  readonly errors: Partial<Record<LocationField, string>>;
  /** El país declara una escalera con nivel de dirección (G-781): el lugar es obligatorio. */
  readonly placeRequired: boolean;
  readonly readOnly: boolean;
  /** Ofrece «Quitar ubicación» cuando hay país elegido (edición, D-1057); en el alta basta dejar el país sin elegir. */
  readonly onClear?: () => void;
  /** Foco inicial en el país (diálogo «Editar ubicación»). */
  readonly initialFocus?: boolean;
}

/**
 * Ubicación propia de la organización (D-1057): el país de Geografía y, de arriba abajo, la cascada territorial de
 * la sede (`PlaceCascade` y `useLadder`, sin duplicarlas), sin líneas de dirección. Otro país vacía la cascada.
 */
export function LocationFields({ idOf, draft, onChange, errors, placeRequired, readOnly, onClear, initialFocus = false }: Props) {
  return (
    <>
      <CountrySelect
        fieldId={idOf('countryCode')}
        label={T.country}
        value={draft.countryCode}
        onChange={(code) => onChange(withCountry(draft, code), 'countryCode')}
        readOnly={readOnly}
        error={errors.countryCode}
        help={T.countryHelp}
        initialFocus={initialFocus}
      />
      {draft.countryCode !== '' && (
        <PlaceCascade
          fieldId={idOf('placeId')}
          countryCode={draft.countryCode}
          selection={{ ancestorIds: draft.ancestorIds, geoPlaceId: draft.placeId }}
          onChange={(next) => onChange({ ...draft, ancestorIds: next.ancestorIds, placeId: next.geoPlaceId }, 'placeId')}
          required={placeRequired}
          readOnly={readOnly}
          error={errors.placeId}
          previousText={null}
          freeText={T.freeCountry}
        />
      )}
      {onClear !== undefined && draft.countryCode !== '' && (
        <Button variant="text-inherit" onClick={onClear} disabled={readOnly} className="self-start">
          {T.clear}
        </Button>
      )}
    </>
  );
}

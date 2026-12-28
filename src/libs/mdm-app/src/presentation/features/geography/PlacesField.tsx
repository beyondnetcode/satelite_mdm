import { EMPTY_PLACE_QUERY, type PlaceCursorQuery, type PlaceSummary, type PlaceType } from '@mdm/contracts';
import { InputChip } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import type { PickedPlace } from '../../../domain/succession-form.ts';
import { AsyncCombobox } from '../../common/AsyncCombobox.tsx';
import { GEO_CHANGE_TEXTS as C } from './change-texts.ts';
import { MIN_CHARS, comboResults, useDebounced } from './place-search.ts';

export interface PlaceScope {
  readonly countryCode: string | null;
  readonly level: number | null;
  readonly type: PlaceType | null;
}

interface Props {
  readonly label: string;
  readonly fieldId: string;
  readonly help?: string;
  readonly error?: string | undefined;
  readonly picked: readonly PickedPlace[];
  readonly onChange: (picked: readonly PickedPlace[]) => void;
  readonly scope: PlaceScope;
  /** Uno solo: al elegirlo, el campo deja de ofrecer más. */
  readonly single?: boolean;
  readonly required?: boolean;
  readonly readOnly?: boolean;
  /** Lugares que no se ofrecen porque ya están en otro campo. */
  readonly excluded?: readonly string[];
  readonly initialFocus?: boolean;
}

const queryOf = (scope: PlaceScope, name: string): PlaceCursorQuery => ({
  name, nameMatch: EMPTY_PLACE_QUERY.nameMatch, scheme: null, code: null, pathPrefix: null, parentId: null, countryCode: scope.countryCode, type: scope.type, level: scope.level,
  statuses: ['Active'], usableForAddresses: false, asOf: null, sortBy: 'name', sortOrder: 'asc', limit: 20, cursor: null,
});

const pickedOf = (place: PlaceSummary): PickedPlace => ({ id: place.id, label: place.displayPath, countryCode: place.countryCode, level: place.level });

/** Elige uno o varios lugares activos buscando por nombre; lo elegido queda a la vista y se quita con su chip. */
export function PlacesField({ label, fieldId, help, error, picked, onChange, scope, single = false, required = false, readOnly = false, excluded = [], initialFocus = false }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [text, setText] = useState('');
  const settled = useDebounced(text.trim());
  const typing = text.trim() !== settled;
  const searching = settled.length >= MIN_CHARS;
  const search = useQuery({
    queryKey: ['mdm', role, 'geo', 'pick-places', scope, settled],
    queryFn: ({ signal }) =>
      gateway.searchPlacesByCursor(queryOf(scope, settled), { signal }),
    enabled: searching,
  });
  const taken = new Set([...excluded, ...picked.map((place) => place.id)]);
  const items = (search.data?.items ?? []).filter((item) => !taken.has(item.id));
  const full = single && picked.length > 0;
  return (
    <div className="flex flex-col gap-2">
      {!full && (
        <AsyncCombobox
          label={label}
          fieldId={fieldId}
          required={required}
          {...(help === undefined ? {} : { help })}
          error={error}
          text={text}
          onTextChange={setText}
          results={comboResults({ searching, waiting: typing && text.trim().length >= MIN_CHARS, typing, search, items })}
          onSelect={(option) => {
            const item = items.find((candidate) => candidate.id === option.id);
            if (item === undefined) return;
            onChange([...picked, pickedOf(item)]);
            setText('');
          }}
          onRetry={() => void search.refetch()}
          emptyText={C.noPlaces}
          countText={C.placeMatches}
          readOnly={readOnly}
          initialFocus={initialFocus}
        />
      )}
      {full && <p className="text-label-medium text-on-surface-variant">{label}</p>}
      {picked.length > 0 && (
        <ul aria-label={label} className="flex flex-wrap gap-2">
          {picked.map((place) => (
            <li key={place.id}>
              <InputChip
                label={place.label}
                removeLabel={C.removePlace(place.label)}
                onRemove={() => {
                  if (!readOnly) onChange(picked.filter((item) => item.id !== place.id));
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

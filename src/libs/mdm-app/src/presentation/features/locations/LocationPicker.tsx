import type { SimilarLocations, SimilarLocationQuery, SiteLocation } from '@mdm/contracts';
import { Button, InlineNotice } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { siteLocationQueries } from '../../../application/site-location-queries.ts';
import { AsyncCombobox, type ComboboxResults } from '../../common/AsyncCombobox.tsx';
import { DUPLICATE_REASON_NAMES, LOCATION_PICKER_TEXTS as T } from './texts.ts';

/** Espera tras la última tecla, para no lanzar una búsqueda por letra. */
const DEBOUNCE_MS = 250;
const MIN_CHARS = 2;

function useDebounced<V>(value: V): V {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

export function siteLabel(location: Pick<SiteLocation, 'code' | 'name'>): string {
  return `${location.code} · ${location.name}`;
}

interface Props {
  readonly fieldId: string;
  readonly label?: string;
  /** `''`: ninguna. */
  readonly locationId: string;
  readonly onPick: (locationId: string) => void;
  /** Solo las que se pueden usar ahí; las demás no se ofrecen. */
  readonly accepts?: (location: SiteLocation) => boolean;
  readonly error?: string | undefined;
  readonly help?: string;
  readonly required?: boolean;
  readonly readOnly?: boolean;
}

interface Search {
  readonly searching: boolean;
  readonly typing: boolean;
  readonly enough: boolean;
}

function resultsOf(state: Search, failed: boolean, found: readonly SiteLocation[] | undefined): ComboboxResults {
  if (!state.searching) return { kind: state.typing && state.enough ? 'loading' : 'idle' };
  if (failed) return { kind: 'error' };
  if (state.typing || found === undefined) return { kind: 'loading' };
  return { kind: 'ready', options: found.map((item) => ({ id: item.id, label: siteLabel(item) })) };
}

/** Un sitio registrado, buscado por código, nombre o identificador. Escribir después de elegir descarta la elección. */
export function LocationPicker({ fieldId, label = T.label, locationId, onPick, accepts = () => true, error, help = T.help, required = false, readOnly = false }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [text, setText] = useState('');
  const chosen = useQuery({ ...siteLocationQueries.item(gateway, role, locationId), enabled: locationId !== '' });
  const shown = locationId === '' ? text : chosen.data === undefined ? '' : siteLabel(chosen.data);
  const settled = useDebounced(text.trim());
  const searching = locationId === '' && settled.length >= MIN_CHARS;
  const query = useQuery({ ...siteLocationQueries.options(gateway, role, settled), enabled: searching });
  const found = query.data?.filter((item) => item.isUsable && accepts(item));
  const state = { searching, typing: locationId === '' && text.trim() !== settled, enough: text.trim().length >= MIN_CHARS };
  return (
    <AsyncCombobox
      label={label}
      fieldId={fieldId}
      required={required}
      help={help}
      error={error}
      text={shown}
      onTextChange={(next) => {
        setText(next);
        if (locationId !== '') onPick('');
      }}
      results={resultsOf(state, query.isError, found)}
      onSelect={(option) => onPick(option.id)}
      onRetry={() => void query.refetch()}
      emptyText={T.none}
      countText={T.count}
      readOnly={readOnly}
    />
  );
}

/** Los sitios que se parecen a lo que se escribe (LO-10). Es una ayuda: si falla, no estorba. */
export function useSimilarLocations(query: SimilarLocationQuery | null): SimilarLocations {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  // Por valor: la consulta se arma en cada pintado y el retardo se reiniciaría siempre.
  const key = useDebounced(query === null ? '' : JSON.stringify(query));
  // Aserción justificada: `key` es la consulta serializada dos líneas arriba.
  const settled = key === '' ? null : (JSON.parse(key) as SimilarLocationQuery);
  const similar = useQuery({ ...siteLocationQueries.similar(gateway, role, settled ?? EMPTY_QUERY), enabled: settled !== null });
  return settled === null || query === null ? NONE_SIMILAR : (similar.data ?? NONE_SIMILAR);
}

const NONE_SIMILAR: SimilarLocations = { items: [], hasMore: false };
const EMPTY_QUERY: SimilarLocationQuery = { countryCode: '', name: null, geoPlaceId: null, line1: null, point: null, excludeId: null };

/** Aviso, que no bloquea, de que el sitio puede estar ya registrado; con `onUse`, deja elegirlo. */
export function SimilarNotice({ similar: { items, hasMore }, onUse }: { readonly similar: SimilarLocations; readonly onUse?: (locationId: string) => void }) {
  return (
    <div aria-live="polite">
      {items.length > 0 && (
        <InlineNotice severity="info" title={T.similarTitle}>
          <ul className="flex flex-col gap-1">
            {items.map(({ location, matchedBy }) => (
              <li key={location.id} className="flex flex-wrap items-center gap-2">
                <span>{T.similarItem(siteLabel(location), matchedBy.map((reason) => DUPLICATE_REASON_NAMES[reason]).join(', '))}</span>
                {onUse !== undefined && location.isUsable && location.address !== null && <Button onClick={() => onUse(location.id)}>{T.pick(location.code)}</Button>}
              </li>
            ))}
          </ul>
          {hasMore && <p className="mt-1">{T.similarMore(items.length)}</p>}
        </InlineNotice>
      )}
    </div>
  );
}

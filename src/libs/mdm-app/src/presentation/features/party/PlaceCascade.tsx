import { EMPTY_PLACE_QUERY, MAX_PAGE_SIZE, type PlacePage, type PlaceQuery, type TerritorialLevel } from '@mdm/contracts';
import { LoadError, LoadingBar, SelectField, TextField } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { useLadder } from '../../../application/place-ladder.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { DIALOG_TEXTS as T } from './texts.ts';

/** Selección del lugar de la dirección: los niveles superiores y el del nivel de dirección. */
export interface PlaceSelection {
  readonly ancestorIds: readonly string[];
  readonly geoPlaceId: string;
}

interface Props {
  readonly fieldId: string;
  /** País de la dirección, ya normalizado (2 letras en mayúsculas cuando es válido). */
  readonly countryCode: string;
  readonly selection: PlaceSelection;
  readonly onChange: (next: PlaceSelection) => void;
  readonly required: boolean;
  readonly readOnly: boolean;
  /** Mensaje del campo `geoPlaceId` (local o del servidor): se pinta en la primera lista sin elegir. */
  readonly error: string | undefined;
  /** Texto de la dirección anterior de una sede sin lugar, para que se vea qué se está enlazando. */
  readonly previousText: string | null;
  /** País sin escalera: los campos de texto libre (ciudad y región «sin catálogo») que se pintan en lugar de las listas. */
  readonly freeFields?: ReactNode;
  /** Texto del país sin escalera; por omisión, el de la dirección de una sede (ciudad y región en texto libre). */
  readonly freeText?: string;
}

/** Mínimo de caracteres para filtrar una lista de lugares (PL-01 `name`). */
const MIN_SEARCH = 2;

/** De qué lista se trata: el nivel, su país y de quién cuelga (el primero, del país). */
interface LevelScope {
  readonly countryCode: string;
  readonly level: TerritorialLevel;
  readonly isAddressLevel: boolean;
  /** Lugar elegido arriba; `null` en el primer nivel (cuelga del país) y `''` si falta elegirlo. */
  readonly parentId: string | null;
}

/**
 * PL-01 de un nivel: el primero cuelga del país; los demás, del lugar elegido arriba. `name` filtra dentro de la lista (O17). Un nivel
 * intermedio (la provincia) pide además las divisiones administrativas de SU orden (`type`, `level` con `countryCode`, API-MDM-003
 * §4.1): entre los hijos de un departamento también hay lugares de comercio (el UN/LOCODE PECLL, «Puerto del Callao», hijo del
 * Callao), que no son provincias (F-21). El nivel de dirección ya se acota con `usableForAddresses`.
 */
function levelQuery({ countryCode, level, isAddressLevel, parentId }: LevelScope, name: string | null): PlaceQuery {
  const intermediate = parentId !== null && !isAddressLevel;
  const byLevel = parentId === null || intermediate;
  return {
    ...EMPTY_PLACE_QUERY,
    // O17: con la lista cortada en 100, el texto filtra dentro de ella (2 a 100 caracteres; contiene, sin tildes ni mayúsculas).
    name,
    nameMatch: 'contains',
    countryCode: byLevel ? countryCode : null,
    level: byLevel ? level.order : null,
    type: intermediate ? 'AdministrativeDivision' : null,
    parentId: parentId === '' ? null : parentId,
    statuses: ['Active'],
    usableForAddresses: isAddressLevel,
    pageSize: MAX_PAGE_SIZE,
  };
}

interface LevelState {
  readonly waiting: boolean;
  readonly empty: boolean;
  readonly filtered: boolean;
  readonly page: PlacePage | undefined;
}

/** Texto de apoyo de la lista cuando no se puede elegir todavía (espera al padre) o no hay nada que elegir. */
function levelHelp(state: LevelState, label: string, parentLabel: string | null): string | undefined {
  if (state.waiting && parentLabel !== null) return T.placeNeedsParent(parentLabel);
  // La página es de 100 (el máximo del contrato): si el nivel tiene más, la lista no es completa y se dice (U13, O17).
  if (state.page !== undefined && isTruncated(state.page)) return T.placeTruncated(state.page.items.length, state.page.totalCount, label);
  if (!state.empty) return undefined;
  return state.filtered ? T.placeNoMatch(label) : T.placeEmpty(label);
}

/** La lista no cabe en la página de 100: el buscador aparece y se queda mientras haya texto (no pierde el foco al acortarse). */
function isTruncated(page: PlacePage | undefined): boolean {
  return page !== undefined && page.totalCount > page.items.length;
}

/** Qué muestra la lista: los lugares, si está cargando y si no hay ninguno (esperando al padre no es ninguna de las dos). */
function levelView(options: { readonly data: PlacePage | undefined; readonly isPending: boolean; readonly isSuccess: boolean }, waiting: boolean) {
  const items = options.data?.items ?? [];
  return { items, loading: !waiting && options.isPending, empty: !waiting && options.isSuccess && items.length === 0 };
}

/** Lugares de un nivel (PL-01), con el texto que los filtra; al filtrar conserva la lista anterior mientras llega la nueva. */
function useLevelPlaces(scope: LevelScope, name: string | null) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const { countryCode, level, isAddressLevel, parentId } = scope;
  return useQuery({
    queryKey: ['mdm', role, 'geo', 'address-places', countryCode, level.order, parentId, isAddressLevel, name],
    queryFn: ({ signal }) => gateway.searchPlaces(levelQuery(scope, name), { signal }),
    enabled: parentId !== '',
    staleTime: 5 * 60_000,
    placeholderData: (previous) => previous,
  });
}

interface LevelProps extends LevelScope {
  readonly fieldId: string;
  readonly parentLabel: string | null;
  readonly value: string;
  readonly onPick: (id: string) => void;
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly error: string | undefined;
}

/**
 * Lista de un nivel (PL-01): el primero, los lugares activos de ese orden en el país; los demás, los hijos del lugar
 * elegido arriba. El del nivel de dirección pide `usableForAddresses`. Cada estado (esperando al padre, cargando,
 * error, vacío, listo) tiene su texto. `<select>` nativo: teclado y lector de pantalla de la plataforma; las listas
 * de Perú (25, 13, 43 elementos) caben en una página de 100; si un nivel tiene más, la lista avisa («Hay más
 * resultados») y ofrece escribir para filtrar dentro de ella (O17).
 */
function LevelSelect({ fieldId, parentLabel, value, onPick, required, readOnly, error, ...scope }: LevelProps) {
  const { level, parentId } = scope;
  const waiting = parentId === '';
  const [search, setSearch] = useState('');
  const name = search.trim().length >= MIN_SEARCH ? search.trim() : null;
  const options = useLevelPlaces(scope, name);
  const label = level.localLabel;
  if (options.isError && !waiting) {
    return <LoadError subject={label.toLowerCase()} error={options.error} onRetry={() => void options.refetch()} />;
  }
  const { items, loading, empty } = levelView(options, waiting);
  const help = levelHelp({ waiting, empty, filtered: name !== null, page: options.data }, label, parentLabel);
  const showSearch = search !== '' || isTruncated(options.data);
  return (
    <div className="flex flex-col gap-2">
      {showSearch && (
        <TextField label={T.placeSearch(label)} help={T.placeSearchHelp} value={search} autoComplete="off" readOnly={readOnly} onChange={(event) => setSearch(event.target.value)} />
      )}
      <SelectField
        fieldId={fieldId}
        label={label}
        required={required}
        options={items.map((item) => ({ id: item.id, name: item.officialName }))}
        emptyText={loading ? T.placeLoading(label) : T.placeLevelPlaceholder(label)}
        value={value}
        disabled={readOnly || waiting || loading || empty}
        aria-busy={loading}
        autoComplete={`address-level${String(level.order)}`}
        error={error}
        {...(help === undefined ? {} : { help })}
        onChange={(event) => onPick(event.target.value)}
      />
    </div>
  );
}

/** Selección de cada nivel, de arriba abajo: los niveles superiores y, al final, el del nivel de dirección. */
function pickedAt(selection: PlaceSelection, index: number, last: number): string {
  return index === last ? selection.geoPlaceId : (selection.ancestorIds[index] ?? '');
}

/** Elegir en un nivel borra todo lo de abajo: ya no cuelga del mismo padre. */
function selectionAfterPick(selection: PlaceSelection, index: number, last: number, id: string): PlaceSelection {
  if (index === last) return { ancestorIds: selection.ancestorIds.slice(0, last), geoPlaceId: id };
  return { ancestorIds: [...selection.ancestorIds.slice(0, index), ...(id === '' ? [] : [id])], geoPlaceId: '' };
}

/**
 * Lugar de la dirección en cascada (D-074, API-MDM-002 0.5.0 §5.5): los niveles los da la escalera territorial del
 * país (Perú: Departamento → Provincia → Distrito) y cada lista depende de la anterior. Un país sin escalera declarada
 * no ofrece lugares: dirección libre. Los textos de departamento, provincia y distrito no se escriben: los deriva el
 * servidor del lugar elegido.
 */
export function PlaceCascade({ fieldId, countryCode, selection, onChange, required, readOnly, error, previousText, freeFields, freeText }: Props) {
  const freeDefault = useInPartyApiArea() ? T.placeFreeText : T.placeFreeCountry;
  const ladder = useLadder(countryCode);
  switch (ladder.kind) {
    case 'idle':
      return <p className="text-body-small text-on-surface-variant">{T.placeCountryHelp}</p>;
    case 'loading':
      return <LoadingBar subject={T.placeLoadingSubject} />;
    case 'error':
      return <LoadError subject={T.placeLoadingSubject} error={ladder.error} onRetry={ladder.retry} />;
    case 'free':
      return (
        <div className="flex flex-col gap-4">
          <p className="text-body-small text-on-surface-variant">{freeText ?? freeDefault}</p>
          {freeFields}
        </div>
      );
    case 'levels':
      break;
  }
  const { levels } = ladder;
  const last = levels.length - 1;
  const firstEmpty = levels.findIndex((_, index) => pickedAt(selection, index, last) === '');
  const errorAt = firstEmpty < 0 ? last : firstEmpty;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-body-small text-on-surface-variant">{T.placeGroupHelp}</p>
      {previousText !== null && selection.geoPlaceId === '' && <p className="text-body-medium">{T.placePreviousText(previousText)}</p>}
      {levels.map((level, index) => (
        <LevelSelect
          key={level.order}
          fieldId={index === errorAt ? fieldId : `${fieldId}-nivel-${String(level.order)}`}
          countryCode={countryCode}
          level={level}
          isAddressLevel={index === last}
          parentId={index === 0 ? null : pickedAt(selection, index - 1, last)}
          parentLabel={levels[index - 1]?.localLabel ?? null}
          value={pickedAt(selection, index, last)}
          onPick={(id) => onChange(selectionAfterPick(selection, index, last, id))}
          required={required}
          readOnly={readOnly}
          error={index === errorAt ? error : undefined}
        />
      ))}
    </div>
  );
}

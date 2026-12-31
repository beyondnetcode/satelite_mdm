import { PLACE_STATUSES, type CountrySummary, type PlaceStatus, type PlaceType } from '@mdm/contracts';
import { Button, ChoiceChip, InputChip, type ChoiceOption } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import { sortCountries } from '../../common/CountrySelect.tsx';
import { POSTAL_ZONES_PATH, SUCCESSIONS_PATH, countryPath } from '../../mdm-roots.ts';
import { GEO_CHANGE_TEXTS as C } from './change-texts.ts';
import { statusOptions, typeOptions } from './geography-screen.ts';
import { GEOGRAPHY_LIST_TEXTS as T } from './texts.ts';

/* Línea de filtros y acciones de cabecera de P-GEO-01 «Geografía» (G-1867). */

interface FilterLineProps {
  readonly countries: readonly CountrySummary[];
  readonly countryCode: string | null;
  readonly levels: ReadonlyArray<{ readonly order: number; readonly localLabel: string }>;
  readonly level: number | null;
  readonly status: PlaceStatus | null;
  /** `null`: todos los tipos. */
  readonly type: PlaceType | null;
  /** Con un lugar superior elegido el tipo no filtra y su chip no se pinta. */
  readonly typeLocked: boolean;
  readonly code: string | null;
  readonly parentId: string | null;
  readonly canClear: boolean;
  /** El recuento de lo mostrado, vacío mientras carga. */
  readonly onCountry: (countryCode: string | null) => void;
  readonly onLevel: (level: number | null) => void;
  readonly onStatus: (status: PlaceStatus | null) => void;
  readonly onType: (type: PlaceType | null) => void;
  readonly onClearCode: () => void;
  readonly onClearParent: () => void;
  readonly onClear: () => void;
}

/**
 * Una sola línea de chips que envuelve (D-050, como P-MDM-01): País, Nivel (solo si el país declaró su escalera), Tipo
 * (no con un lugar superior) y Estado; los criterios sin campo propio, como chips de entrada, y «Limpiar filtros» (el
 * recuento va en la barra de resultados, UI-SUITE-001 §4.2). Con país elegido, el enlace a su ficha (provisional hasta P-GEO-03).
 */
export function FilterLine({
  countries,
  countryCode,
  levels,
  level,
  status,
  type,
  typeLocked,
  code,
  parentId,
  canClear,
  onCountry,
  onLevel,
  onStatus,
  onType,
  onClearCode,
  onClearParent,
  onClear,
}: FilterLineProps) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const tenantCountry = useTenantCountry();
  const parent = useQuery({
    queryKey: ['mdm', session.role, 'geo', 'place', parentId],
    queryFn: ({ signal }) => gateway.getPlace(parentId ?? '', { signal }),
    enabled: parentId !== null,
  });
  const countryOptions: ChoiceOption[] = sortCountries(countries, tenantCountry).map((country) => ({ id: country.alpha2, name: country.officialName }));
  // Mientras llegan los países, el chip muestra el código de la dirección en vez de quedarse sin valor.
  if (countryCode !== null && !countryOptions.some((option) => option.id === countryCode)) countryOptions.push({ id: countryCode, name: countryCode });
  const chosenCountry = countries.find((country) => country.alpha2 === countryCode);
  return (
    <>
      <ChoiceChip label={T.countryFilter} options={countryOptions} value={countryCode} anyText={T.countryAny} onChange={onCountry} />
      {countryCode !== null && levels.length > 0 && (
        <ChoiceChip
          label={T.levelFilter}
          options={levels.map((item) => ({ id: String(item.order), name: item.localLabel }))}
          value={level === null ? null : String(level)}
          anyText={T.levelAll}
          onChange={(chosen) => {
            const order = chosen === null ? Number.NaN : Number.parseInt(chosen, 10);
            onLevel(Number.isNaN(order) ? null : order);
          }}
        />
      )}
      {!typeLocked && (
        <ChoiceChip
          label={T.typeFilter}
          options={typeOptions()}
          value={type}
          anyText={T.typeAll}
          onChange={(chosen) => onType(chosen === 'AdministrativeDivision' || chosen === 'Locality' ? chosen : null)}
        />
      )}
      <ChoiceChip
        label={T.statusFilter}
        options={statusOptions()}
        value={status}
        anyText={T.statusAny}
        onChange={(chosen) => onStatus(PLACE_STATUSES.find((candidate) => candidate === chosen) ?? null)}
      />
      {code !== null && <InputChip icon="tag" label={T.codeChip(code.toUpperCase())} removeLabel={T.removeCode(code.toUpperCase())} onRemove={onClearCode} />}
      {parentId !== null && <InputChip icon="public" label={T.parentChip(parent.data?.officialName ?? '…')} removeLabel={T.clearParent} onRemove={onClearParent} />}
      {canClear && (
        <Button onClick={onClear} className="h-8">
          {T.clearFilters}
        </Button>
      )}
      {countryCode !== null && (
        <Link to={countryPath(countryCode)} className="inline-flex min-h-8 items-center text-body-medium-emphasized text-primary underline-offset-4 hover:underline">
          {T.countryCard(chosenCountry?.officialName ?? countryCode)}
        </Link>
      )}
    </>
  );
}

const HEADER_LINK = 'state-layer inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-label-large text-primary';

export function GeographyActions({
  canApprove,
  canMaintain,
  onNewCountry,
  onNewPlace,
}: {
  readonly canApprove: boolean;
  readonly canMaintain: boolean;
  readonly onNewCountry: () => void;
  readonly onNewPlace: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link to={SUCCESSIONS_PATH} className={HEADER_LINK}>{C.successions}</Link>
      <Link to={POSTAL_ZONES_PATH} className={HEADER_LINK}>{C.postalZones}</Link>
      {canApprove && <Button variant="outlined" onClick={onNewCountry}>{T.newCountry}</Button>}
      {canMaintain && <Button variant="filled" onClick={onNewPlace}>{T.newPlace}</Button>}
    </div>
  );
}

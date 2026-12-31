import {
  TRADE_FUNCTIONS,
  TRADE_LOCATION_ORIGINS,
  TRADE_LOCATION_SEARCH_MIN,
  UNECE_STATUSES,
  normalizeGeoCode,
  type CountrySummary,
  type TradeFunction,
  type TradeLocationOrigin,
  type UneceStatus,
} from '@mdm/contracts';
import {
  Button,
  ChoiceChip,
  ListPage,
  ListSearchBar,
  LoadError,
  ToggleChip,
  matchesSearchText,
  useDocumentTitle,
  useWindowSizeClass,
  type ChoiceOption,
  type ListSearchMatches,
  type SearchSuggestion,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { portQueries } from '../../../application/port-queries.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import { mdmQueries } from '../../../application/queries.ts';
import {
  EMPTY_PORT_SEARCH,
  hasPortFilters,
  parsePortSearch,
  portOptionsCount,
  portSearchToParams,
  type PortSearch,
} from '../../../domain/port-search.ts';
import { sortCountries } from '../../common/CountrySelect.tsx';
import { FILTER_OPTIONS_TEXTS, FilterOptionsDialog, optionFlag, optionText, type FilterOptionValues } from '../../common/FilterOptionsDialog.tsx';
import { useAdvancedSearch } from '../../common/use-advanced-search.ts';
import { MDM_TITLE_SUFFIX, PORT_IMPORTS_PATH, portPath } from '../../mdm-roots.ts';
import { ImportUploadSheet } from './ImportUploadSheet.tsx';
import { NewPortSheet } from './NewPortSheet.tsx';
import { InternalUseBand } from './PortDisplay.tsx';
import { FUNCTION_NAME, ORIGIN_NAME, PORT_TEXTS as T, UNECE_STATUS_NAME } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { PortResults } from './PortResults.tsx';


const functionOptions = (): readonly ChoiceOption[] => (['SEAPORT', 'AIRPORT', 'BORDER_CROSSING', 'MULTIMODAL', ...TRADE_FUNCTIONS.filter((item) => !['SEAPORT', 'AIRPORT', 'BORDER_CROSSING', 'MULTIMODAL'].includes(item))] as const).map((item) => ({ id: item, name: FUNCTION_NAME[item] }));
const statusOptions = (): readonly ChoiceOption[] => UNECE_STATUSES.map((item) => ({ id: item, name: `${item} · ${UNECE_STATUS_NAME[item]}` }));
const originOptions = (): readonly ChoiceOption[] => TRADE_LOCATION_ORIGINS.map((item) => ({ id: item, name: ORIGIN_NAME[item] }));

/** Funciones, estado UNECE y origen en la dirección: los valores conocidos, o ninguno. */
const asFunction = (value: string | null): TradeFunction | null => TRADE_FUNCTIONS.find((item) => item === value) ?? null;
const asUneceStatus = (value: string | null): UneceStatus | null => UNECE_STATUSES.find((item) => item === value) ?? null;
const asOrigin = (value: string | null): TradeLocationOrigin | null => TRADE_LOCATION_ORIGINS.find((item) => item === value) ?? null;

/** Un UN/LOCODE completo (dos letras y tres letras o dígitos del 2 al 9): la barra ofrece abrir su ficha. */
const FULL_UN_LOCODE = /^[A-Z]{2}[A-Z2-9]{3}$/;
/** Países que la barra sugiere, como en Geografía. */
const COUNTRY_SUGGESTIONS = 5;

/** El UN/LOCODE escrito, comprobado contra MDM: solo se ofrece abrir la ficha de uno que existe. */
type TypedPort = { readonly code: string; readonly state: 'loading' } | { readonly code: string; readonly state: 'found'; readonly name: string } | null;

/** El UN/LOCODE que forma lo escrito, o `null` si no tiene su forma (dos letras de país y tres caracteres). */
function typedCodeOf(text: string): string | null {
  const code = normalizeGeoCode(text);
  return FULL_UN_LOCODE.test(code) ? code : null;
}

interface SuggestionContext {
  readonly typedPort: TypedPort;
  readonly countries: readonly CountrySummary[];
  readonly tenantCountry: string;
  readonly pickCountry: (alpha2: string) => void;
  readonly openPort: (unLocode: string) => void;
}

/**
 * Coincidencias de la barra (P-CEX-05 calca Geografía): el atajo a la ficha de un UN/LOCODE completo y los países que coinciden. El
 * atajo se ofrece solo cuando MDM confirma que ese UN/LOCODE existe, y con su nombre: un nombre de cinco letras tiene la misma forma
 * («paita» → PAITA, «PA» Panamá) y antes se ofrecía como ficha y esta decía «No encontramos el puerto» (RV-SUITE-001 RS-05).
 */
function portMatches(text: string, { typedPort, countries, tenantCountry, pickCountry, openPort }: SuggestionContext): ListSearchMatches {
  const code = typedCodeOf(text);
  const port = code !== null && typedPort?.code === code ? typedPort : null;
  const byCode: SearchSuggestion[] =
    port?.state === 'found' ? [{ id: `puerto-${port.code}`, label: `${port.code} · ${port.name}`, supportText: T.openPort, icon: 'anchor', barText: port.code, onSelect: () => openPort(port.code) }] : [];
  const byCountry = sortCountries(countries, tenantCountry)
    .filter((country) => matchesSearchText(text, country.officialName, country.englishName, country.alpha2, country.alpha3))
    .slice(0, COUNTRY_SUGGESTIONS)
    .map((country): SearchSuggestion => ({ id: `pais-${country.alpha2}`, label: `${country.officialName} (${country.alpha2})`, supportText: T.countrySupport, icon: 'public', barText: '', onSelect: () => pickCountry(country.alpha2) }));
  return { items: [...byCode, ...byCountry], loading: port?.state === 'loading' };
}

/** Países para elegir; mientras llegan, el aplicado se muestra con su código en vez de quedarse sin valor. */
function countryOptionsOf(countries: readonly CountrySummary[], applied: string | null, first: string): ChoiceOption[] {
  const options: ChoiceOption[] = sortCountries(countries, first).map((country) => ({ id: country.alpha2, name: country.officialName }));
  if (applied !== null && !options.some((option) => option.id === applied)) options.push({ id: applied, name: applied });
  return options;
}

/** Búsqueda aplicada → borrador de «Opciones de búsqueda». */
function optionValuesOf(search: PortSearch): FilterOptionValues {
  return {
    text: search.text ?? '',
    country: search.countryCode ?? '',
    function: search.function ?? '',
    unece: search.uneceStatus ?? '',
    origin: search.origin ?? '',
    usable: search.usableOnly,
    inactive: search.includeInactive,
  };
}

/** Borrador → búsqueda: cada valor se estrecha a los conocidos (el borrador es texto libre). */
function searchOfValues(values: FilterOptionValues): PortSearch {
  const text = optionText(values, 'text');
  const country = optionText(values, 'country');
  return {
    text: text === '' ? null : text,
    countryCode: country === '' ? null : country,
    function: asFunction(optionText(values, 'function')),
    uneceStatus: asUneceStatus(optionText(values, 'unece')),
    origin: asOrigin(optionText(values, 'origin')),
    usableOnly: optionFlag(values, 'usable'),
    includeInactive: optionFlag(values, 'inactive'),
  };
}

interface FiltersProps {
  readonly search: PortSearch;
  readonly countries: readonly CountrySummary[];
  readonly onChange: (change: Partial<PortSearch>) => void;
  readonly onClear: () => void;
}

/**
 * Línea de chips (D-050, como Geografía y Organizaciones): País, Función, Estado UNECE, Origen, «Solo válidos para
 * documentos» e «Incluir inactivos». Cada chip aplica al elegir; la consulta solo sale con un filtro que acota (país o 3
 * caracteres, ADR-0283 D2): función, estado, validez u origen solos no acotan y la pantalla dice qué falta.
 */
function PortFilters({ search, countries, onChange, onClear }: FiltersProps) {
  const tenantCountry = useTenantCountry();
  const countryOptions = countryOptionsOf(countries, search.countryCode, tenantCountry);
  return (
    <>
      <ChoiceChip label={T.country} options={countryOptions} value={search.countryCode} anyText={T.countryAny} onChange={(value) => onChange({ countryCode: value })} />
      <ChoiceChip label={T.function} options={functionOptions()} value={search.function} anyText={T.functionAny} onChange={(value) => onChange({ function: asFunction(value) })} />
      <ChoiceChip label={T.uneceStatus} options={statusOptions()} value={search.uneceStatus} anyText={T.uneceStatusAny} onChange={(value) => onChange({ uneceStatus: asUneceStatus(value) })} />
      <ChoiceChip label={T.origin} options={originOptions()} value={search.origin} anyText={T.originAny} onChange={(value) => onChange({ origin: asOrigin(value) })} />
      <ToggleChip label={T.usableOnly} selected={search.usableOnly} onChange={(usableOnly) => onChange({ usableOnly })} />
      <ToggleChip label={T.includeInactive} selected={search.includeInactive} onChange={(includeInactive) => onChange({ includeInactive })} />
      {hasPortFilters(search) && (
        <Button onClick={onClear} className="h-8">
          {T.clear}
        </Button>
      )}
    </>
  );
}

/** «Importaciones», con la insignia de lotes por aprobar para quien aprueba. */
function ImportsLink({ showPending }: { readonly showPending: boolean }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const pending = useQuery({ ...portQueries.pendingImports(gateway, role), enabled: showPending });
  // IM-01 no da total (0.6.2): se cuentan los de la primera página y, si hay más, se dice «o más».
  const count = showPending ? (pending.data?.items.length ?? 0) : 0;
  const more = showPending && pending.data?.hasMore === true;
  return (
    <Link to={PORT_IMPORTS_PATH} className="state-layer inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-label-large text-primary">
      {T.imports}
      {count > 0 && (
        <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-error px-2 text-label-small text-on-error">
          <span aria-hidden="true">{more ? `${String(count)}+` : count}</span>
          <span className="sr-only">{T.pendingBadge(count, more)}</span>
        </span>
      )}
    </Link>
  );
}

type Dialog = 'none' | 'new' | 'upload';

/** Acciones de la cabecera. `mdm-api` aún no da de alta puertos a mano: con ella detrás, solo llegan por importación (D-077). */
function PortActions({ onOpen }: { readonly onOpen: (dialog: Dialog) => void }) {
  const session = useMdmSession();
  const inApi = useInPartyApiArea();
  const canApprove = session.can('port.approve');
  const canMaintain = session.can('geography.maintain');
  return (
    <div className="flex flex-wrap items-center gap-2">
      {(canMaintain || canApprove) && <ImportsLink showPending={canApprove} />}
      {canMaintain && <Button variant="outlined" onClick={() => onOpen('upload')}>{T.importUnLocode}</Button>}
      {canApprove && !inApi && <Button variant="tonal" onClick={() => onOpen('new')}>{T.newPort}</Button>}
    </div>
  );
}

/**
 * P-CEX-05 «Puertos» (US-CEX-020 y 022): búsqueda con filtro mínimo, alta manual e importación de UN/LOCODE. Calca
 * Geografía (UX-MDM-005 §5): la `ListSearchBar` de la suite con sus recientes y sugerencias y la línea de chips.
 */
export function PortsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const gateway = useMdmGateway();
  const navigate = useNavigate();
  const size = useWindowSizeClass();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = parsePortSearch(searchParams);
  const countries = useQuery(mdmQueries.countries(gateway, session.role));
  const [dialog, setDialog] = useState<Dialog>('none');
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useAdvancedSearch();
  const optionsApplied = portOptionsCount(search);
  const change = (next: Partial<PortSearch>): void => setSearchParams(portSearchToParams({ ...search, ...next }));
  const clear = (): void => {
    setSearchParams(portSearchToParams(EMPTY_PORT_SEARCH));
    heading.current?.focus();
  };
  const tenantCountry = useTenantCountry();
  const countryList = countries.data?.items ?? [];
  // El UN/LOCODE que se está escribiendo se comprueba en MDM con la misma consulta que la ficha (PL-02): sin respuesta no hay atajo.
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const typedPortQuery = useQuery({ ...portQueries.port(gateway, session.role, typedCode ?? ''), enabled: typedCode !== null });
  const typedPort: TypedPort =
    typedCode === null || typedPortQuery.isError ? null
    : typedPortQuery.data === undefined ? { code: typedCode, state: 'loading' }
    : { code: typedCode, state: 'found', name: typedPortQuery.data.officialName };
  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02): el aviso de uso interno va con los avisos, antes de los resultados.
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.ports}
          titleRef={heading}
          actions={<PortActions onOpen={setDialog} />}
        />
      }
      search={
        <ListSearchBar
          label={T.text}
          value={search.text ?? ''}
          maxLength={100}
          recentKey="mdm.recientes.puertos"
          validate={(text) => (text.length < TRADE_LOCATION_SEARCH_MIN ? T.textTooShort : null)}
          onSearch={(text) => change({ text: text === '' ? null : text })}
          onType={(text) => setTypedCode(typedCodeOf(text))}
          options={{ label: FILTER_OPTIONS_TEXTS.applied(optionsApplied), applied: optionsApplied, expanded: panel.open, onOpen: panel.show }}
          matches={(text) =>
            portMatches(text, {
              typedPort,
              countries: countryList,
              tenantCountry,
              // Elegir un país desde la barra vacía lo escrito: el país ya acota.
              pickCountry: (alpha2) => change({ countryCode: alpha2, text: null }),
              openPort: (code) => void navigate(portPath(code)),
            })
          }
        />
      }
      filters={<PortFilters search={search} countries={countryList} onChange={change} onClear={clear} />}
      notices={
        <>
          <InternalUseBand />
          {countries.isError && <LoadError subject={T.countriesSubject} error={countries.error} onRetry={() => void countries.refetch()} />}
        </>
      }
    >
      <PortResults search={search} size={size} onClear={clear} />
      {dialog === 'new' && <NewPortSheet onClose={() => setDialog('none')} />}
      {dialog === 'upload' && <ImportUploadSheet onClose={() => setDialog('none')} />}
      <FilterOptionsDialog
        key={panel.key}
        open={panel.open}
        onClose={panel.hide}
        compact={size === 'compact'}
        text={{ label: T.textField, help: T.textFieldHelp, maxLength: 100, validate: (text) => (text.length < TRADE_LOCATION_SEARCH_MIN ? T.textTooShort : null) }}
        fields={[
          { kind: 'select', id: 'country', label: T.country, options: countryOptionsOf(countryList, search.countryCode, tenantCountry), emptyText: T.countryAny },
          { kind: 'select', id: 'function', label: T.function, options: functionOptions(), emptyText: T.functionAny },
          { kind: 'select', id: 'unece', label: T.uneceStatus, options: statusOptions(), emptyText: T.uneceStatusAny },
          { kind: 'select', id: 'origin', label: T.origin, options: originOptions(), emptyText: T.originAny },
          { kind: 'check', id: 'usable', label: T.usableOnly },
          { kind: 'check', id: 'inactive', label: T.includeInactive },
        ]}
        initial={optionValuesOf(search)}
        empty={optionValuesOf(EMPTY_PORT_SEARCH)}
        onApply={(values) => {
          setSearchParams(portSearchToParams(searchOfValues(values)));
          panel.hide();
        }}
      />
    </ListPage>
  );
}

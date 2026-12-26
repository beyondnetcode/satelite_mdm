import { PARTY_STATUSES, type IdentifierScheme, type PartyPage } from '@mdm/contracts';
import {
  Button,
  ChoiceChip,
  EmptyState,
  FilterChip,
  GuardedButton,
  InputChip,
  ListPage,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  SkeletonRows,
  useDocumentTitle,
  useWindowSizeClass,
  type ChoiceOption,
  type ListSearchMatches,
  type SearchSuggestion,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { AccessBlock } from '../../../application/access-override.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { MAX_ROLE_FILTER, PAGE_SIZES, appliedOptionsCount, hasFilters, identifierCandidates, nextSort, normalizeRoleFilter, toPartyQuery, toSearchParams, type OrganizationSearch } from '../../../domain/organization-search.ts';
import { PARTY_STATUS_DISPLAY } from '../../common/PartyStatusTag.tsx';
import { Pagination } from '../../common/Pagination.tsx';
import { MDM_TITLE_SUFFIX, NEW_ORGANIZATION_PATH } from '../../mdm-roots.ts';
import { OrganizationCardList } from './OrganizationCardList.tsx';
import { OrganizationsEmpty } from './OrganizationsEmpty.tsx';
import { OrganizationsTable } from './OrganizationsTable.tsx';
import type { RoleNames } from './organization-display.ts';
import { SearchOptionsDialog } from './SearchOptionsDialog.tsx';
import { ORGANIZATIONS_TEXTS as T } from './texts.ts';
import { useOrganizationSearch } from './use-organization-search.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** Estado de la consulta de resultados como unión discriminada: la pantalla pinta exactamente uno. */
type ResultsView =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly error: unknown }
  | { readonly kind: 'empty'; readonly page: PartyPage }
  | { readonly kind: 'results'; readonly page: PartyPage };

function resultsView(data: PartyPage | undefined, error: unknown, isError: boolean): ResultsView {
  // Ante un fallo nunca se muestra la página anterior como si fuera la actual (UX-MDM-001 §5.3).
  if (isError) return { kind: 'error', error };
  if (data === undefined) return { kind: 'loading' };
  return data.totalCount === 0 ? { kind: 'empty', page: data } : { kind: 'results', page: data };
}

/** En `compact` la lista crece con «Cargar más»: se pide la primera página con un tamaño creciente (hasta 100). */
const COMPACT_STEP = 20;
const MAX_COMPACT = 100;

function useRoleNames(): { readonly names: RoleNames; readonly options: ReadonlyArray<{ readonly id: string; readonly name: string }> } {
  const gateway = useMdmGateway();
  const { data } = useQuery(mdmQueries.roleTypes(gateway));
  return useMemo(() => {
    const items = data?.items ?? [];
    return { names: Object.fromEntries(items.map((type) => [type.code, type.name])), options: items.map((type) => ({ id: type.code, name: type.name })) };
  }, [data]);
}

const statusOptions = (): readonly ChoiceOption[] => PARTY_STATUSES.map((status) => ({ id: status, name: PARTY_STATUS_DISPLAY[status].text }));

/**
 * Coincidencias de la barra (UX-MDM-001 §5.3): si lo escrito es un identificador de un único esquema del país por
 * defecto, su búsqueda exacta va primera y resaltada; si encaja en varios, la de texto va primera y ninguna resaltada.
 */
function identifierMatches(text: string, schemes: readonly IdentifierScheme[], update: (change: Partial<OrganizationSearch>) => void): ListSearchMatches {
  const items = identifierCandidates(text, schemes).map(
    (identifier): SearchSuggestion => ({
      id: identifier.schemeCode,
      label: T.identifierSuggestion(identifier.schemeCode, identifier.value),
      icon: 'tag',
      barText: '',
      onSelect: () => update({ identifier, text: '' }),
    }),
  );
  return { items, preferFirst: items.length === 1 };
}

interface FilterLineProps {
  readonly search: OrganizationSearch;
  readonly update: (change: Partial<OrganizationSearch>) => void;
  readonly clear: () => void;
  readonly roleOptions: readonly ChoiceOption[];
}

/** Chips de la fila de filtros: el identificador aplicado (si lo hay), Rol, Estado y «Limpiar filtros». */
function FilterLine({ search, update, clear, roleOptions }: FilterLineProps) {
  const { identifier, countryCode } = search;
  return (
    <>
      {countryCode !== null && (
        <InputChip icon="public" label={T.countryChip(countryCode)} removeLabel={T.removeCountry(countryCode)} onRemove={() => update({ countryCode: null })} />
      )}
      {identifier !== null && (
        <InputChip
          icon="tag"
          label={T.identifierChip(identifier.schemeCode, identifier.value)}
          removeLabel={T.removeIdentifier(identifier.schemeCode, identifier.value)}
          onRemove={() => update({ identifier: null })}
        />
      )}
      <FilterChip
        label={T.roleChip}
        options={roleOptions.map((option) => ({ value: option.id, label: option.name, disabled: search.roleTypeCodes.length >= MAX_ROLE_FILTER }))}
        selection={search.roleTypeCodes}
        noSelectionText={T.anyRole}
        summary={T.rolesSummary}
        containerHeight={32}
        onChange={(roleTypeCodes) => update({ roleTypeCodes: normalizeRoleFilter(roleTypeCodes) })}
      />
      <ChoiceChip
        label={T.statusFilter}
        options={statusOptions()}
        value={search.status}
        anyText={T.currentStatuses}
        onChange={(status) => update({ status: PARTY_STATUSES.find((value) => value === status) ?? null })}
      />
      {hasFilters(search) && (
        <Button onClick={clear} className="h-8">
          {T.clearFilters}
        </Button>
      )}
    </>
  );
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
function ResultsSkeleton() {
  return <SkeletonRows count={5} rowClassName="h-12 w-full" />;
}

interface ResultsProps {
  readonly view: ResultsView;
  readonly sizeClass: WindowSizeClass;
  readonly search: OrganizationSearch;
  readonly update: (change: Partial<OrganizationSearch>) => void;
  readonly roleNames: RoleNames;
  readonly canRegister: boolean;
  readonly onSearchByIdentifier: () => void;
  readonly onClear: () => void;
  readonly onRetry: () => void;
  /** «Cargar más» de `compact`; `null` si ya se alcanzó el máximo. */
  readonly onLoadMore: (() => void) | null;
}

/** Resultados: exactamente uno de cargando, error, vacío o la lista (tabla o tarjetas según el tamaño). */
function Results({ view, sizeClass, search, update, roleNames, canRegister, onSearchByIdentifier, onClear, onRetry, onLoadMore }: ResultsProps) {
  switch (view.kind) {
    case 'idle':
      return <EmptyState icon="search" title={T.idleTitle}>{T.idleHelp}</EmptyState>;
    case 'loading':
      return <ResultsSkeleton />;
    case 'error':
      return <LoadError subject={T.loading} error={view.error} onRetry={onRetry} />;
    case 'empty':
      return <OrganizationsEmpty search={search} canRegister={canRegister} onSearchByIdentifier={onSearchByIdentifier} onClear={onClear} />;
    case 'results':
      break;
  }
  const { page } = view;
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.count(page.totalCount);
  if (sizeClass === 'compact') {
    return (
      <div className="flex flex-col gap-3">
        <ResultCount>{summary}</ResultCount>
        <OrganizationCardList items={page.items} roleNames={roleNames} totalCount={page.totalCount} />
        {onLoadMore !== null && page.items.length < page.totalCount && (
          <Button variant="tonal" className="self-center" onClick={onLoadMore}>
            {T.loadMore}
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <OrganizationsTable
        items={page.items}
        totalCount={page.totalCount}
        variant={sizeClass === 'medium' ? 'reduced' : 'full'}
        sort={search.sort}
        onSort={(field) => update({ sort: nextSort(search.sort, field) })}
        roleNames={roleNames}
        summary={summary}
      />
      <Pagination
        page={page.page}
        pageSize={search.pageSize}
        pageSizes={PAGE_SIZES}
        totalCount={page.totalCount}
        totalPages={page.totalPages}
        onPage={(next) => update({ page: next })}
        onPageSize={(pageSize) => update({ pageSize })}
      />
    </div>
  );
}

/**
 * «Nueva organización» bloqueada, con su motivo, cuando el anfitrión lo explica: el acceso simulado del prototipo de niveles de
 * acceso, donde depende del rol que el token trae para la sede. Deshabilitado blando (sigue enfocable); el motivo y la salida van en
 * el tooltip y en la descripción accesible, porque en la cabecera no cabe una línea más. Sin motivo, la acción no figura, como
 * siempre (UX-MDM-001 §5.4).
 */
function BlockedRegister({ block }: { readonly block: AccessBlock }) {
  return (
    <GuardedButton variant="filled" icon="add" blocked={block} exitPlacement="tooltip">
      {T.newOrganization}
    </GuardedButton>
  );
}

/**
 * P-MDM-01 «Organizaciones» (UX-MDM-001 §5.3, UI-MDM-001 §3.2; US-MDM-001): una sola barra que reconoce el
 * identificador, «Opciones de búsqueda» para lo avanzado, chips de rol vigente y estado, y resultados en tabla (`medium` o más) o tarjetas (`compact`). La
 * acción «Nueva organización» va en el encabezado de esta pantalla, solo para quien puede registrar: el riel de MDM
 * lleva únicamente destinos.
 */
export function OrganizationsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const sizeClass = useWindowSizeClass();
  const compact = sizeClass === 'compact';
  const inPartyApi = useInPartyApiArea();
  const { search, update, clear } = useOrganizationSearch({ byBusinessUnit: !inPartyApi });
  const roles = useRoleNames();
  // Con los desactivados: una organización puede tener registrado un documento de un tipo ya desactivado (0.7.0).
  const schemes = useQuery(mdmQueries.identifierSchemeNames(gateway));
  const schemeItems = schemes.data?.items ?? [];
  const units = useQuery({ ...mdmQueries.businessUnits(gateway), enabled: !inPartyApi });
  const businessUnitOptions = inPartyApi ? null : (units.data?.items ?? []).map((unit) => ({ id: unit.code, name: unit.name }));
  // `seq` vuelve a montar el panel en cada apertura: su borrador parte de la búsqueda vigente.
  const [options, setOptions] = useState({ open: false, focusIdentifier: false, seq: 0 });
  const applied = appliedOptionsCount(search);
  // El tamaño de la lista de `compact` vuelve al inicial en cuanto cambia la búsqueda (estado derivado de la URL).
  const searchKey = toSearchParams({ ...search, page: 1 }).toString();
  const [growth, setGrowth] = useState({ key: searchKey, size: COMPACT_STEP });
  const compactSize = growth.key === searchKey ? growth.size : COMPACT_STEP;
  const query = toPartyQuery(search, compact ? { page: 1, pageSize: compactSize } : search);
  // Regla de listados vacíos (propuesta de ADR, G-165): sin filtros no se consulta; la lista invita a filtrar.
  const idle = !hasFilters(search);
  const results = useQuery({ ...mdmQueries.parties(gateway, session.role, query), enabled: !idle });
  const view: ResultsView = idle ? { kind: 'idle' } : resultsView(results.data, results.error, results.isError);
  const canRegister = session.can('organization.register');
  const registerBlock = session.blockOf('organization.register');

  function openOptions(focusIdentifier: boolean): void {
    setOptions((current) => ({ open: true, focusIdentifier, seq: current.seq + 1 }));
  }

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.organizations}
          primaryAction={canRegister ? { label: T.newOrganization, to: NEW_ORGANIZATION_PATH } : undefined}
          actions={registerBlock === null ? undefined : <BlockedRegister block={registerBlock} />}
        />
      }
      search={
        <ListSearchBar
          label={T.searchLabel}
          value={search.text}
          recentKey="mdm.recientes.organizaciones"
          textLabel={T.textSuggestion}
          onSearch={(text) => update({ text })}
          matches={(text) => identifierMatches(text, schemeItems, update)}
          options={{ label: T.searchOptionsApplied(applied), applied, expanded: options.open, onOpen: () => openOptions(false) }}
        />
      }
      filters={<FilterLine search={search} update={update} clear={clear} roleOptions={roles.options} />}
    >
      <div className="h-1">{results.isFetching && <LoadingBar subject={T.loading} />}</div>
      <Results
        view={view}
        sizeClass={sizeClass}
        search={search}
        update={update}
        roleNames={roles.names}
        canRegister={canRegister}
        onSearchByIdentifier={() => openOptions(true)}
        onClear={clear}
        onRetry={() => void results.refetch()}
        onLoadMore={compactSize < MAX_COMPACT ? () => setGrowth({ key: searchKey, size: Math.min(compactSize + COMPACT_STEP, MAX_COMPACT) }) : null}
      />
      <SearchOptionsDialog
        key={options.seq}
        open={options.open}
        onClose={() => setOptions((current) => ({ ...current, open: false }))}
        compact={compact}
        focusIdentifier={options.focusIdentifier}
        search={search}
        schemes={schemeItems}
        roleOptions={roles.options}
        businessUnitOptions={businessUnitOptions}
        onApply={(change) => {
          update(change);
          setOptions((current) => ({ ...current, open: false }));
        }}
      />
    </ListPage>
  );
}

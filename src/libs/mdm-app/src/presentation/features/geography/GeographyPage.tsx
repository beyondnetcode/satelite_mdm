import { ListPage, ListSearchBar, LoadError, LoadingBar, useDocumentTitle, useWindowSizeClass } from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { useCallback, useRef, useState } from 'react';
import { useMdmSession } from '../../../application/session-context.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import { EMPTY_GEOGRAPHY_SEARCH, geographyOptionsCount } from '../../../domain/geography-search.ts';
import { FILTER_OPTIONS_TEXTS, FilterOptionsDialog } from '../../common/FilterOptionsDialog.tsx';
import { useAdvancedSearch } from '../../common/use-advanced-search.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { useFocusRescue } from '../../common/use-focus-rescue.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { FilterLine, GeographyActions } from './GeographyFilters.tsx';
import { PlaceResults } from './GeographyResults.tsx';
import { MIN_NAME, geographyMatches, optionFields, optionValuesOf, searchChangeOf, useGeographyData, useGeographyFilters } from './geography-screen.ts';
import { NewCountrySheet } from './NewCountrySheet.tsx';
import { NewPlaceSheet } from './NewPlaceSheet.tsx';
import { GEOGRAPHY_LIST_TEXTS as T } from './texts.ts';

export function GeographyPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const size = useWindowSizeClass();
  const inApi = useInPartyApiArea();
  const [showNewPlace, setShowNewPlace] = useState(false);
  const [showNewCountry, setShowNewCountry] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const [filtersApplied, setFiltersApplied] = useState(false);
  // «Limpiar filtros» desaparece al limpiar: el foco que tenía va al título, no se pierde en el documento (WCAG 2.4.3).
  const rescueFocus = useFocusRescue(fallback, filtersApplied);
  const filters = useGeographyFilters(rescueFocus);
  if (filtersApplied !== filters.canClear) setFiltersApplied(filters.canClear);
  const { idle, countries, countryList, levels, places } = useGeographyData(filters);
  const tenantCountry = useTenantCountry();
  const panel = useAdvancedSearch();
  const optionsApplied = geographyOptionsCount(filters.search);

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.geography}
          titleRef={heading}
          actions={
            <GeographyActions
              // `mdm-api` aún no registra países ni lugares a mano (G-767).
              canApprove={!inApi && session.can('geography.approve')}
              canMaintain={!inApi && session.can('geography.maintain')}
              onNewCountry={() => setShowNewCountry(true)}
              onNewPlace={() => setShowNewPlace(true)}
            />
          }
        />
      }
      search={
        <ListSearchBar
          label={T.searchLabel}
          value={filters.query.name ?? ''}
          maxLength={100}
          recentKey="mdm.recientes.geografia"
          textLabel={(text) => T.searchName(text)}
          // Un nombre de un solo carácter no se busca: la barra lo rechaza (D-051) y la lista que ya estaba sigue.
          validate={(name) => (name.length < MIN_NAME ? T.nameTooShort : null)}
          onSearch={(name) => filters.applyText({ name: name.length === 0 ? null : name, code: null })}
          options={{ label: FILTER_OPTIONS_TEXTS.applied(optionsApplied), applied: optionsApplied, expanded: panel.open, onOpen: panel.show }}
          matches={(text) => geographyMatches(text, { apply: filters.applyText, pickCountry: filters.pickCountry, countries: countryList, tenantCountry })}
        />
      }
      filters={
        <FilterLine
          countries={countryList}
          countryCode={filters.countryCode}
          levels={levels}
          level={filters.level}
          status={filters.query.statuses?.[0] ?? null}
          type={filters.query.type}
          typeLocked={filters.parentId !== null}
          code={filters.query.code}
          parentId={filters.parentId}
          canClear={filters.canClear}
          onCountry={filters.chooseCountry}
          onLevel={filters.chooseLevel}
          onStatus={filters.chooseStatus}
          onType={filters.chooseType}
          onClearCode={() => filters.applyText({ code: null })}
          onClearParent={filters.clearParent}
          onClear={filters.clearAll}
        />
      }
      notices={countries.isError && <LoadError subject={T.countriesSubject} error={countries.error} onRetry={() => void countries.refetch()} />}
    >
      <div className="h-1">{(places.isFetching || countries.isFetching) && <LoadingBar subject={T.loadingPlaces} />}</div>
      <PlaceResults idle={idle} noCountries={countries.data?.items.length === 0} result={places} size={size} onRetry={() => void places.refetch()} />
      {showNewPlace && <NewPlaceSheet onClose={() => setShowNewPlace(false)} />}
      {showNewCountry && <NewCountrySheet onClose={() => setShowNewCountry(false)} />}
      <FilterOptionsDialog
        key={panel.key}
        open={panel.open}
        onClose={panel.hide}
        compact={size === 'compact'}
        text={{ label: T.nameField, help: T.nameFieldHelp, maxLength: 100, validate: (name) => (name.length < MIN_NAME ? T.nameTooShort : null) }}
        fields={optionFields(countryList, tenantCountry, filters.search.countryCode, levels)}
        initial={optionValuesOf(filters.search)}
        empty={optionValuesOf(EMPTY_GEOGRAPHY_SEARCH)}
        onApply={(values) => {
          filters.applyOptions(searchChangeOf(values, filters.search));
          panel.hide();
        }}
      />
    </ListPage>
  );
}

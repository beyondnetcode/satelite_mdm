import { ListPage, ListSearchBar, LoadingBar, useDocumentTitle, useWindowSizeClass, type ListSearchMatches } from '@suite/ui';
import { useToday } from '../../../application/tenant-region.ts';
import { PageHeader } from '@suite/header';
import { EMPTY_SERVICE_SEARCH, hasSliceFilters, serviceOptionsCount } from '../../../domain/service-search.ts';
import { FILTER_OPTIONS_TEXTS, FilterOptionsDialog } from '../../common/FilterOptionsDialog.tsx';
import { useAdvancedSearch } from '../../common/use-advanced-search.ts';
import { MDM_TITLE_SUFFIX, NEW_SERVICE_PATH, servicePath } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { FilterLine, currentUnitOptions, openSiteOptions, optionFields, optionValuesOf, searchChangeOf, type OptionLists } from './ServicesFilters.tsx';
import { CatalogPanel, SheetPanel, SlicePanel } from './ServicesPanels.tsx';
import { SERVICES_TEXTS as T } from './texts.ts';
import { activeOptions, nameOf } from './use-service-catalogs.ts';
import { sliceEmptyTitle, suggestionMatches, useServiceScreen } from './use-services-screen.ts';

/**
 * P-SRV-01 «Servicios» (UI-MDM-003 §2): una sola barra con sugerencias, chips de uso, estado, categoría y servicio integral, la bandeja
 * del aprobador como chip «Pendientes de aprobación» y resultados en tabla (`medium` o más) o lista (`compact`).
 * «Nuevo servicio» va en el encabezado, solo para quien mantiene el maestro: el riel lleva únicamente destinos.
 */
export function ServicesPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const sizeClass = useWindowSizeClass();
  const screen = useServiceScreen();
  const { search, update, clear, catalogs, flags, sheet, slice, measured, sliceItems, view, results } = screen;
  const today = useToday();
  const panel = useAdvancedSearch();
  const optionsApplied = serviceOptionsCount(search);
  const lists: OptionLists = {
    categories: [...catalogs.categories.values()].map((item) => ({ id: item.code, name: item.name })),
    measures: activeOptions(catalogs.units),
    companies: (screen.companies ?? []).map((party) => ({ id: party.id, name: `${party.legalName} (${party.code})` })),
    units: currentUnitOptions(screen.places.units),
    sites: openSiteOptions(screen.places.sites),
  };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.services}
          primaryAction={screen.session.can('service.maintain') ? { label: T.newService, to: NEW_SERVICE_PATH } : undefined}
        />
      }
      search={
        <ListSearchBar
          label={T.searchLabel}
          value={search.text}
          maxLength={200}
          recentKey="mdm.recientes.servicios"
          textLabel={T.textSuggestion}
          onSearch={(text) => update({ text })}
          onType={screen.setTyped}
          matches={(text): ListSearchMatches => suggestionMatches(text, screen.typed, { items: screen.suggestions.data?.items, fetching: screen.suggestions.isFetching, failed: screen.suggestions.isError }, (id) => void screen.navigate(servicePath(id)))}
          options={{ label: FILTER_OPTIONS_TEXTS.applied(optionsApplied), applied: optionsApplied, expanded: panel.open, onOpen: panel.show }}
        />
      }
      filters={
        <FilterLine
          search={search}
          update={update}
          clear={clear}
          categoryOptions={lists.categories}
          measureOptions={lists.measures}
          companyOptions={lists.companies}
          unitOptions={lists.units}
          siteOptions={lists.sites}
          canApprove={screen.canApprove}
          slices={screen.slices}
          withSites={screen.withSites}
        />
      }
    >
      <div className="h-1">{screen.fetching && <LoadingBar subject={T.loading} />}</div>
      <SheetPanel sheetOn={flags.sheetOn} failure={sheet.failure} pending={sheet.pending} truncated={sheet.truncated} rows={sheet.rows} catalogs={catalogs} parties={sheet.partyNames} units={sheet.unitNames} today={today} />
      <SlicePanel ready={flags.sliceReady} sliceError={slice.error} sliceFailed={slice.isError} measureError={measured.error} measureFailed={measured.isError} pending={slice.isPending || screen.measurePending} items={sliceItems} measure={nameOf(catalogs.units, search.unitOfMeasureCode)} emptyTitle={sliceEmptyTitle(search)} retrySlice={slice.refetch} retryMeasure={measured.refetch} />
      <CatalogPanel view={view} showIdle={!hasSliceFilters(search) && !flags.sheetOn} sizeClass={sizeClass} search={search} catalogs={catalogs} today={today} retry={results.refetch} update={update} />
      <FilterOptionsDialog
        key={panel.key}
        open={panel.open}
        onClose={panel.hide}
        compact={sizeClass === 'compact'}
        text={{ label: T.textField, maxLength: 200, validate: () => null }}
        fields={optionFields(lists, { partyApplied: search.partyId !== null, canApprove: screen.canApprove, slices: screen.slices, withSites: screen.withSites })}
        initial={optionValuesOf(search)}
        empty={optionValuesOf(EMPTY_SERVICE_SEARCH)}
        onApply={(values) => {
          update(searchChangeOf(values, search, screen.canApprove));
          panel.hide();
        }}
      />
    </ListPage>
  );
}

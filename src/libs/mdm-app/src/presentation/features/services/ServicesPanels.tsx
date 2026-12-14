import type { ServiceUsageAssignmentSearchItem } from '@mdm/contracts';
import { EmptyState, LoadError, ResultCount } from '@suite/ui';
import { SERVICE_PAGE_SIZES, type ServiceSearch, type ServiceSheetRow } from '../../../domain/service-search.ts';
import { Pagination } from '../../common/Pagination.tsx';
import { ResultsSkeleton, ServiceCardList, ServicesTable, SheetTable, SliceTable } from './ServicesTables.tsx';
import { SERVICES_TEXTS as T } from './texts.ts';
import type { ServiceCatalogs } from './use-service-catalogs.ts';
import type { ResultsView } from './use-services-screen.ts';

/* Qué pinta cada zona de resultados de P-SRV-01 «Servicios»: espera, error, vacío o la vista que corresponde (G-1867). */

export function SheetPanel(props: {
  readonly sheetOn: boolean;
  readonly failure: { readonly error: unknown; readonly refetch: () => Promise<unknown> } | undefined;
  readonly pending: boolean;
  readonly truncated: boolean;
  readonly rows: readonly ServiceSheetRow[];
  readonly catalogs: ServiceCatalogs;
  readonly parties: ReadonlyMap<string, string>;
  readonly units: ReadonlyMap<string, string>;
  readonly today: string;
}) {
  if (!props.sheetOn) return null;
  if (props.failure !== undefined) return <LoadError subject={T.loading} error={props.failure.error} onRetry={() => void props.failure?.refetch()} />;
  if (props.pending) return <ResultsSkeleton />;
  return (
    <div className="flex flex-col gap-4">
      {props.truncated && <p className="text-body-medium text-on-surface-variant">{T.sheetPartial}</p>}
      {props.rows.length === 0 ? <EmptyState icon="search" announce title={T.empty} /> : <SheetTable rows={props.rows} catalogs={props.catalogs} parties={props.parties} units={props.units} today={props.today} />}
    </div>
  );
}

export function SlicePanel(props: {
  readonly ready: boolean;
  readonly sliceError: unknown;
  readonly sliceFailed: boolean;
  readonly measureError: unknown;
  readonly measureFailed: boolean;
  readonly pending: boolean;
  readonly items: readonly ServiceUsageAssignmentSearchItem[];
  readonly measure: string | null;
  readonly emptyTitle: string;
  readonly retrySlice: () => Promise<unknown>;
  readonly retryMeasure: () => Promise<unknown>;
}) {
  if (!props.ready) return null;
  if (props.sliceFailed) return <LoadError subject={T.loading} error={props.sliceError} onRetry={() => void props.retrySlice()} />;
  if (props.measureFailed) return <LoadError subject={T.loading} error={props.measureError} onRetry={() => void props.retryMeasure()} />;
  if (props.pending) return <ResultsSkeleton />;
  if (props.items.length === 0) return <EmptyState icon="search" announce title={props.emptyTitle} />;
  return <SliceTable items={props.items} measure={props.measure} />;
}

export function CatalogPanel(props: {
  readonly view: ResultsView;
  readonly showIdle: boolean;
  readonly sizeClass: string;
  readonly search: ServiceSearch;
  readonly catalogs: ServiceCatalogs;
  readonly today: string;
  readonly retry: () => Promise<unknown>;
  readonly update: (patch: Partial<ServiceSearch>) => void;
}) {
  if (props.view.kind === 'idle' && props.showIdle) {
    return (
      <EmptyState icon="search" title={T.idleTitle}>
        {T.idleHelp}
      </EmptyState>
    );
  }
  if (props.view.kind === 'loading') return <ResultsSkeleton />;
  if (props.view.kind === 'error') return <LoadError subject={T.loading} error={props.view.error} onRetry={() => void props.retry()} />;
  if (props.view.kind === 'empty') return <EmptyState icon="search" announce title={T.empty} />;
  if (props.view.kind !== 'results') return null;
  const page = props.view.page;
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de la lista (UI-SUITE-001 §4.2).
  const summary = T.count(page.totalCount);
  return (
    <div className="flex flex-col gap-4">
      {props.sizeClass === 'compact' ? (
        <div className="flex flex-col gap-3">
          <ResultCount>{summary}</ResultCount>
          <ServiceCardList items={page.items} catalogs={props.catalogs} today={props.today} totalCount={page.totalCount} />
        </div>
      ) : (
        <ServicesTable
          items={page.items}
          catalogs={props.catalogs}
          today={props.today}
          full={props.sizeClass !== 'medium'}
          totalCount={page.totalCount}
          pinMeasure={props.search.unitOfMeasureCode !== null}
          summary={summary}
        />
      )}
      <Pagination page={page.page} pageSize={props.search.pageSize} pageSizes={SERVICE_PAGE_SIZES} totalCount={page.totalCount} totalPages={page.totalPages} onPage={(next) => props.update({ page: next })} onPageSize={(pageSize) => props.update({ pageSize })} />
    </div>
  );
}

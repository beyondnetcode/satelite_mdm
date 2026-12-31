import type { ProductType, ShipmentType } from '@mdm/contracts';
import { ListPage, Tabs, panelId, tabId, useDocumentTitle } from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { logisticsQueries } from '../../../application/logistics-queries.ts';
import { useLogisticsCache } from '../../../application/logistics-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useToday } from '../../../application/tenant-region.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { INITIAL_CATALOG_FILTER, type CatalogColumn, type CatalogFilterState } from '../logistics-catalog/CatalogList.tsx';
import { CatalogTab } from '../logistics-catalog/CatalogTab.tsx';
import type { ContainerTabProps } from '../containers/ContainerTabs.tsx';
import { MDM_TITLE_SUFFIX, PRODUCT_TYPES_PATH, SHIPMENT_TYPES_PATH } from '../../mdm-roots.ts';
import { ProductTypeDialog, ShipmentTypeDialog } from './CargoTypeDialogs.tsx';
import {
  CARGO_COLUMNS,
  CARGO_TOGGLE_TEXTS as G,
  CARGO_TYPES_PAGE_TEXTS as T,
  MODALITY_LABEL,
  PRODUCT_TYPE_DIALOG_TEXTS,
  PRODUCT_TYPE_TEXTS,
  SHIPMENT_TYPE_DIALOG_TEXTS,
  SHIPMENT_TYPE_TEXTS,
} from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** Pestañas de «Tipos de carga»: cada una tiene su dirección (`/mdm/tipos-de-carga/productos|embarques`). */
const TABS = ['products', 'shipments'] as const;
type Tab = (typeof TABS)[number];

const TAB_PATH: Readonly<Record<Tab, string>> = { products: PRODUCT_TYPES_PATH, shipments: SHIPMENT_TYPES_PATH };
/** Se lee al pintar (no al importar): el texto sigue el idioma actual. */
const tabLabel = (tab: Tab): string => (tab === 'products' ? T.productsTab : T.shipmentsTab);
const SEGMENT_TAB: Readonly<Record<string, Tab>> = { productos: 'products', embarques: 'shipments' };
const BASE_ID = 'mdm-tipos-de-carga';

function isTab(id: string): id is Tab {
  return (TABS as readonly string[]).includes(id);
}

function queryOf<T>(result: { readonly data: { readonly items: readonly T[] } | undefined; readonly isFetching: boolean; readonly error: unknown; readonly refetch: () => unknown; readonly dataUpdatedAt: number }) {
  return { data: result.data?.items, isFetching: result.isFetching, error: result.error, refetch: () => void result.refetch(), updatedAt: result.dataUpdatedAt };
}

/** Pestaña «Tipos de producto» (US-CEX-032 y 033; PT-01 a PT-06): código, nombre y estado. */
function ProductTypesTab({ canMaintain, canValidate, today, cache, fallback, filter }: ContainerTabProps) {
  const gateway = useMdmGateway();
  const query = queryOf(useQuery(logisticsQueries.productTypes(gateway)));
  return (
    <CatalogTab<ProductType>
      kind="product-type"
      query={query}
      texts={PRODUCT_TYPE_TEXTS}
      columns={[]}
      writes={{
        activateId: 'PT-05',
        deactivateId: 'PT-06',
        activate: (code, version) => gateway.activateProductType(code, version),
        deactivate: (code, version) => gateway.deactivateProductType(code, version),
        reload: cache.reloadProductType,
      }}
      canMaintain={canMaintain}
      canValidate={canValidate}
      today={today}
      afterWrite={cache.afterWrite}
      fallback={fallback}
      filter={filter}
      notFoundSubject="el tipo de producto"
      createdText={PRODUCT_TYPE_DIALOG_TEXTS.created}
      toggleLines={() => ({ deactivateLine: G.deactivateLine })}
      renderForm={(props) => <ProductTypeDialog {...props} cache={cache} />}
    />
  );
}

/** Pestaña «Tipos de embarque» (US-CEX-032 y 034; ST-01 a ST-06): código, nombre, modalidad y estado. */
function ShipmentTypesTab({ canMaintain, canValidate, today, cache, fallback, filter }: ContainerTabProps) {
  const gateway = useMdmGateway();
  const query = queryOf(useQuery(logisticsQueries.shipmentTypes(gateway)));
  const columns: ReadonlyArray<CatalogColumn<ShipmentType>> = [{ id: 'modality', heading: CARGO_COLUMNS.modality, inMedium: true, cell: (item) => <span>{MODALITY_LABEL[item.modality]}</span> }];
  return (
    <CatalogTab<ShipmentType>
      kind="shipment-type"
      query={query}
      texts={SHIPMENT_TYPE_TEXTS}
      columns={columns}
      writes={{
        activateId: 'ST-05',
        deactivateId: 'ST-06',
        activate: (code, version) => gateway.activateShipmentType(code, version),
        deactivate: (code, version) => gateway.deactivateShipmentType(code, version),
        reload: cache.reloadShipmentType,
      }}
      canMaintain={canMaintain}
      canValidate={canValidate}
      today={today}
      afterWrite={cache.afterWrite}
      fallback={fallback}
      filter={filter}
      notFoundSubject="el tipo de embarque"
      createdText={SHIPMENT_TYPE_DIALOG_TEXTS.created}
      toggleLines={() => ({ deactivateLine: G.deactivateLine })}
      renderForm={(props) => <ShipmentTypeDialog {...props} cache={cache} />}
    />
  );
}

/**
 * «Tipos de carga» con sus pestañas «Tipos de producto» y «Tipos de embarque» (API-MDM-005 0.7.0 §3.10 y §3.11,
 * propuesta; UX-MDM-005 US-CEX-032 a 035): los dos catálogos que SIL tenía como propios y ahora mantiene MDM (PR #266).
 * Mismo comportamiento que «Contenedores»: la pestaña vive en la dirección, una desconocida lleva a la primera, cada
 * pestaña lee solo su catálogo y conserva su filtro. Consultar es de todos; el servidor decide cada escritura.
 */
export function CargoTypesPage() {
  const { tab: segment } = useParams();
  const tab = segment === undefined ? null : (SEGMENT_TAB[segment] ?? null);
  useDocumentTitle(tab === null || tab === 'products' ? T.title : `${tabLabel(tab)} · ${T.title}`, MDM_TITLE_SUFFIX);
  const navigate = useNavigate();
  const session = useMdmSession();
  const cache = useLogisticsCache();
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const [filters, setFilters] = useState<Readonly<Record<Tab, CatalogFilterState>>>({ products: INITIAL_CATALOG_FILTER, shipments: INITIAL_CATALOG_FILTER });
  const canMaintain = session.can('logistics.maintain');

  const today = useToday();

  if (tab === null) return <Navigate to={PRODUCT_TYPES_PATH} replace />;

  const shared: Omit<ContainerTabProps, 'filter'> = {
    canMaintain,
    canValidate: canMaintain && session.can('logistics.approve'),
    today,
    cache,
    fallback,
  };
  const filter = { value: filters[tab], onChange: (next: CatalogFilterState) => setFilters((previous) => ({ ...previous, [tab]: next })) };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage header={<PageHeader title={T.title} help={MDM_PAGE_HELP.cargoTypes} />}>
      <Tabs
        label={T.tabs}
        baseId={BASE_ID}
        value={tab}
        onChange={(id) => {
          if (isTab(id)) void navigate(TAB_PATH[id], { replace: true });
        }}
        items={TABS.map((id) => ({ id, label: tabLabel(id) }))}
      />
      <div role="tabpanel" id={panelId(BASE_ID)} aria-labelledby={tabId(BASE_ID, tab)} className="flex flex-col gap-6 pt-4">
        <h2 ref={heading} tabIndex={-1} className="sr-only">
          {tabLabel(tab)}
        </h2>
        {tab === 'products' && <p className="text-body-medium text-on-surface-variant">{T.productsHelp}</p>}
        {tab === 'products' && <ProductTypesTab key="products" {...shared} filter={filter} />}
        {tab === 'shipments' && <ShipmentTypesTab key="shipments" {...shared} filter={filter} />}
      </div>
    </ListPage>
  );
}

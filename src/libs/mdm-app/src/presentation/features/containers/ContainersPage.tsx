import { ListPage, Tabs, panelId, tabId, useDocumentTitle } from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useCallback, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useLogisticsCache } from '../../../application/logistics-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useToday } from '../../../application/tenant-region.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { INITIAL_CATALOG_FILTER, type CatalogFilterState } from '../logistics-catalog/CatalogList.tsx';
import { CONTAINER_SIZES_PATH, CONTAINER_TECHNOLOGIES_PATH, CONTAINER_TYPES_PATH, MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { ContainerSizesTab, ContainerTechnologiesTab, ContainerTypesTab, type ContainerTabProps } from './ContainerTabs.tsx';
import { CONTAINER_PAGE_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** Pestañas de P-CEX-03: cada una tiene su dirección (`/mdm/contenedores/tipos|tamanos|tecnologias`). */
const TABS = ['types', 'sizes', 'technologies'] as const;
type Tab = (typeof TABS)[number];

const TAB_PATH: Readonly<Record<Tab, string>> = { types: CONTAINER_TYPES_PATH, sizes: CONTAINER_SIZES_PATH, technologies: CONTAINER_TECHNOLOGIES_PATH };
const tabLabel = (): Readonly<Record<Tab, string>> => ({ types: T.typesTab, sizes: T.sizesTab, technologies: T.technologiesTab });
const SEGMENT_TAB: Readonly<Record<string, Tab>> = { tipos: 'types', tamanos: 'sizes', tecnologias: 'technologies' };
const BASE_ID = 'mdm-contenedores';

function tabOfSegment(segment: string | undefined): Tab | null {
  return segment === undefined ? null : (SEGMENT_TAB[segment] ?? null);
}

function isTab(id: string): id is Tab {
  return (TABS as readonly string[]).includes(id);
}

const INITIAL_FILTERS: Readonly<Record<Tab, CatalogFilterState>> = { types: INITIAL_CATALOG_FILTER, sizes: INITIAL_CATALOG_FILTER, technologies: INITIAL_CATALOG_FILTER };

/**
 * P-CEX-03 «Contenedores» con sus pestañas «Tipos», «Tamaños» y «Tecnologías» (UX-MDM-005 US-CEX-006 a 013 y 027, §4.1
 * y §5.2; API-MDM-005 0.3.0 §3.3 a §3.5). La pestaña vive en la dirección —el enlace compartido y «Atrás» llevan a la
 * misma— y una desconocida lleva a «Tipos». La pantalla no se vuelve a montar al cambiar de pestaña ni el marco mueve
 * el foco (`mdmScreenKey`); cada pestaña lee solo su catálogo, de modo que un fallo de carga queda en ella, y conserva
 * su filtro mientras no se sale de la pantalla (SU-CEX-08). Consultar es de todos; el servidor decide cada escritura.
 */
export function ContainersPage() {
  const { tab: segment } = useParams();
  const tab = tabOfSegment(segment);
  useDocumentTitle(tab === null || tab === 'types' ? T.title : `${tabLabel()[tab]} · ${T.title}`, MDM_TITLE_SUFFIX);
  const navigate = useNavigate();
  const session = useMdmSession();
  const cache = useLogisticsCache();
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const canMaintain = session.can('logistics.maintain');

  const today = useToday();

  if (tab === null) return <Navigate to={CONTAINER_TYPES_PATH} replace />;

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
    <ListPage header={<PageHeader title={T.title} help={MDM_PAGE_HELP.containers} />}>
      <Tabs
        label={T.tabs}
        baseId={BASE_ID}
        value={tab}
        onChange={(id) => {
          if (isTab(id)) void navigate(TAB_PATH[id], { replace: true });
        }}
        items={TABS.map((id) => ({ id, label: tabLabel()[id] }))}
      />
      <div role="tabpanel" id={panelId(BASE_ID)} aria-labelledby={tabId(BASE_ID, tab)} className="flex flex-col gap-6 pt-4">
        <h2 ref={heading} tabIndex={-1} className="sr-only">
          {tabLabel()[tab]}
        </h2>
        {tab === 'technologies' && <p className="text-body-medium text-on-surface-variant">{T.technologiesHelp}</p>}
        {tab === 'types' && <ContainerTypesTab key="types" {...shared} filter={filter} />}
        {tab === 'sizes' && <ContainerSizesTab key="sizes" {...shared} filter={filter} />}
        {tab === 'technologies' && <ContainerTechnologiesTab key="technologies" {...shared} filter={filter} />}
      </div>
    </ListPage>
  );
}

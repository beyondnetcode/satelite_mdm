import { DANGEROUS_GOODS_CLASS_CODE_PATTERN, XLSX_MEDIA_TYPE } from '@mdm/contracts';
import { Button, ListPage, Tabs, downloadFile, panelId, tabId, useDocumentTitle, useSnackbar } from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useDangerousGoodsTemplate } from '../../../application/dangerous-goods-import.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { logisticsQueries, useLogisticsCache } from '../../../application/logistics-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useToday } from '../../../application/tenant-region.ts';
import { dangerousGoodsIndicators, type IndicatorCount } from '../../../domain/dangerous-goods.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { logProblem } from '../../common/problem-text.ts';
import { DANGEROUS_GOODS_CLASSES_PATH, DANGEROUS_GOODS_CLASS_PARAM, DANGEROUS_GOODS_DIVISIONS_PATH, MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { INITIAL_CATALOG_FILTER, type CatalogFilterState } from '../logistics-catalog/CatalogList.tsx';
import { DangerousGoodsImportSheet } from './DangerousGoodsImportSheet.tsx';
import { DangerousGoodsClassesTab, DangerousGoodsDivisionsTab, type DangerousGoodsTabProps } from './DangerousGoodsTabs.tsx';
import { DANGEROUS_GOODS_PAGE_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** Pestañas con su dirección (`/mdm/clases-imo/categorias|imo`); sin pestaña o con una desconocida, «Categorías». */
const TABS = ['classes', 'divisions'] as const;
type Tab = (typeof TABS)[number];

const TAB_PATH: Readonly<Record<Tab, string>> = { classes: DANGEROUS_GOODS_CLASSES_PATH, divisions: DANGEROUS_GOODS_DIVISIONS_PATH };
const tabLabel = (): Readonly<Record<Tab, string>> => ({ classes: T.classesTab, divisions: T.divisionsTab });
const SEGMENT_TAB: Readonly<Record<string, Tab>> = { categorias: 'classes', imo: 'divisions' };
const BASE_ID = 'mdm-clases-imo';
const INITIAL_FILTERS: Readonly<Record<Tab, CatalogFilterState>> = { classes: INITIAL_CATALOG_FILTER, divisions: INITIAL_CATALOG_FILTER };

function tabOfSegment(segment: string | undefined): Tab | null {
  return segment === undefined ? null : (SEGMENT_TAB[segment] ?? null);
}

function isTab(id: string): id is Tab {
  return (TABS as readonly string[]).includes(id);
}

function Indicator({ label, help, count }: { readonly label: string; readonly help: string; readonly count: IndicatorCount }) {
  return (
    <div className="flex min-w-40 flex-1 flex-col gap-1 rounded-md border border-outline-variant px-4 py-3">
      <dt className="text-label-large text-on-surface">{label}</dt>
      <dd className="flex flex-col">
        <span className="text-headline-small tabular-nums text-on-surface">{count.classes + count.divisions}</span>
        <span className="text-body-small text-on-surface-variant">{T.breakdown(count.classes, count.divisions)}</span>
        <span className="text-body-small text-on-surface-variant">{help}</span>
      </dd>
    </div>
  );
}

/** Indicadores de la cabecera: se calculan sobre lo cargado y solo se muestran cuando están las dos listas. */
function Indicators({ today }: { readonly today: string }) {
  const gateway = useMdmGateway();
  const classes = useQuery(logisticsQueries.dangerousGoodsClasses(gateway)).data?.items;
  const divisions = useQuery(logisticsQueries.dangerousGoodsDivisions(gateway)).data?.items;
  if (classes === undefined || divisions === undefined) return <div aria-hidden="true" className="min-h-28" />;
  const counts = dangerousGoodsIndicators(classes, divisions, today);
  return (
    <section aria-label={T.indicators}>
      <dl className="flex min-h-28 flex-wrap gap-2">
        <Indicator label={T.complete} help={T.completeHelp} count={counts.complete} />
        <Indicator label={T.pending} help={T.pendingHelp} count={counts.pending} />
        <Indicator label={T.observed} help={T.observedHelp} count={counts.observed} />
      </dl>
    </section>
  );
}

/** «Descargar plantilla» (DI-01): el libro con las filas actuales, entregado como descarga. */
function TemplateButton() {
  const download = useDangerousGoodsTemplate();
  const snackbar = useSnackbar();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outlined"
     
      aria-busy={busy}
      aria-disabled={busy ? true : undefined}
      onClick={() => {
        if (busy) return;
        setBusy(true);
        download()
          .then((blob) => downloadFile(blob, T.templateFile, XLSX_MEDIA_TYPE))
          .catch((error: unknown) => {
            logProblem('DI-01', error);
            snackbar.show({ text: T.templateFailed });
          })
          .finally(() => setBusy(false));
      }}
    >
      {T.templateAction}
    </Button>
  );
}

/**
 * «Clases IMO» (API-MDM-005 0.6.0 §3.7 a §3.9): cabecera con los indicadores —completos, pendientes de validar y
 * observados—, pestañas «Categorías» e «IMO» en la dirección y, para quien mantiene, «Importar Excel» y «Descargar
 * plantilla». Catálogos pequeños: se cargan al abrir, sin filtro mínimo (D-090). El filtro de categoría de la pestaña
 * «IMO» va en la dirección (`?categoria=`) y se valida contra el patrón antes de usarlo.
 */
export function DangerousGoodsPage() {
  const { tab: segment } = useParams();
  const tab = tabOfSegment(segment);
  useDocumentTitle(tab === null || tab === 'classes' ? T.title : `${tabLabel()[tab]} · ${T.title}`, MDM_TITLE_SUFFIX);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const session = useMdmSession();
  const cache = useLogisticsCache();
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<'import'>(fallback, 0);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const today = useToday();
  const canMaintain = session.can('logistics.maintain');

  if (tab === null) return <Navigate to={DANGEROUS_GOODS_CLASSES_PATH} replace />;

  const raw = params.get(DANGEROUS_GOODS_CLASS_PARAM);
  const classCode = raw !== null && DANGEROUS_GOODS_CLASS_CODE_PATTERN.test(raw) ? raw : null;
  const shared: Omit<DangerousGoodsTabProps, 'filter'> = { canMaintain, canValidate: canMaintain && session.can('logistics.approve'), today, cache, fallback };
  const filter = { value: filters[tab], onChange: (next: CatalogFilterState) => setFilters((previous) => ({ ...previous, [tab]: next })) };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02): los indicadores, como avisos, entre la cabecera y las pestañas.
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.dangerousGoods}
          actions={
            canMaintain ? (
              <div className="flex flex-wrap gap-2">
                <TemplateButton />
                <Button
                  variant="filled"
                  onClick={(event) => {
                    const trigger = event.currentTarget;
                    host.open('import', () => (trigger.isConnected ? trigger : null));
                  }}
                >
                  {T.importAction}
                </Button>
              </div>
            ) : undefined
          }
        />
      }
      notices={<Indicators today={today} />}
    >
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
        {tab === 'classes' && <DangerousGoodsClassesTab key="classes" {...shared} filter={filter} />}
        {tab === 'divisions' && (
          <DangerousGoodsDivisionsTab
            key="divisions"
            {...shared}
            filter={filter}
            classCode={classCode}
            onClassChange={(next) => setParams(next === null ? {} : { [DANGEROUS_GOODS_CLASS_PARAM]: next }, { replace: true })}
          />
        )}
      </div>
      {host.dialog === 'import' && <DangerousGoodsImportSheet onClose={host.close} />}
    </ListPage>
  );
}

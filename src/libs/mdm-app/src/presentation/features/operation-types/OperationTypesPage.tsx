import type { OperationRegime } from '@mdm/contracts';
import { ListPage, Tabs, panelId, tabId, useDocumentTitle } from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { logisticsQueries, useLogisticsCache } from '../../../application/logistics-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { limaToday } from '../../../domain/field-rules.ts';
import { axisOf } from '../../../domain/logistics-catalog.ts';
import { NotFound } from '../../common/NotFound.tsx';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { MDM_TITLE_SUFFIX, OPERATION_REGIMES_PATH, OPERATION_TYPES_PATH } from '../../mdm-roots.ts';
import { OperationTypesTab } from './OperationTypesTab.tsx';
import { RegimesTab } from './RegimesTab.tsx';
import { AXIS_LABEL, OPERATION_TYPE_PAGE_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** Pestañas de P-CEX-01: van en la dirección (`/mdm/tipos-de-operacion[/regimenes]`). */
const TABS = ['types', 'regimes'] as const;
type Tab = (typeof TABS)[number];

const TAB_PATH: Readonly<Record<Tab, string>> = { types: OPERATION_TYPES_PATH, regimes: OPERATION_REGIMES_PATH };
const TAB_LABEL: Readonly<Record<Tab, string>> = { types: T.typesTab, regimes: T.regimesTab };
const BASE_ID = 'mdm-tipos-de-operacion';

function tabOfSegment(segment: string | undefined): Tab | null {
  if (segment === undefined) return 'types';
  return segment === 'regimenes' ? 'regimes' : null;
}

/**
 * P-CEX-01 «Tipos de operación» con sus pestañas «Tipos de operación» y «Regímenes» (P-CEX-02; UX-MDM-005 US-CEX-001 a
 * 005 y 027, §4.1 y §5.2; API-MDM-005 0.2.0 §3.1 y §3.2). La pestaña vive en la dirección y la pantalla no se vuelve a
 * montar al cambiarla: el marco tampoco mueve el foco (`mdmScreenKey`). Ambos catálogos se leen al abrir: el tipo pinta
 * su régimen y el régimen cuenta los tipos que lo usan. Consultar es de todos; el servidor decide cada escritura.
 */
export function OperationTypesPage() {
  const { tab: segment } = useParams();
  const tab = tabOfSegment(segment);
  useDocumentTitle(tab === 'regimes' ? `${T.regimesTab} · ${T.title}` : T.title, MDM_TITLE_SUFFIX);
  const navigate = useNavigate();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const countryName = useCountryName();
  const cache = useLogisticsCache();
  const types = useQuery(logisticsQueries.operationTypes(gateway));
  const regimes = useQuery(logisticsQueries.operationRegimes(gateway));
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const today = limaToday();
  const canMaintain = session.can('logistics.maintain');
  const canValidate = canMaintain && session.can('logistics.approve');
  const regimeLabel = (regime: OperationRegime): string => `${regime.name} · ${AXIS_LABEL[axisOf(regime.axis)]} · ${countryName(regime.countryCode)}`;

  if (tab === null) return <NotFound message="La dirección que abriste no existe en MDM." />;

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage header={<PageHeader title={T.title} help={MDM_PAGE_HELP.operationTypes} />}>
      <Tabs label={T.tabs} baseId={BASE_ID} value={tab} onChange={(id) => void navigate(TAB_PATH[id === 'regimes' ? 'regimes' : 'types'], { replace: true })} items={TABS.map((id) => ({ id, label: TAB_LABEL[id] }))} />
      <div role="tabpanel" id={panelId(BASE_ID)} aria-labelledby={tabId(BASE_ID, tab)} className="flex flex-col gap-6 pt-4">
        <h2 ref={heading} tabIndex={-1} className="sr-only">
          {TAB_LABEL[tab]}
        </h2>
        {tab === 'types' ? (
          <OperationTypesTab
            types={{ data: types.data?.items, isFetching: types.isFetching, error: types.error, refetch: () => void types.refetch(), updatedAt: types.dataUpdatedAt }}
            regimes={regimes.data?.items ?? []}
            regimeLabel={regimeLabel}
            canMaintain={canMaintain}
            canValidate={canValidate}
            today={today}
            cache={cache}
            fallback={fallback}
          />
        ) : (
          <RegimesTab
            regimes={{ data: regimes.data?.items, isFetching: regimes.isFetching, error: regimes.error, refetch: () => void regimes.refetch(), updatedAt: regimes.dataUpdatedAt }}
            operationTypes={types.data?.items ?? []}
            countryName={countryName}
            canMaintain={canMaintain}
            canValidate={canValidate}
            today={today}
            cache={cache}
            fallback={fallback}
          />
        )}
      </div>
    </ListPage>
  );
}

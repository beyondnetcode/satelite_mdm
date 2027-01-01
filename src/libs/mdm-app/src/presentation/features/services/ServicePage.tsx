import { hasProblemCode, type Service } from '@mdm/contracts';
import { ActionMenu, Button, InlineNotice, LoadError, LoadingBar, Skeleton, Tabs, formatInstant, panelId, tabId, useDocumentTitle, type MenuItem } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { useNavigate, useParams } from 'react-router';
import { serviceQueries, useServiceCache, useServiceGateway } from '../../../application/service-queries.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { useToday } from '../../../application/tenant-region.ts';
import {
  approvalRole,
  assignmentAddState,
  canEndAssignments,
  canMaintainReferences,
  canToggleUsage,
  editState,
  menuCommands,
  usageEditState,
  type CommandState,
  type ServiceMenuCommand,
  type Viewer,
} from '../../../domain/service-policy.ts';
import { serviceState, stateInputOf } from '../../../domain/service-state.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { NotFound } from '../../common/NotFound.tsx';
import type { SectionAction } from '../../common/SectionToolbar.tsx';
import { MDM_TITLE_SUFFIX, SERVICES_PATH, SERVICE_TABS, servicePath, type ServiceTab } from '../../mdm-roots.ts';
import { ServiceDialogHost } from './dialogs/ServiceDialogHost.tsx';
import type { ServiceDialog } from './dialogs/service-dialog.ts';
import { ServiceAssignmentsPanel } from './ServiceAssignmentsPanel.tsx';
import { ServiceDataPanel } from './ServiceDataPanel.tsx';
import { ServiceHistoryPanel } from './ServiceHistoryPanel.tsx';
import { ServiceReferencesPanel } from './ServiceReferencesPanel.tsx';
import { ServiceStateTag } from './ServiceTags.tsx';
import { ServiceUsagesPanel } from './ServiceUsagesPanel.tsx';
import { ASSIGNMENT_TEXTS, DETAIL_TEXTS as T, FORM_TEXTS, REFERENCE_TEXTS, SERVICES_TEXTS } from './texts.ts';
import { nameOf, useServiceCatalogs, type ServiceCatalogs } from './use-service-catalogs.ts';
import { SectionHelp } from '../../common/SectionHelp.tsx';
import { SERVICE_SECTION_HELP } from './section-help.ts';

/** Se lee al pintar (no al importar): el texto sigue el idioma actual. */
function tabLabel(tab: ServiceTab): string {
  const labels: Readonly<Record<ServiceTab, string>> = { details: T.tabData, usages: T.tabUsages, 'business-units': T.tabAssignments, references: T.tabReferences, history: T.tabHistory };
  return labels[tab];
}

/** Lo que `mdm-api` aún no guarda (S-22 a S-28, G-741): en su área, estas pestañas no existen. */
const NOT_SERVED_TABS: ReadonlySet<ServiceTab> = new Set<ServiceTab>(['business-units', 'references']);

function useServiceTabs(): readonly ServiceTab[] {
  return useInPartyApiArea() ? SERVICE_TABS.filter((tab) => !NOT_SERVED_TABS.has(tab)) : SERVICE_TABS;
}

function tabOf(tabs: readonly ServiceTab[], value: string | undefined): ServiceTab {
  return tabs.find((tab) => tab === value) ?? 'details';
}

/** Botón del menú «Acciones»: el foco vuelve a él al cerrar un diálogo abierto desde el menú. */
const MENU_BUTTON = '[data-service-menu] button[aria-haspopup="menu"]';

function menuLabel(command: ServiceMenuCommand): string {
  const labels: Readonly<Record<ServiceMenuCommand, string>> = {
    requestActivation: T.requestActivation,
    discard: T.discard,
    block: T.block,
    unblock: T.unblock,
    discontinue: T.discontinue,
  };
  return labels[command];
}

function menuItems(commands: ReadonlyMap<ServiceMenuCommand, CommandState>, open: (command: ServiceMenuCommand) => void): MenuItem[] {
  return [...commands].map(([command, state]) =>
    state.kind === 'available'
      ? { id: command, label: menuLabel(command), onSelect: () => open(command) }
      : { id: command, label: menuLabel(command), onSelect: () => undefined, disabled: true, reason: T.blockedByPending },
  );
}

function sectionAction(state: CommandState | null, label: string, onSelect: (trigger: HTMLElement) => void): SectionAction | null {
  if (state === null) return null;
  return state.kind === 'available' ? { kind: 'available', label, onSelect } : { kind: 'blocked', label, reason: T.blockedByPending };
}

interface HeaderProps {
  readonly service: Service;
  readonly catalogs: ServiceCatalogs;
  readonly today: string;
  readonly actions: readonly MenuItem[];
}

/** Cabecera sin tarjeta (UI-MDM-003 §3): código, nombre y la fila de estado, categoría, unidad y vigencia. */
function ServiceHeader({ service, catalogs, today, actions }: HeaderProps) {
  return (
    <header className="flex items-start gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="text-headline-small break-words">{service.code}</h1>
        <p className="text-body-large">{service.name}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-medium text-on-surface-variant">
          <ServiceStateTag view={serviceState(stateInputOf(service), today)} size="regular" />
          <span>{nameOf(catalogs.categories, service.categoryCode)}</span>
          <span>{nameOf(catalogs.units, service.unitOfMeasureCode)}</span>
          <span className="tabular-nums">{SERVICES_TEXTS.validity(service.validFrom, service.validTo)}</span>
        </div>
      </div>
      {actions.length > 0 && (
        <div data-service-menu="">
          <ActionMenu scrollable label={T.actions} items={actions} />
        </div>
      )}
    </header>
  );
}

interface NoticeProps {
  readonly service: Service;
  readonly viewer: Viewer;
  readonly open: (dialog: ServiceDialog, trigger: HTMLElement | null) => void;
}

/**
 * Avisos de estado (UI-MDM-003 §3): la solicitud pendiente con «Aprobar activación» y «Rechazar» para quien puede
 * aprobar y no la pidió ni dio de alta el servicio; «Retirar solicitud» para el solicitante; el resto, solo el aviso. A
 * quien no puede aprobar lo suyo se le dice por qué (`service.activation.self_approval`).
 */
function ServiceNotices({ service, viewer, open }: NoticeProps) {
  const actorName = useActorLabel();
  const request = service.activationRequest;
  if (request !== null) {
    const role = approvalRole(service, viewer);
    const own = role === 'requester' || role === 'creator';
    return (
      <InlineNotice
        severity="info"
        title={T.pendingTitle}
        actions={
          role === 'approver' ? (
            <>
              <Button variant="filled" onClick={(event) => open({ kind: 'approve' }, event.currentTarget)}>
                {T.approve}
              </Button>
              <Button variant="text-inherit" onClick={(event) => open({ kind: 'reject' }, event.currentTarget)}>
                {T.reject}
              </Button>
            </>
          ) : role === 'requester' && viewer.can('service.maintain') ? (
            <Button variant="text-inherit" onClick={(event) => open({ kind: 'withdraw' }, event.currentTarget)}>
              {T.withdraw}
            </Button>
          ) : undefined
        }
      >
        <span className="block">{T.pendingBody(actorName(request.requestedBy), formatInstant(request.requestedAt))}</span>
        {request.comment !== null && <span className="block">{T.pendingComment(request.comment)}</span>}
        {own && viewer.can('service.approve') && <span className="block">{T.selfApprovalNote}</span>}
      </InlineNotice>
    );
  }
  if (service.status === 'Blocked') return <InlineNotice severity="warning">{T.blockedNotice}</InlineNotice>;
  if (service.status === 'Discontinued') return <InlineNotice severity="neutral">{T.discontinuedNotice(service.validTo)}</InlineNotice>;
  if (service.status === 'Discarded') return <InlineNotice severity="neutral">{T.discardedNotice}</InlineNotice>;
  return null;
}

function ServiceDetail({ service, tab }: { readonly service: Service; readonly tab: ServiceTab }) {
  const session = useMdmSession();
  const tabs = useServiceTabs();
  const navigate = useNavigate();
  const catalogs = useServiceCatalogs();
  const cache = useServiceCache(service.id);
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<ServiceDialog>(fallback, service.version);
  const today = useToday();
  const viewer: Viewer = { userId: session.userId, can: session.can };
  const open = (dialog: ServiceDialog, trigger: HTMLElement | null): void => host.open(dialog, () => (trigger?.isConnected === true ? trigger : null));
  const menuButton = (): HTMLElement | null => document.querySelector<HTMLElement>(MENU_BUTTON);
  const items = menuItems(menuCommands(service, viewer), (command) => open({ kind: command }, menuButton()));
  const usageEdit = usageEditState(service, viewer);
  const assignmentAdd = assignmentAddState(service, viewer);
  const baseId = `mdm-servicio-${service.id}`;

  return (
    <>
      <ServiceHeader service={service} catalogs={catalogs} today={today} actions={items} />
      <ServiceNotices service={service} viewer={viewer} open={open} />
      {catalogs.error !== null && <LoadError subject={FORM_TEXTS.catalogsLoading} error={catalogs.error} onRetry={catalogs.retry} />}
      <div className="flex flex-col gap-4">
        <Tabs
          label={T.sections}
          baseId={baseId}
          value={tab}
          onChange={(id) => void navigate(servicePath(service.id, tabOf(tabs, id)), { replace: true })}
          items={tabs.map((id) => ({ id, label: tabLabel(id), ...(id === 'usages' ? { count: service.usages.length } : {}) }))}
        />
        <div role="tabpanel" id={panelId(baseId)} aria-labelledby={tabId(baseId, tab)} className="flex flex-col gap-4">
          <h2 ref={heading} tabIndex={-1} className="sr-only">
            {T.sectionHeading(tabLabel(tab), service.code)}
          </h2>
          <SectionHelp help={SERVICE_SECTION_HELP[tab]} />
          {tab === 'details' && <ServiceDataPanel service={service} catalogs={catalogs} edit={sectionAction(editState(service, viewer), T.edit, (trigger) => open({ kind: 'edit' }, trigger))} />}
          {tab === 'usages' && <ServiceUsagesPanel service={service} catalogs={catalogs} today={today} edit={usageEdit} canToggle={canToggleUsage(service, viewer)} open={open} />}
          {tab === 'business-units' && (
            <ServiceAssignmentsPanel
              service={service}
              add={
                assignmentAdd === null
                  ? null
                  : (usageKind) =>
                      assignmentAdd.kind === 'available'
                        ? { kind: 'available', label: ASSIGNMENT_TEXTS.add, onSelect: (trigger) => open({ kind: 'addAssignment', usageKind }, trigger) }
                        : { kind: 'blocked', label: ASSIGNMENT_TEXTS.add, reason: T.blockedByPending }
              }
              canAdd={assignmentAdd !== null}
              canEnd={canEndAssignments(service, viewer)}
              open={open}
            />
          )}
          {tab === 'references' && (
            <ServiceReferencesPanel
              service={service}
              link={canMaintainReferences(service, viewer) ? { kind: 'available', label: REFERENCE_TEXTS.link, onSelect: (trigger) => open({ kind: 'link' }, trigger) } : null}
              canUnlink={canMaintainReferences(service, viewer)}
              open={open}
            />
          )}
          {tab === 'history' && <ServiceHistoryPanel service={service} />}
        </div>
      </div>
      {host.dialog !== null && <ServiceDialogHost dialog={host.dialog} service={service} cache={cache} catalogs={catalogs} onClose={host.close} />}
    </>
  );
}

/**
 * P-SRV-02 «Ficha del servicio» (UI-MDM-003 §3): cabecera con estado y menú «Acciones», avisos de aprobación y de
 * estado, y pestañas de datos, usos y tributación, referencias externas e historial. La pestaña vive en la dirección
 * (`/mdm/services/{id}/{pestaña}`). Descontinuado o descartado: solo lectura.
 */
export function ServicePage() {
  const { serviceId = '', tab } = useParams();
  const tabs = useServiceTabs();
  const { gateway, role } = useServiceGateway();
  const service = useQuery(serviceQueries.detail(gateway, role, serviceId));
  useDocumentTitle(service.data === undefined ? T.documentTitle : service.data.code, MDM_TITLE_SUFFIX);

  if (tab !== undefined && !tabs.some((item) => item === tab)) return <NotFound message={T.unknownTab} />;
  if (service.isError && hasProblemCode(service.error, 'common.not_found')) return <NotFound message={T.notFound} />;
  return (
    <div className="flex flex-col gap-6 py-2">
      <BackLink to={SERVICES_PATH}>{T.back}</BackLink>
      {service.isPending && (
        <>
          <LoadingBar subject={T.loadingSubject} />
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-6 w-80" />
        </>
      )}
      {service.isError && <LoadError subject={T.loadingSubject} error={service.error} onRetry={() => void service.refetch()} />}
      {service.data !== undefined && <ServiceDetail key={service.data.id} service={service.data} tab={tabOf(tabs, tab)} />}
    </div>
  );
}

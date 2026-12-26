import { hasProblemCode, type Tenant, type TenantBranch } from '@mdm/contracts';
import { ActionMenu, Button, InlineNotice, LoadError, LoadingBar, Skeleton, Tabs, panelId, tabId, useDocumentTitle, type MenuItem } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useId, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import type { AccessBlock } from '../../../application/access-override.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useActorLabel, useMdmSession, type MdmSession } from '../../../application/session-context.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import { tenantQueries, useTenantCache, type TenantCache } from '../../../application/tenant-queries.ts';
import type { EstablishmentRowCommand } from '../../../domain/establishment-form.ts';
import { tenantCapabilities, type TenantCapabilities } from '../../../domain/tenant-form.ts';
import { AuditStamp } from '../../common/AuditStamp.tsx';
import { BackLink } from '../../common/BackLink.tsx';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { NotFound } from '../../common/NotFound.tsx';
import type { SectionAction } from '../../common/SectionToolbar.tsx';
import { MDM_TITLE_SUFFIX, TENANTS_PATH, isTenantTab, organizationPath, tenantPath, type TenantTab } from '../../mdm-roots.ts';
import { SiteDialog, type EstablishmentDialogMode, type SiteOwner } from '../party/dialogs/EstablishmentDialog.tsx';
import { LinkOrganizationDialog } from './LinkOrganizationDialog.tsx';
import { TenantBranchesPanel, branchMenuSelector } from './TenantBranchesPanel.tsx';
import { TenantConfirmDialog, type TenantAction } from './TenantConfirmDialog.tsx';
import { TenantFormDialog } from './TenantFormDialog.tsx';
import { TenantStatusTag } from './TenantStatusTag.tsx';
import { TENANT_BRANCH_TEXTS as B, TENANT_PAGE_TEXTS as T } from './texts.ts';

type OpenDialog =
  | { readonly kind: 'edit' }
  | { readonly kind: 'link' }
  | { readonly kind: 'confirm'; readonly action: TenantAction }
  | { readonly kind: 'site'; readonly mode: EstablishmentDialogMode };

/** Botón del menú de acciones del Tenant: el foco vuelve a él al cerrar un diálogo abierto desde el menú. */
const TENANT_MENU_BUTTON = '[data-tenant-menu] button[aria-haspopup="menu"]';

/** De dónde se llegó (el listado con sus filtros), validado: solo se vuelve a una dirección de «Inquilinos». */
function backTarget(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('back' in state)) return TENANTS_PATH;
  const back = state.back;
  return typeof back === 'string' && (back === TENANTS_PATH || back.startsWith(`${TENANTS_PATH}?`)) ? back : TENANTS_PATH;
}

/** El Tenant como contenedor de sedes propias para el formulario del establecimiento (T-14, T-16). */
function useBranchOwner(tenant: Tenant, cache: TenantCache): SiteOwner {
  const gateway = useMdmGateway();
  const tenantCountry = useTenantCountry();
  return useMemo<SiteOwner>(
    () => ({
      version: tenant.version,
      sites: tenant.branches,
      reload: async () => {
        const fresh = await cache.reload();
        return { version: fresh.version, sites: fresh.branches };
      },
      afterWrite: cache.afterWrite,
      open: (request, ifMatch) => gateway.openTenantBranch(tenant.id, request, ifMatch),
      change: (branchId, input, ifMatch) => gateway.changeTenantBranch(tenant.id, branchId, input, ifMatch),
      located: null,
      operations: { open: 'T-14', change: 'T-16' },
      conflicts: { codeNotUnique: 'tenant.branch.code_not_unique', principalExists: 'tenant.branch.principal_exists' },
      texts: { openTitle: B.openTitle, editTitle: B.editTitle, opened: B.opened, codeHelp: B.codeHelp, principalHelp: B.principalHelp },
      // D-1056 y D-070: sus sedes nacen en el país que el tenant eligió en la suite (o el de omisión), sin aviso de sede fuera del país.
      defaultCountryCode: tenantCountry,
      defaultCountryOrigin: 'fallback',
      defaultPlace: null,
      offersPurposes: false,
    }),
    [tenant, cache, gateway, tenantCountry],
  );
}

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-body-small text-on-surface-variant">{label}</dt>
      <dd className="text-body-large break-words">{children}</dd>
    </div>
  );
}

/** «Datos»: lo publicado, el origen (con enlace a la organización) y el padre. */
function TenantDataPanel({ tenant }: { readonly tenant: Tenant }) {
  const organization = tenant.organization;
  return (
    <dl className="grid gap-4 medium:grid-cols-2">
      <Field label={T.code}>{tenant.code}</Field>
      <Field label={T.name}>{tenant.name}</Field>
      <Field label={T.identifier}>
        <span className="tabular-nums">{tenant.identifier === null ? T.noIdentifier : `${tenant.identifier.schemeCode} ${tenant.identifier.value}`}</span>
      </Field>
      <Field label={T.origin}>
        {organization === null ? (
          T.manualOrigin
        ) : (
          <span className="flex flex-col gap-1">
            <span>
              {`${T.linkedTo} `}
              <Link to={organizationPath(organization.partyId)} className="text-primary underline underline-offset-2">
                {`${organization.code} · ${organization.legalName}`}
              </Link>
            </span>
            <span className="text-body-medium text-on-surface-variant">{T.linkedHelp}</span>
          </span>
        )}
      </Field>
      <Field label={T.parent}>
        {tenant.parent === null ? (
          T.noParent
        ) : (
          <Link to={tenantPath(tenant.parent.id)} className="text-primary underline underline-offset-2">
            {`${tenant.parent.code} · ${tenant.parent.name}`}
          </Link>
        )}
      </Field>
      <div className="flex flex-col gap-1 text-body-medium text-on-surface-variant medium:col-span-2">
        <span>
          {T.created}
          <AuditStamp at={tenant.createdAt} by={tenant.createdBy} />
        </span>
        {tenant.updatedAt !== null && (
          <span>
            {T.updated}
            <AuditStamp at={tenant.updatedAt} by={tenant.updatedBy} />
          </span>
        )}
      </div>
    </dl>
  );
}

function TenantDialog({ dialog, tenant, cache, owner, onClose }: { readonly dialog: OpenDialog; readonly tenant: Tenant; readonly cache: TenantCache; readonly owner: SiteOwner; readonly onClose: () => void }) {
  switch (dialog.kind) {
    case 'edit':
      return <TenantFormDialog mode={{ kind: 'edit', tenant, cache }} onCreated={onClose} onClose={onClose} />;
    case 'link':
      return <LinkOrganizationDialog tenant={tenant} cache={cache} onClose={onClose} />;
    case 'confirm':
      return <TenantConfirmDialog tenant={tenant} action={dialog.action} cache={cache} onClose={onClose} />;
    case 'site':
      return <SiteDialog owner={owner} mode={dialog.mode} onClose={onClose} />;
  }
}

/** Acciones del menú del Tenant según su estado y origen (D3, D4). */
function tenantMenu(
  can: TenantCapabilities,
  open: { readonly edit: () => void; readonly link: () => void; readonly confirm: (action: TenantAction) => void },
): MenuItem[] {
  const entries: ReadonlyArray<readonly [boolean, string, string, () => void]> = [
    [can.editData, 'edit', T.edit, open.edit],
    [can.link, 'link', T.link, open.link],
    [can.unlink, 'unlink', T.unlink, () => open.confirm({ kind: 'unlink' })],
    [can.suspend, 'suspend', T.suspend, () => open.confirm({ kind: 'suspend' })],
    [can.activate, 'activate', T.activate, () => open.confirm({ kind: 'activate' })],
    [can.archive, 'archive', T.archive, () => open.confirm({ kind: 'archive' })],
  ];
  return entries.filter(([allowed]) => allowed).map(([, id, label, onSelect]) => ({ id, label, onSelect }));
}

/** «Abrir sede»: solo en el manual sin propuesta; suspendido, deshabilitado con su motivo a la vista. */
function branchAction(can: TenantCapabilities, open: (trigger: HTMLElement) => void): SectionAction | null {
  if (!can.maintainBranches) return null;
  return can.openBranch ? { kind: 'available', label: B.open, onSelect: open } : { kind: 'blocked', label: B.open, reason: B.openBlockedSuspended };
}

/**
 * Lo que el rol puede con las sedes (`branch.maintain`) y, si no puede pero el anfitrión lo explica (el acceso simulado del
 * prototipo: depende del rol que el token trae para la sede), el motivo para mostrar «Abrir sede» y las órdenes de cada fila
 * bloqueadas en vez de ocultarlas. Solo cuenta donde las sedes se editan aquí (las propias, sin propuesta pendiente).
 */
interface BranchAccess {
  readonly allowed: boolean;
  readonly block: AccessBlock | null;
}

function branchAccessOf(session: Pick<MdmSession, 'can' | 'blockOf'>, can: TenantCapabilities): BranchAccess {
  const allowed = session.can('branch.maintain');
  return { allowed, block: allowed || !can.maintainBranches ? null : session.blockOf('branch.maintain') };
}

/** «Abrir sede» según el acceso: la de siempre si puede; bloqueada con el motivo del rol si no puede y se explica; si no, nada. */
function openBranchAction(access: BranchAccess, can: TenantCapabilities, open: (trigger: HTMLElement) => void): SectionAction | null {
  if (access.allowed) return branchAction(can, open);
  return access.block === null ? null : { kind: 'blocked', label: B.open, reason: access.block.reason, exit: access.block.exit };
}

function TenantHeader({ tenant, actions, heading }: { readonly tenant: Tenant; readonly actions: readonly MenuItem[]; readonly heading: RefObject<HTMLHeadingElement | null> }) {
  return (
    <header className="flex items-start gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 ref={heading} tabIndex={-1} className="text-headline-small break-words outline-none">
          {tenant.code}
        </h1>
        <p className="text-body-large">{tenant.name}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-medium text-on-surface-variant">
          <TenantStatusTag status={tenant.status} size="regular" />
          <span>{tenant.organization === null ? T.manualOrigin : `${T.linkedTo} ${tenant.organization.code}`}</span>
        </div>
      </div>
      {actions.length > 0 && (
        <div data-tenant-menu="">
          <ActionMenu scrollable label={T.moreActions} items={actions} />
        </div>
      )}
    </header>
  );
}

/** Avisos de estado y la propuesta de sedes pendiente, con sus dos decisiones si se pueden tomar. */
function StateNotices({ tenant, decide }: { readonly tenant: Tenant; readonly decide: ((action: TenantAction, trigger: HTMLElement) => void) | null }) {
  const actorName = useActorLabel();
  const proposal = tenant.branchProposal;
  return (
    <>
      {tenant.status === 'Archived' && <InlineNotice severity="neutral" title={T.archivedNotice} />}
      {tenant.status === 'Suspended' && <InlineNotice severity="warning" title={T.suspendedNotice} />}
      {proposal !== null && (
        <InlineNotice
          severity="warning"
          title={T.proposalTitle}
          actions={
            decide === null ? undefined : (
              <>
                <Button variant="text-inherit" onClick={(event) => decide({ kind: 'confirmProposal' }, event.currentTarget)}>
                  {T.proposalConfirm}
                </Button>
                <Button variant="text-inherit" onClick={(event) => decide({ kind: 'rejectProposal' }, event.currentTarget)}>
                  {T.proposalReject}
                </Button>
              </>
            )
          }
        >
          {T.proposalBody(proposal.proposedAt, actorName(proposal.proposedBy))}
        </InlineNotice>
      )}
    </>
  );
}

function TenantDetail({ tenant, tab }: { readonly tenant: Tenant; readonly tab: TenantTab }) {
  const session = useMdmSession();
  const navigate = useNavigate();
  const cache = useTenantCache(tenant.id);
  const owner = useBranchOwner(tenant, cache);
  const baseId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<OpenDialog>(fallback, tenant.version);
  const canMaintain = session.can('tenant.maintain');
  const can = tenantCapabilities(tenant);
  const branches = branchAccessOf(session, can);
  const fromMenu: FocusTarget = () => document.querySelector<HTMLElement>(TENANT_MENU_BUTTON);

  const confirm = (action: TenantAction, returnFocus: FocusTarget = fromMenu) => host.open({ kind: 'confirm', action }, returnFocus);
  const actions = canMaintain ? tenantMenu(can, { edit: () => host.open({ kind: 'edit' }, fromMenu), link: () => host.open({ kind: 'link' }, fromMenu), confirm }) : [];

  const openBranch = openBranchAction(branches, can, (trigger) => host.open({ kind: 'site', mode: { kind: 'open' } }, () => (trigger.isConnected ? trigger : null)));

  const onBranchCommand =
    branches.allowed && can.maintainBranches
      ? (command: EstablishmentRowCommand, branch: TenantBranch, back?: FocusTarget) => {
          const returnFocus: FocusTarget = back ?? (() => document.querySelector<HTMLElement>(branchMenuSelector(branch.id)));
          if (command === 'editEstablishment') host.open({ kind: 'site', mode: { kind: 'edit', establishment: branch } }, returnFocus);
          else if (command === 'deactivateEstablishment') confirm({ kind: 'deactivateBranch', branch }, returnFocus);
          else if (command === 'reactivateEstablishment') confirm({ kind: 'reactivateBranch', branch }, returnFocus);
          else confirm({ kind: 'closeBranch', branch }, returnFocus);
        }
      : null;

  return (
    <>
      <TenantHeader tenant={tenant} actions={actions} heading={heading} />
      <StateNotices tenant={tenant} decide={branches.allowed && can.decideProposal ? (action, trigger) => confirm(action, focusOf(trigger)) : null} />
      <div className="flex flex-col gap-4">
        <Tabs
          label={T.tabsLabel}
          baseId={baseId}
          value={tab}
          onChange={(id) => {
            if (isTenantTab(id)) void navigate(tenantPath(tenant.id, id), { replace: true });
          }}
          items={[
            { id: 'datos', label: T.tabs.datos },
            { id: 'sedes', label: T.tabs.sedes, count: tenant.branches.length },
          ]}
        />
        <div role="tabpanel" id={panelId(baseId)} aria-labelledby={tabId(baseId, tab)} className="flex flex-col gap-4">
          {tab === 'datos' ? (
            <TenantDataPanel tenant={tenant} />
          ) : (
            <TenantBranchesPanel tenant={tenant} open={openBranch} onCommand={onBranchCommand} commandBlock={branches.block} />
          )}
        </div>
      </div>
      {host.dialog !== null && (canMaintain || branches.allowed) && <TenantDialog dialog={host.dialog} tenant={tenant} cache={cache} owner={owner} onClose={host.close} />}
    </>
  );
}

/** El foco vuelve al botón que abrió el diálogo, si sigue en la página. */
function focusOf(trigger: HTMLElement): FocusTarget {
  return () => (trigger.isConnected ? trigger : null);
}

/**
 * Ficha del Tenant (`/mdm/inquilinos/{id}` y `/sedes`; API-MDM-001 1.0.0 T-03): cabecera con estado y origen, el aviso de
 * la propuesta de sedes y las pestañas «Datos» y «Sedes». Las acciones solo con `tenant.maintain`; el servidor decide igual.
 */
export function TenantPage() {
  const { tenantId = '', tab } = useParams();
  const location = useLocation();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const tenant = useQuery(tenantQueries.tenant(gateway, session.role, tenantId));
  useDocumentTitle(tenant.data === undefined ? 'Inquilino' : tenant.data.code, MDM_TITLE_SUFFIX);

  if (tab !== undefined && !isTenantTab(tab)) return <NotFound message={T.badAddress} />;
  if (tenant.isError && hasProblemCode(tenant.error, 'common.not_found')) return <NotFound message={T.notFound} />;
  return (
    <div className="flex flex-col gap-6 py-2">
      <BackLink to={backTarget(location.state)}>{T.back}</BackLink>
      {tenant.isPending && (
        <>
          <LoadingBar subject={T.loading} />
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-6 w-80" />
        </>
      )}
      {tenant.isError && <LoadError subject={T.loading} error={tenant.error} onRetry={() => void tenant.refetch()} />}
      {tenant.data !== undefined && <TenantDetail key={tenant.data.id} tenant={tenant.data} tab={tab ?? 'datos'} />}
    </div>
  );
}

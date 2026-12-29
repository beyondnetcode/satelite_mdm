import { hasProblemCode, type SuiteTenant, type TenantCompany } from '@mdm/contracts';
import { Button, DateTime, InlineNotice, LoadError, LoadingBar, Skeleton, useDocumentTitle } from '@suite/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useId, useRef, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useMdmSession } from '../../../application/session-context.ts';
import { suiteTenantQueries, useSuiteTenantGateway } from '../../../application/suite-tenants.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { NotFound } from '../../common/NotFound.tsx';
import { MDM_TITLE_SUFFIX, organizationPath, TENANTS_PATH } from '../../mdm-roots.ts';
import { ManageInSuiteLink } from './ManageInSuiteLink.tsx';
import { SuiteTenantStatusTag } from './SuiteTenantStatusTag.tsx';
import { ChooseCompanyDialog, RemoveCompanyDialog } from './TenantCompanyDialogs.tsx';
import { SUITE_TENANT_TEXTS as T, SUITE_TENANT_TYPE_TEXT } from './texts.ts';

/** El listado con sus filtros, si se llegó desde él. */
function backTarget(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('back' in state)) return TENANTS_PATH;
  return typeof state.back === 'string' && state.back.startsWith(`${TENANTS_PATH}?`) ? state.back : TENANTS_PATH;
}

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-body-small text-on-surface-variant">{label}</dt>
      <dd className="text-body-large break-words">{children}</dd>
    </div>
  );
}

function TenantData({ tenant }: { readonly tenant: SuiteTenant }) {
  const { region } = tenant;
  return (
    <dl className="grid gap-4 medium:grid-cols-2">
      <Field label={T.name}>{tenant.name}</Field>
      <Field label={T.type}>{SUITE_TENANT_TYPE_TEXT[tenant.type]}</Field>
      <Field label={T.mdm}>{tenant.hasMdm ? T.yes : T.no}</Field>
      <Field label={T.region}>{region === null ? T.noRegion : `${region.countryCode} · ${region.currencyCode} · ${region.timeZone}`}</Field>
      <p className="text-body-medium text-on-surface-variant medium:col-span-2">
        {T.synced}
        <DateTime instant={tenant.syncedAt} />
      </p>
    </dl>
  );
}

function CompanyData({ company }: { readonly company: TenantCompany }) {
  if (company.partyId === null) return <p className="text-body-large">{T.noCompany}</p>;
  return (
    <div className="flex flex-col gap-2">
      <Link to={organizationPath(company.partyId)} className="target-48 inline-flex items-center self-start text-body-large text-primary underline underline-offset-2">
        {`${company.code ?? ''} · ${company.legalName ?? ''}`}
      </Link>
      <span className="text-body-medium tabular-nums text-on-surface-variant">{company.taxId === null ? T.noTaxId : `${company.taxId.schemeCode} ${company.taxId.value}`}</span>
      {!company.isCurrentCompany && (
        <InlineNotice severity="warning" title={T.notCurrent}>
          {T.notCurrentHint}
        </InlineNotice>
      )}
    </div>
  );
}

/** La empresa del tenant de la sesión (D-080). La cambia quien puede modificar socios de negocio: es el permiso que pide P-33. */
function CompanySection() {
  const gateway = useSuiteTenantGateway();
  const session = useMdmSession();
  const queryClient = useQueryClient();
  const query = suiteTenantQueries.company(gateway, session.role);
  const company = useQuery(query);
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<'choose' | 'remove'>(fallback, company.data?.version ?? 0);
  const open = (dialog: 'choose' | 'remove', trigger: HTMLElement) => host.open(dialog, () => (trigger.isConnected ? trigger : null));
  const refresh = () => queryClient.query(query);
  const { data } = company;
  const linked = data !== undefined && data.partyId !== null;

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} ref={heading} tabIndex={-1} className="text-title-large outline-none">
        {T.company}
      </h2>
      <p className="text-body-medium text-on-surface-variant">{T.companyHelp}</p>
      {company.isPending && <Skeleton className="h-12 w-80" />}
      {company.isError && <LoadError subject={T.companyLoading} error={company.error} onRetry={() => void company.refetch()} />}
      {data !== undefined && <CompanyData company={data} />}
      {data !== undefined && session.can('organization.rename') && (
        <div className="flex gap-2">
          <Button variant="tonal" onClick={(event) => open('choose', event.currentTarget)}>
            {linked ? T.change : T.choose}
          </Button>
          {linked && <Button onClick={(event) => open('remove', event.currentTarget)}>{T.remove}</Button>}
        </div>
      )}
      {data !== undefined && host.dialog === 'choose' && <ChooseCompanyDialog company={data} refresh={refresh} onClose={host.close} />}
      {data !== undefined && host.dialog === 'remove' && <RemoveCompanyDialog company={data} refresh={refresh} onClose={host.close} />}
    </section>
  );
}

/** Ficha de un tenant de la suite (`/mdm/inquilinos/{id}`; P-36, D-082), en solo lectura salvo la empresa del propio. */
export function SuiteTenantPage() {
  const { tenantId = '', tab } = useParams();
  const location = useLocation();
  const gateway = useSuiteTenantGateway();
  const session = useMdmSession();
  const tenant = useQuery(suiteTenantQueries.tenant(gateway, session.role, tenantId));
  useDocumentTitle(tenant.data?.code ?? T.title, MDM_TITLE_SUFFIX);

  // Las sedes por tenant son del modelo del simulador: con datos reales, esa dirección no existe.
  if (tab !== undefined || (tenant.isError && hasProblemCode(tenant.error, 'common.not_found'))) return <NotFound message={T.notFound} />;
  return (
    <div className="flex flex-col gap-6 py-2">
      <BackLink to={backTarget(location.state)}>{T.back}</BackLink>
      {tenant.isPending && (
        <>
          <LoadingBar subject={T.loadingOne} />
          <Skeleton className="h-8 w-48" />
        </>
      )}
      {tenant.isError && <LoadError subject={T.loadingOne} error={tenant.error} onRetry={() => void tenant.refetch()} />}
      {tenant.data !== undefined && (
        <>
          <header className="flex flex-col items-start gap-2">
            <h1 className="text-headline-small break-words">{tenant.data.code}</h1>
            <SuiteTenantStatusTag status={tenant.data.status} />
            <ManageInSuiteLink />
          </header>
          <TenantData tenant={tenant.data} />
          {tenant.data.isOwn && session.can('party.read') && <CompanySection />}
        </>
      )}
    </div>
  );
}

import type { MdmGateway, Tenant, TenantBranch, WriteResult } from '@mdm/contracts';
import { InlineNotice, useSnackbar } from '@suite/ui';
import { useRef } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../application/party-writes.ts';
import type { TenantCache } from '../../../application/tenant-queries.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { TENANT_BRANCH_TEXTS as B, TENANT_CONFIRM_TEXTS as C } from './texts.ts';

/** Acciones sin cuerpo de la ficha que se confirman (UX-MDM-001 §5.6): del Tenant o de una sede propia. */
export type TenantAction =
  | { readonly kind: 'unlink' | 'suspend' | 'activate' | 'archive' | 'confirmProposal' | 'rejectProposal' }
  | { readonly kind: 'deactivateBranch' | 'reactivateBranch' | 'closeBranch'; readonly branch: TenantBranch };

interface Definition {
  readonly title: string;
  readonly body: string;
  readonly confirm: string;
  /** Las terminales (archivar, cerrar) y las que cambian el origen de las sedes van en tono de peligro. */
  readonly tone: 'danger' | 'primary';
  readonly done: string;
  readonly operation: string;
  readonly notFoundSubject: 'el inquilino' | 'la sede';
  readonly run: (gateway: MdmGateway, ifMatch: number) => Promise<WriteResult>;
}

function definitionOf(action: TenantAction, tenant: Tenant): Definition {
  const id = tenant.id;
  const openOwn = tenant.branches.filter((branch) => !branch.isClosed).length;
  switch (action.kind) {
    case 'unlink':
      return {
        ...C.unlink,
        title: C.unlink.title(tenant.code),
        body: C.unlink.body(tenant.organization?.legalName ?? tenant.name),
        tone: 'danger',
        done: C.unlink.done(tenant.code),
        operation: 'T-09',
        notFoundSubject: 'el inquilino',
        run: (gateway, ifMatch) => gateway.unlinkTenantOrganization(id, ifMatch),
      };
    case 'suspend':
      return { ...C.suspend, title: C.suspend.title(tenant.code), tone: 'primary', done: C.suspend.done(tenant.code), operation: 'T-05', notFoundSubject: 'el inquilino', run: (gateway, ifMatch) => gateway.suspendTenant(id, ifMatch) };
    case 'activate':
      return { ...C.activate, title: C.activate.title(tenant.code), tone: 'primary', done: C.activate.done(tenant.code), operation: 'T-06', notFoundSubject: 'el inquilino', run: (gateway, ifMatch) => gateway.activateTenant(id, ifMatch) };
    case 'archive':
      return { ...C.archive, title: C.archive.title(tenant.code), tone: 'danger', done: C.archive.done(tenant.code), operation: 'T-07', notFoundSubject: 'el inquilino', run: (gateway, ifMatch) => gateway.archiveTenant(id, ifMatch) };
    case 'confirmProposal':
      return {
        ...C.confirmProposal,
        body: C.confirmProposal.body(openOwn),
        tone: 'danger',
        operation: 'T-10',
        notFoundSubject: 'el inquilino',
        run: (gateway, ifMatch) => gateway.confirmTenantBranchProposal(id, ifMatch),
      };
    case 'rejectProposal':
      return { ...C.rejectProposal, tone: 'primary', operation: 'T-11', notFoundSubject: 'el inquilino', run: (gateway, ifMatch) => gateway.rejectTenantBranchProposal(id, ifMatch) };
    case 'deactivateBranch':
      return {
        ...C.deactivateBranch,
        title: C.deactivateBranch.title(action.branch.code),
        tone: 'primary',
        done: B.deactivated(action.branch.code),
        operation: 'T-17',
        notFoundSubject: 'la sede',
        run: (gateway, ifMatch) => gateway.deactivateTenantBranch(id, action.branch.id, ifMatch),
      };
    case 'reactivateBranch':
      return {
        ...C.reactivateBranch,
        title: C.reactivateBranch.title(action.branch.code),
        tone: 'primary',
        done: B.reactivated(action.branch.code),
        operation: 'T-18',
        notFoundSubject: 'la sede',
        run: (gateway, ifMatch) => gateway.reactivateTenantBranch(id, action.branch.id, ifMatch),
      };
    case 'closeBranch':
      return {
        ...C.closeBranch,
        title: C.closeBranch.title(action.branch.code),
        body: C.closeBranch.body(action.branch.code),
        tone: 'danger',
        done: B.closed(action.branch.code),
        operation: 'T-19',
        notFoundSubject: 'la sede',
        run: (gateway, ifMatch) => gateway.closeTenantBranch(id, action.branch.id, ifMatch),
      };
  }
}

interface Props {
  readonly tenant: Tenant;
  readonly action: TenantAction;
  readonly cache: TenantCache;
  readonly onClose: () => void;
}

/**
 * Confirmación de una acción de la ficha del Tenant: título en pregunta, efecto, foco inicial en «Cancelar» y la versión
 * con la que se abrió (`If-Match`). Ante `412`, «Recargar y revisar»; los `409` se explican en el aviso.
 */
export function TenantConfirmDialog({ tenant, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedVersion(tenant.version, cache);
  const saved = useRef(false);
  const definition = definitionOf(action, tenant);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const outcome = await attemptWrite(() => definition.run(gateway, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: definition.done });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(definition.operation, outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={definition.title}
      confirmLabel={definition.confirm}
      tone={definition.tone}
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={
        <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} context={{ notFoundSubject: definition.notFoundSubject }} />
      }
    >
      {'branch' in action && <p className="text-body-large text-on-surface">{`${action.branch.code} · ${action.branch.name}`}</p>}
      <p>{definition.body}</p>
      {action.kind === 'closeBranch' && action.branch.isPrincipal && action.branch.isActive && <InlineNotice severity="neutral">{B.closePrincipal}</InlineNotice>}
    </ConfirmDialog>
  );
}

import type { Tenant, TenantBranch } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  DetailsSheet,
  EmptyState,
  InlineNotice,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { AccessBlock } from '../../../application/access-override.ts';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { establishmentRowCommands, type EstablishmentRowCommand } from '../../../domain/establishment-form.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { organizationEstablishmentsPath } from '../../mdm-roots.ts';
import { EstablishmentStatusTags } from '../party/EstablishmentStatusTags.tsx';
import { placeLine } from '../party/EstablishmentsPanel.tsx';
import { TENANT_BRANCH_TEXTS as T } from './texts.ts';
import { useMdmSession } from '../../../application/session-context.ts';

/** Selector del botón del menú de una sede: el foco vuelve a él al cerrar un diálogo. */
export function branchMenuSelector(branchId: string): string {
  return `[data-tenant-branch-menu="${branchId}"] button[aria-haspopup="menu"]`;
}

const labelOf = (command: EstablishmentRowCommand): string =>
  ({ editEstablishment: T.edit, deactivateEstablishment: T.deactivate, reactivateEstablishment: T.reactivate, closeEstablishment: T.close })[command];

interface Props {
  readonly tenant: Tenant;
  /** «Abrir sede»: `null` si no se ofrece (sin permiso, vinculado o archivado). */
  readonly open: SectionAction | null;
  /**
   * Órdenes por fila; `null` si las sedes no se editan aquí (vinculado, propuesta pendiente, sin permiso). `returnFocusTo`:
   * adónde vuelve el foco al cerrar el diálogo si no lo abrió el menú de la fila (el código de la sede).
   */
  readonly onCommand: ((command: EstablishmentRowCommand, branch: TenantBranch, returnFocusTo?: FocusTarget) => void) | null;
  /**
   * Sin `onCommand`, por qué el rol no edita estas sedes y qué hacer, si el anfitrión lo explica (el acceso simulado del prototipo:
   * depende del rol que el token trae para la sede). Con él, el menú de cada fila se ofrece con sus órdenes deshabilitadas y el
   * motivo; sin él (`null`, lo de siempre), no hay menú.
   */
  readonly commandBlock?: AccessBlock | null;
}

/** Órdenes de la fila: disponibles, o todas deshabilitadas con el motivo del rol (`commandBlock`). */
function rowItems(branch: TenantBranch, onCommand: Props['onCommand'], block: AccessBlock | null): MenuItem[] {
  const commands = establishmentRowCommands(branch);
  if (onCommand !== null) return commands.map((command) => ({ id: command, label: labelOf(command), onSelect: () => onCommand(command, branch) }));
  const reason = block === null ? '' : [block.reason, block.exit].filter((part) => part !== null).join(' ');
  return commands.map((command) => ({ id: command, label: labelOf(command), onSelect: () => undefined, disabled: true, reason }));
}

function RowMenu({ branch, onCommand, block = null }: { readonly branch: TenantBranch; readonly onCommand: Props['onCommand']; readonly block?: AccessBlock | null }) {
  if ((onCommand === null && block === null) || branch.isClosed) return null;
  const items = rowItems(branch, onCommand, block);
  return (
    <div data-tenant-branch-menu={branch.id}>
      <ActionMenu scrollable label={T.moreActions(branch.code)} items={items} />
    </div>
  );
}

/** Atributo del código de la sede: el foco vuelve a él al cerrar su hoja. */
const CODE_ATTRIBUTE = 'tenant-branch-code';

function CodeButton({ branch, onOpen }: { readonly branch: TenantBranch; readonly onOpen: (branch: TenantBranch) => void }) {
  return (
    <RowCodeButton attribute={CODE_ATTRIBUTE} id={branch.id} onOpen={() => onOpen(branch)}>
      {branch.code}
    </RowCodeButton>
  );
}

/** «Ver» de quien no edita la sede: sus datos en una hoja de detalles de solo lectura, con los formatos de la fila. */
function BranchDetails({ branch, kindName, address, onClose }: { readonly branch: TenantBranch; readonly kindName: string; readonly address: string; readonly onClose: () => void }) {
  const items = [
    { label: T.columns.code, value: branch.code },
    { label: T.columns.name, value: branch.name },
    { label: T.columns.kind, value: kindName },
    { label: T.columns.address, value: address },
    { label: T.columns.status, value: <EstablishmentStatusTags establishment={branch} /> },
  ];
  return <DetailsSheet title={T.viewTitle(branch.code)} items={items} onClose={onClose} />;
}

function useAddress(): (branch: TenantBranch) => string {
  const countryName = useCountryName();
  return (branch) => [branch.address.line1, placeLine(branch.address), countryName(branch.address.countryCode)].filter((part) => part !== '').join(', ');
}

/** Origen de las sedes (D4): de la organización (solo lectura, con el enlace a sus establecimientos) o propias. */
function SourceNotice({ tenant }: { readonly tenant: Tenant }) {
  const organization = tenant.organization;
  if (tenant.branchSource === 'Organization' && organization !== null) {
    return (
      <InlineNotice severity="info" title={T.fromOrganization(organization.code)}>
        <Link to={organizationEstablishmentsPath(organization.partyId)} className="target-48 inline-flex items-center text-label-large underline underline-offset-2">
          {T.openEstablishments}
        </Link>
      </InlineNotice>
    );
  }
  return <p className="text-body-medium text-on-surface-variant">{tenant.branchProposal === null ? T.own : T.proposalOwn}</p>;
}

/** Sedes desde `medium` sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. */
function BranchesTable({
  branches,
  kindName,
  address,
  onOpen,
  onCommand,
  block,
}: {
  readonly branches: readonly TenantBranch[];
  readonly kindName: (code: string) => string;
  readonly address: (branch: TenantBranch) => string;
  readonly onOpen: (branch: TenantBranch) => void;
  readonly onCommand: Props['onCommand'];
  readonly block: AccessBlock | null;
}) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<TenantBranch>> = [
    { id: 'code', label: T.columns.code, required: true, cellClassName: 'whitespace-nowrap', render: (branch) => <CodeButton branch={branch} onOpen={onOpen} /> },
    { id: 'name', label: T.columns.name, primary: true, render: (branch) => branch.name },
    { id: 'kind', label: T.columns.kind, primary: true, render: (branch) => kindName(branch.kindCode) },
    { id: 'address', label: T.columns.address, render: address },
    { id: 'status', label: T.columns.status, primary: true, cellClassName: 'py-2', render: (branch) => <EstablishmentStatusTags establishment={branch} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.inquilino.sedes', session.userId), columns });
  return (
    <CollectionView
      label={T.caption}
      rows={branches}
      rowKey={(branch) => branch.id}
      columns={columns}
      preference={preference}
      rowHeader
      rowActions={onCommand === null && block === null ? undefined : { label: T.rowActions, render: (branch) => <RowMenu branch={branch} onCommand={onCommand} block={block} /> }}
    />
  );
}

/**
 * Pestaña «Sedes» del Tenant (API-MDM-001 1.0.0 T-03, T-14, T-16 a T-19): las sedes resueltas. Con la organización como
 * origen son sus establecimientos y se ven de solo lectura, con el aviso «se editan en la organización»; en el manual,
 * alta, edición, desactivación, reactivación y cierre. Tabla desde `medium`; en `compact`, lista de tarjetas.
 */
export function TenantBranchesPanel({ tenant, open, onCommand, commandBlock = null }: Props) {
  const gateway = useMdmGateway();
  const kinds = useQuery(mdmQueries.establishmentKinds(gateway));
  const kindName = (code: string) => kinds.data?.items.find((kind) => kind.code === code)?.name ?? code;
  const sizeClass = useWindowSizeClass();
  const address = useAddress();
  const branches = tenant.branches;
  const details = useRowDetails<TenantBranch>();
  // El código abre la hoja de la sede: la de edición si su menú ofrece «Editar» (sede propia no cerrada y permiso); si
  // no, la de detalles. Al cerrar, el foco vuelve al código.
  const onOpen = (branch: TenantBranch): void => {
    const back = rowCodeTarget(CODE_ATTRIBUTE, branch.id);
    if (onCommand !== null && !branch.isClosed && establishmentRowCommands(branch).includes('editEstablishment')) onCommand('editEstablishment', branch, back);
    else details.open(branch, back);
  };

  function list() {
    if (branches.length === 0) return <EmptyState placement="sheet" icon="warehouse" title={T.none} />;
    if (sizeClass === 'compact') {
      return (
        <ul aria-label={T.caption} className="flex flex-col gap-2">
          {branches.map((branch) => (
            <li key={branch.id} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-title-medium break-words">{branch.name}</span>
                <span className="text-body-medium break-all">
                  <CodeButton branch={branch} onOpen={onOpen} />
                  {` · ${kindName(branch.kindCode)}`}
                </span>
                <span className="text-body-medium text-on-surface-variant">{address(branch)}</span>
                <EstablishmentStatusTags establishment={branch} />
              </div>
              <RowMenu branch={branch} onCommand={onCommand} block={commandBlock} />
            </li>
          ))}
        </ul>
      );
    }
    return <BranchesTable branches={branches} kindName={kindName} address={address} onOpen={onOpen} onCommand={onCommand} block={commandBlock} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <SectionToolbar filter={<SourceNotice tenant={tenant} />} action={open} />
      {list()}
      {details.dialog !== null && <BranchDetails branch={details.dialog} kindName={kindName(details.dialog.kindCode)} address={address(details.dialog)} onClose={details.close} />}
    </div>
  );
}

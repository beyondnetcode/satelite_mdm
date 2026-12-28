import type { Service, ServiceExternalReference } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  DetailsSheet,
  EmptyState,
  InlineNotice,
  LoadError,
  LoadingBar,
  Skeleton,
  joinClasses,
  type CollectionColumn,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { serviceQueries, useServiceGateway } from '../../../application/service-queries.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { SyncStatusTag } from '../../common/SyncStatusTag.tsx';
import { needsReconciling, unreconciledCount } from '../../../domain/reference-form.ts';
import type { OpenServiceDialog } from './dialogs/service-dialog.ts';
import { REFERENCE_TEXTS as T } from './texts.ts';
import { useListView } from '../../common/use-list-view.ts';

interface Props {
  readonly service: Service;
  /** «Vincular con el ERP» (S-23): `null` si no se ofrece. */
  readonly link: SectionAction | null;
  readonly canUnlink: boolean;
  readonly open: OpenServiceDialog;
}

export function serviceReferenceMenuSelector(referenceId: string): string {
  return `[data-service-reference-menu="${referenceId}"] button[aria-haspopup="menu"]`;
}

/** Atributo de la clave de la referencia: el foco vuelve a ella al cerrar su hoja. */
const CODE_ATTRIBUTE = 'service-reference-code';

/** La clave abre la hoja de detalles de la referencia: no se edita (se desvincula y se vuelve a vincular). */
type OpenReference = (reference: ServiceExternalReference) => void;

function SyncCell({ reference }: { readonly reference: ServiceExternalReference }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <SyncStatusTag syncStatus={reference.syncStatus} />
      {needsReconciling(reference) && <StatusTag tone="attention" icon="warning" text={T.unreconciled} />}
    </div>
  );
}

/** Los datos de la referencia en una hoja de detalles de solo lectura, con los formatos de la fila. */
function ReferenceDetails({ reference, onClose }: { readonly reference: ServiceExternalReference; readonly onClose: () => void }) {
  const items = [
    { label: T.system, value: reference.systemCode },
    { label: T.instance, value: reference.systemInstance ?? T.noInstance },
    { label: T.objectType, value: reference.externalObjectType },
    { label: T.key, value: reference.externalKey },
    { label: T.syncStatus, value: <SyncCell reference={reference} /> },
  ];
  return <DetailsSheet title={T.viewTitle(reference.externalKey)} items={items} onClose={onClose} />;
}

function ReferenceMenu({ reference, canUnlink, open }: { readonly reference: ServiceExternalReference } & Pick<Props, 'canUnlink' | 'open'>) {
  const menu = serviceReferenceMenuSelector(reference.id);
  // Desvinculada: sin menú (terminal).
  if (!canUnlink || reference.syncStatus === 'Unlinked') return null;
  return (
    <div data-service-reference-menu={reference.id}>
      <ActionMenu
        scrollable
        label={T.rowActions(reference.externalKey)}
        items={[{ id: 'unlink', label: T.unlink, onSelect: () => open({ kind: 'unlink', reference }, document.querySelector<HTMLElement>(menu)) }]}
      />
    </div>
  );
}

/** Referencias del servicio sobre `CollectionView` (G-1578): la clave identifica la fila y no se oculta. */
function ReferencesTable({ items, canUnlink, open, onOpen }: { readonly items: readonly ServiceExternalReference[]; readonly onOpen: OpenReference } & Pick<Props, 'canUnlink' | 'open'>) {
  const columns: ReadonlyArray<CollectionColumn<ServiceExternalReference>> = [
    { id: 'system', label: T.system, primary: true, render: (reference) => reference.systemCode },
    { id: 'instance', label: T.instance, render: (reference) => <span className={joinClasses(reference.systemInstance === null && 'text-on-surface-variant')}>{reference.systemInstance ?? T.noInstance}</span> },
    { id: 'objectType', label: T.objectType, primary: true, render: (reference) => reference.externalObjectType },
    {
      id: 'key',
      label: T.key,
      required: true,
      cellClassName: 'tabular-nums',
      render: (reference) => (
        <RowCodeButton attribute={CODE_ATTRIBUTE} id={reference.id} onOpen={() => onOpen(reference)}>
          {reference.externalKey}
        </RowCodeButton>
      ),
    },
    { id: 'syncStatus', label: T.syncStatus, primary: true, render: (reference) => <SyncCell reference={reference} /> },
  ];
  const preference = useListView('servicio.referencias', columns);
  return (
    <CollectionView
      label={T.caption}
      rows={items}
      rowKey={(reference) => reference.id}
      columns={columns}
      preference={preference}
      rowActions={{ label: T.rowActionsLabel, render: (reference) => <ReferenceMenu reference={reference} canUnlink={canUnlink} open={open} /> }}
    />
  );
}

/**
 * Pestaña «Referencias externas» (UI-MDM-003 §3): las del servicio en sus sistemas externos, con su estado de sincronización
 * y «Sin conciliar» (0.5.0 de API-MDM-004, G-763), como en Organizaciones. Se carga al abrir la pestaña (S-22). La solicitud de activación no las congela: son otro agregado.
 */
export function ServiceReferencesPanel({ service, link, canUnlink, open }: Props) {
  const { gateway, role } = useServiceGateway();
  const references = useQuery(serviceQueries.references(gateway, role, service.id));
  const details = useRowDetails<ServiceExternalReference>();
  // La clave abre la hoja de detalles de la referencia (ninguna se edita); al cerrar, el foco vuelve a la clave.
  const onOpen: OpenReference = (reference) => details.open(reference, rowCodeTarget(CODE_ATTRIBUTE, reference.id));
  return (
    <div className="flex flex-col gap-4">
      <SectionToolbar action={link} />
      {references.isPending && (
        <>
          <LoadingBar subject={T.loading} />
          <Skeleton className="h-12 w-full" />
        </>
      )}
      {references.isError && <LoadError subject={T.loading} error={references.error} onRetry={() => void references.refetch()} />}
      {references.data !== undefined && unreconciledCount(references.data.items) > 0 && (
        <InlineNotice severity="warning" title={T.unreconciledTitle(unreconciledCount(references.data.items))}>
          {T.unreconciledBody}
        </InlineNotice>
      )}
      {references.data?.items.length === 0 && <EmptyState placement="sheet" icon="link" title={T.empty} />}
      {references.data !== undefined && references.data.items.length > 0 && (
        <ReferencesTable items={references.data.items} canUnlink={canUnlink} open={open} onOpen={onOpen} />
      )}
      {details.dialog !== null && <ReferenceDetails reference={details.dialog} onClose={details.close} />}
    </div>
  );
}

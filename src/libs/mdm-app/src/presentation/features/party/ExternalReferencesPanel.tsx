import type { Establishment, ExternalReference } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  DetailsSheet,
  EmptyState,
  InlineNotice,
  LoadError,
  LoadingBar,
  Skeleton,
  Switch,
  joinClasses,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { canUnlink, needsReconciling, unreconciledCount } from '../../../domain/reference-form.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { SyncStatusTag } from '../../common/SyncStatusTag.tsx';
import { REFERENCE_TEXTS as T } from './texts.ts';

/** «Organización ORG» o «Establecimiento CALLAO»: el objeto vinculado, por su código (UX-MDM-001 §5.4). */
export function referenceObject(reference: Pick<ExternalReference, 'mdmObjectType' | 'mdmObjectId'>, code: string, establishments: readonly Establishment[]): string {
  if (reference.mdmObjectType === 'PARTY') return T.partyObject(code);
  const establishment = establishments.find((item) => item.id === reference.mdmObjectId);
  return establishment === undefined ? T.unknownEstablishment : T.establishmentObject(establishment.code);
}

/** «la organización ORG» o «el establecimiento CALLAO», dentro de una frase (D-MDM-12). */
export function referenceObjectInSentence(reference: Pick<ExternalReference, 'mdmObjectType' | 'mdmObjectId'>, code: string, establishments: readonly Establishment[]): string {
  if (reference.mdmObjectType === 'PARTY') return T.partyInSentence(code);
  const establishment = establishments.find((item) => item.id === reference.mdmObjectId);
  return establishment === undefined ? T.unknownEstablishmentInSentence : T.establishmentInSentence(establishment.code);
}

/** Selector del botón del menú de una referencia: el foco vuelve a él al cerrar un diálogo. */
export function referenceMenuSelector(referenceId: string): string {
  return `[data-reference-menu="${referenceId}"] button[aria-haspopup="menu"]`;
}

interface Props {
  readonly partyId: string;
  readonly code: string;
  /** De la ficha cargada (P-03): para nombrar el establecimiento de cada referencia. */
  readonly establishments: readonly Establishment[];
  /** «Vincular»: `null` si no se ofrece. */
  readonly link: SectionAction | null;
  /** Desvincular se ofrece (permiso y organización no terminal). */
  readonly canUnlink: boolean;
  readonly onUnlink: (reference: ExternalReference) => void;
}

/** Atributo de la clave de la referencia: el foco vuelve a ella al cerrar su hoja. */
const CODE_ATTRIBUTE = 'reference-code';

/** La clave abre la hoja de detalles de la referencia: no se edita (se desvincula y se vuelve a vincular, US-MDM-012). */
type OpenReference = (reference: ExternalReference) => void;

type RowProps = Pick<Props, 'code' | 'establishments' | 'canUnlink' | 'onUnlink'> & { readonly onOpen: OpenReference };

function KeyButton({ reference, onOpen, children }: { readonly reference: ExternalReference; readonly onOpen: OpenReference; readonly children?: string }) {
  return (
    <RowCodeButton attribute={CODE_ATTRIBUTE} id={reference.id} onOpen={() => onOpen(reference)}>
      {children ?? reference.externalKey}
    </RowCodeButton>
  );
}

function RowMenu({ reference, canUnlink: allowed, onUnlink }: { readonly reference: ExternalReference } & Pick<Props, 'canUnlink' | 'onUnlink'>) {
  // Desvinculada: sin menú (terminal, US-MDM-012).
  if (!allowed || !canUnlink(reference)) return null;
  return (
    <div data-reference-menu={reference.id}>
      <ActionMenu scrollable label={T.moreActions(reference.externalKey)} items={[{ id: 'unlink', label: T.unlink, onSelect: () => onUnlink(reference) }]} />
    </div>
  );
}

/** «Sin conciliar» (G-564): la clave no casa con el catálogo. Va junto al estado; la explicación, en el aviso de la sección. */
function Reconciliation({ reference }: { readonly reference: ExternalReference }) {
  if (!needsReconciling(reference)) return null;
  return <StatusTag tone="attention" icon="warning" text={T.unreconciled} />;
}

function instanceText(reference: ExternalReference): string {
  return reference.systemInstance ?? T.noInstance;
}

function lastSynced(reference: ExternalReference): string {
  return reference.lastSyncedVersion === null ? T.notSynced : String(reference.lastSyncedVersion);
}

/** Referencias externas de la ficha sobre `CollectionView` (G-1578): la clave identifica la fila y no se oculta. */
function ReferencesTable({ items, code, establishments, onOpen, ...menu }: { readonly items: readonly ExternalReference[] } & RowProps) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<ExternalReference>> = [
    { id: 'object', label: T.object, primary: true, render: (reference) => referenceObject(reference, code, establishments) },
    { id: 'system', label: T.system, primary: true, render: (reference) => reference.systemCode },
    { id: 'instance', label: T.instance, render: (reference) => <span className={joinClasses(reference.systemInstance === null && 'text-on-surface-variant')}>{instanceText(reference)}</span> },
    { id: 'objectType', label: T.objectType, render: (reference) => reference.externalObjectType },
    { id: 'key', label: T.key, required: true, cellClassName: 'tabular-nums', render: (reference) => <KeyButton reference={reference} onOpen={onOpen} /> },
    {
      id: 'syncStatus',
      label: T.syncStatus,
      primary: true,
      render: (reference) => (
        <div className="flex flex-wrap items-center gap-1">
          <SyncStatusTag syncStatus={reference.syncStatus} />
          <Reconciliation reference={reference} />
        </div>
      ),
    },
    { id: 'lastSynced', label: T.lastSynced, cellClassName: 'tabular-nums', render: lastSynced },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.ficha.referencias', session.userId), columns });
  return (
    <CollectionView
      label={T.table(code)}
      rows={items}
      rowKey={(reference) => reference.id}
      columns={columns}
      preference={preference}
      rowActions={{ label: T.rowActions, render: (reference) => <RowMenu reference={reference} {...menu} /> }}
    />
  );
}

function ReferenceCards({ items, code, establishments, onOpen, ...menu }: { readonly items: readonly ExternalReference[] } & RowProps) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((reference) => (
        <li key={reference.id} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">
              <KeyButton reference={reference} onOpen={onOpen}>
                {T.line(reference.systemCode, reference.systemInstance, reference.externalObjectType, reference.externalKey)}
              </KeyButton>
            </span>
            <span className="text-body-medium text-on-surface-variant">{referenceObject(reference, code, establishments)}</span>
            <div className="flex flex-wrap items-center gap-1">
              <SyncStatusTag syncStatus={reference.syncStatus} />
              <Reconciliation reference={reference} />
            </div>
            <span className="text-body-medium text-on-surface-variant tabular-nums">{`${T.lastSynced}: ${lastSynced(reference)}`}</span>
          </div>
          <RowMenu reference={reference} {...menu} />
        </li>
      ))}
    </ul>
  );
}

/** Los datos de la referencia en una hoja de detalles de solo lectura, con los formatos de la fila; sin referencia, nada. */
function ReferenceDetails({ reference, code, establishments, onClose }: { readonly reference: ExternalReference | null } & Pick<Props, 'code' | 'establishments'> & { readonly onClose: () => void }) {
  if (reference === null) return null;
  const items = [
    { label: T.object, value: referenceObject(reference, code, establishments) },
    { label: T.system, value: reference.systemCode },
    { label: T.instance, value: instanceText(reference) },
    { label: T.objectType, value: reference.externalObjectType },
    { label: T.key, value: reference.externalKey },
    {
      label: T.syncStatus,
      value: (
        <span className="flex flex-wrap items-center gap-1">
          <SyncStatusTag syncStatus={reference.syncStatus} />
          <Reconciliation reference={reference} />
        </span>
      ),
    },
    { label: T.lastSynced, value: lastSynced(reference) },
  ];
  return <DetailsSheet title={T.viewTitle(reference.externalKey)} items={items} onClose={onClose} />;
}

/**
 * Sección «Referencias externas» (US-MDM-012; UX-MDM-001 §5.4; UI-MDM-001 §2.4 y §3.3): X-01 con `partyId`, que trae
 * las de la organización y las de sus establecimientos, cargada al abrir la pestaña. Objeto, sistema, instancia, tipo
 * de objeto, clave, estado de sincronización (color, icono y texto) y última versión sincronizada. `SyncFailed` sin
 * causa ni reintento (SU-MDM-17, G-568). «Vincular» (D-MDM-07) y «Desvincular» por fila (D-MDM-12); las
 * desvinculadas se quedan visibles, sin menú.
 */
export function ExternalReferencesPanel({ partyId, code, establishments, link, canUnlink: allowed, onUnlink }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const compact = useWindowSizeClass() === 'compact';
  const [onlyUnreconciled, setOnlyUnreconciled] = useState(false);
  const list = useQuery(mdmQueries.partyReferences(gateway, role, partyId, onlyUnreconciled));
  const page = list.data;
  const details = useRowDetails<ExternalReference>();
  // La clave abre la hoja de detalles de la referencia (ninguna se edita); al cerrar, el foco vuelve a la clave.
  const onOpen: OpenReference = (reference) => details.open(reference, rowCodeTarget(CODE_ATTRIBUTE, reference.id));
  const row = { code, establishments, canUnlink: allowed, onUnlink, onOpen };
  const toReconcile = page === undefined ? 0 : unreconciledCount(page.items);
  return (
    <div className="flex flex-col gap-4">
      <SectionToolbar
        action={link}
        {...(toReconcile > 0 || onlyUnreconciled
          ? { filter: <Switch label={T.onlyUnreconciled} description={T.onlyUnreconciledHelp} active={onlyUnreconciled} onChange={setOnlyUnreconciled} /> }
          : {})}
      />
      {toReconcile > 0 && <InlineNotice severity="warning" title={T.unreconciledTitle(toReconcile)}>{T.unreconciledBody}</InlineNotice>}
      {list.isError && <LoadError subject={T.loadingSubject} error={list.error} onRetry={() => void list.refetch()} />}
      {list.isPending && (
        <>
          <LoadingBar subject={T.loadingSubject} />
          <Skeleton className="h-12 w-full" />
        </>
      )}
      {page?.items.length === 0 && <EmptyState placement="sheet" icon="storage" title={onlyUnreconciled ? T.noneUnreconciled : T.none} />}
      {page !== undefined && page.items.length > 0 && (compact ? <ReferenceCards items={page.items} {...row} /> : <ReferencesTable items={page.items} {...row} />)}
      {page !== undefined && page.totalCount > page.items.length && <p className="text-body-medium text-on-surface-variant">{T.truncated(page.items.length, page.totalCount)}</p>}
      <ReferenceDetails reference={details.dialog} code={code} establishments={establishments} onClose={details.close} />
    </div>
  );
}

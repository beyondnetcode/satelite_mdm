import type { PartyRoleType, RelationshipKind } from '@mdm/contracts';
import {
  Button,
  CollectionView,
  DetailsSheet,
  ListPage,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  SkeletonRows,
  TABLE_STYLES,
  useCollectionViewPreference,
  useDocumentTitle,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useRelationshipKindCache, type RelationshipKindCache } from '../../../application/relationship-kind-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { RoleRulesDialog, rolesText } from './RoleRulesDialog.tsx';
import { RELATIONSHIP_KIND_COLUMNS as C, RELATIONSHIP_KIND_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/**
 * El diálogo abierto de la pantalla: uno a la vez. El tipo no tiene hoja de edición (G-555): su código abre la hoja de
 * detalles a todos; «Editar roles» abre la de las reglas de rol.
 */
type OpenDialog = { readonly kind: 'rules'; readonly item: RelationshipKind } | { readonly kind: 'view'; readonly item: RelationshipKind };

/** Selector del botón «Editar roles» de una fila: el foco vuelve a él al cerrar el diálogo. */
function editSelector(code: string): string {
  return `[data-relationship-kind="${code}"]`;
}

function codeSelector(code: string): string {
  return `[data-relationship-kind-code="${code}"]`;
}

interface RowProps {
  readonly catalog: readonly PartyRoleType[];
  readonly onEdit: (kind: RelationshipKind) => void;
  /** El código de la fila abre su hoja de detalles de solo lectura (el tipo no se edita). */
  readonly onOpen: (kind: RelationshipKind) => void;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton({ kind, onOpen }: { readonly kind: RelationshipKind; readonly onOpen: (kind: RelationshipKind) => void }) {
  return (
    <button type="button" aria-haspopup="dialog" data-relationship-kind-code={kind.code} onClick={() => onOpen(kind)} className={TABLE_STYLES.codeButton}>
      {kind.code}
    </button>
  );
}

/** «Agente: Agente marítimo, Agente de aduanas» con la exigencia del extremo, si la tiene. */
function EndRoles({ label, codes, required, catalog }: { readonly label: string; readonly codes: readonly string[]; readonly required: boolean; readonly catalog: readonly PartyRoleType[] }) {
  return (
    <>
      <span className="block text-body-small text-on-surface-variant">{label}</span>
      <span className={codes.length === 0 ? 'text-on-surface-variant' : undefined}>{rolesText(codes, catalog)}</span>
      {required && <span className="block text-body-small text-on-surface-variant">{T.requiredEnd}</span>}
    </>
  );
}

function EditButton({ kind, onEdit }: { readonly kind: RelationshipKind; readonly onEdit: (kind: RelationshipKind) => void }) {
  return (
    <Button variant="text" aria-label={T.editRolesOf(kind.name)} data-relationship-kind={kind.code} onClick={() => onEdit(kind)}>
      {T.editRoles}
    </Button>
  );
}

/** Lista desde `medium` sobre `CollectionView` (G-1578): tipo (nombre y código), roles del origen y del destino, y la acción. */
function KindsTable({ items, catalog, onEdit, onOpen, summary }: { readonly items: readonly RelationshipKind[]; readonly summary: string } & RowProps) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<RelationshipKind>> = [
    {
      id: 'kind',
      label: C.kind,
      required: true,
      cellClassName: 'whitespace-nowrap',
      render: (kind) => (
        <>
          <span className="text-body-medium-emphasized">{kind.name}</span>
          <span className="block">
            <CodeButton kind={kind} onOpen={onOpen} />
          </span>
        </>
      ),
    },
    { id: 'from', label: C.from, primary: true, render: (kind) => <EndRoles label={kind.fromLabel} codes={kind.fromRoleTypeCodes} required={kind.fromRoleRequired} catalog={catalog} /> },
    { id: 'to', label: C.to, primary: true, render: (kind) => <EndRoles label={kind.toLabel} codes={kind.toRoleTypeCodes} required={kind.toRoleRequired} catalog={catalog} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.tipos-relacion', session.userId), columns });
  return (
    <CollectionView
      label={T.caption(items.length)}
      rows={items}
      rowKey={(kind) => kind.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={{ label: T.rowActions, render: (kind) => <EditButton kind={kind} onEdit={onEdit} /> }}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function KindCards({ items, catalog, onEdit, onOpen }: { readonly items: readonly RelationshipKind[] } & RowProps) {
  return (
    <ul aria-label={T.title} className="flex flex-col gap-2">
      {items.map((kind) => (
        <li key={kind.code} className="flex flex-col gap-2 rounded-md border border-outline-variant p-4">
          <span className="text-title-medium break-words">{kind.name}</span>
          <span className="break-all">
            <CodeButton kind={kind} onOpen={onOpen} />
          </span>
          <dl className="flex flex-col gap-1 text-body-medium">
            <div>
              <dt className="text-on-surface-variant">{C.from}</dt>
              <dd>
                <EndRoles label={kind.fromLabel} codes={kind.fromRoleTypeCodes} required={kind.fromRoleRequired} catalog={catalog} />
              </dd>
            </div>
            <div>
              <dt className="text-on-surface-variant">{C.to}</dt>
              <dd>
                <EndRoles label={kind.toLabel} codes={kind.toRoleTypeCodes} required={kind.toRoleRequired} catalog={catalog} />
              </dd>
            </div>
          </dl>
          <span>
            <EditButton kind={kind} onEdit={onEdit} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
function ResultsSkeleton() {
  return <SkeletonRows count={3} rowClassName="h-12 w-full" />;
}

/** «Ver»: los datos de la fila en una hoja de detalles de solo lectura (`DetailsSheet`), con los roles como en la fila. */
function RelationshipKindDetails({ kind, catalog, onClose }: { readonly kind: RelationshipKind; readonly catalog: readonly PartyRoleType[]; readonly onClose: () => void }) {
  const items = [
    { label: C.code, value: kind.code },
    { label: C.name, value: kind.name },
    { label: C.from, value: <EndRoles label={kind.fromLabel} codes={kind.fromRoleTypeCodes} required={kind.fromRoleRequired} catalog={catalog} /> },
    { label: C.to, value: <EndRoles label={kind.toLabel} codes={kind.toRoleTypeCodes} required={kind.toRoleRequired} catalog={catalog} /> },
  ];
  return <DetailsSheet title={T.viewTitle(kind.name)} items={items} onClose={onClose} />;
}

interface DialogProps {
  readonly dialog: OpenDialog;
  readonly catalog: readonly PartyRoleType[];
  readonly cache: RelationshipKindCache;
  readonly onClose: () => void;
}

function Dialog({ dialog, catalog, cache, onClose }: DialogProps) {
  switch (dialog.kind) {
    case 'rules':
      return <RoleRulesDialog kind={dialog.item} catalog={catalog} cache={cache} onClose={onClose} />;
    case 'view':
      return <RelationshipKindDetails kind={dialog.item} catalog={catalog} onClose={onClose} />;
  }
}

/** Contenido de quien administra, con el patrón de listado de la suite: la tabla (o tarjetas) y el diálogo de edición. */
function MaintainedCatalog({ header }: { readonly header: ReactNode }) {
  const gateway = useMdmGateway();
  const sizeClass = useWindowSizeClass();
  const cache = useRelationshipKindCache();
  const kinds = useQuery(mdmQueries.relationshipKinds(gateway));
  const roleTypes = useQuery(mdmQueries.roleTypeCatalog(gateway));
  const fallback = useCallback<FocusTarget>(() => document.querySelector<HTMLElement>('main h1'), []);
  const host = useDialogHost<OpenDialog>(fallback, kinds.dataUpdatedAt);
  const [text, setText] = useState('');
  const all = kinds.data?.items ?? [];
  const items = all.filter((kind) => matchesLocalSearch(text, kind));
  const catalog = roleTypes.data?.items ?? [];
  const error = kinds.error ?? roleTypes.error;
  const loaded = kinds.data !== undefined && roleTypes.data !== undefined;

  const onEdit = (kind: RelationshipKind) => host.open({ kind: 'rules', item: kind }, () => document.querySelector<HTMLElement>(editSelector(kind.code)));
  // El código abre la hoja de detalles de la fila: el tipo no tiene hoja de edición (sus reglas siguen en «Editar roles»).
  // Al cerrar, el foco vuelve al código.
  const onOpen = (kind: RelationshipKind) => host.open({ kind: 'view', item: kind }, () => document.querySelector<HTMLElement>(codeSelector(kind.code)));

  const summary = T.count(items.length);

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={header}
      search={
        <ListSearchBar
          label={LOCAL_SEARCH_TEXTS.label}
          value={text}
          onSearch={setText}
          recentKey="mdm.recientes.tipos-de-relacion"
          matches={(typed) => localSearchMatches(typed, all, setText, 'content_copy')}
        />
      }
    >
      <div className="h-1">{(kinds.isFetching || roleTypes.isFetching) && <LoadingBar subject={T.loading} />}</div>
      {error !== null ? (
        <LoadError
          subject={T.loading}
          error={error}
          onRetry={() => {
            void kinds.refetch();
            void roleTypes.refetch();
          }}
        />
      ) : !loaded ? (
        <ResultsSkeleton />
      ) : items.length === 0 ? (
        <LocalCatalogEmpty text={text} total={all.length} none={T.none} noneAtAll={T.none} />
      ) : sizeClass === 'compact' ? (
        <div className="flex flex-col gap-3">
          <ResultCount>{summary}</ResultCount>
          <KindCards items={items} catalog={catalog} onEdit={onEdit} onOpen={onOpen} />
        </div>
      ) : (
        <KindsTable items={items} catalog={catalog} onEdit={onEdit} onOpen={onOpen} summary={summary} />
      )}
      {host.dialog !== null && <Dialog dialog={host.dialog} catalog={catalog} cache={cache} onClose={host.close} />}
    </ListPage>
  );
}

/**
 * P-MDM-07 «Tipos de relación» (API-MDM-002 0.21.0 §3.9.1, D-971; UX-MDM-001 §5.8; UI-MDM-001 §3.8): los tipos de
 * relación con los roles que admite cada extremo. El tipo (código, nombre, etiquetas) es de solo lectura (G-555); quien
 * administra los catálogos (`party.catalog_admin`, SUPUESTO para analista y responsable) edita los roles. Sin ese permiso
 * la pantalla no figura en el menú y, si se llega por dirección, se explica. El servidor decide igualmente (`403`).
 */
export function RelationshipKindsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const session = useMdmSession();
  const allowed = session.can('relationshipKind.maintain');
  // Solo para que el `h1` lleve `tabIndex=-1`: el diálogo devuelve el foco a `main h1` si su disparador ya no existe.
  const heading = useRef<HTMLHeadingElement>(null);
  const header = <PageHeader title={T.title} help={MDM_PAGE_HELP.relationshipKinds} titleRef={heading} />;
  if (allowed) return <MaintainedCatalog header={header} />;
  return (
    <div className="flex flex-col gap-4">
      {header}
      <p className="max-w-prose text-body-large">{T.noPermission}</p>
    </div>
  );
}

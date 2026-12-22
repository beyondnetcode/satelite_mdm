import { PageHeader } from '@suite/header';
import { ActionMenu, Button, ConfirmDialog, EmptyState, InlineNotice, ModalDialog, SectionCard, Tabs, panelId, tabId, useDocumentTitle, useSnackbar, type MenuItem } from '@suite/ui';
import { useId, useState } from 'react';
import { useMdmConfiguration } from '../../../application/configuration-context.ts';
import { useDataConnections, type DataConnections, type SavedConnection } from '../../../application/data-connections.ts';
import { useMdmScope, useMdmSession } from '../../../application/session-context.ts';
import { AREAS, CATALOG, ENTITIES, entityEvent } from '../../../domain/connection-catalog.ts';
import { brokerDestinations, brokerOf, hasOrganizationData, usesWebhook, type ConnectionDraft, type DataConnection, type EntityDataset } from '../../../domain/data-connection.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { ConnectionDetail } from './ConnectionDetail.tsx';
import { ConnectionEditor } from './ConnectionEditor.tsx';
import { ConnectionStatusTag } from './ConnectionStatusTag.tsx';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

const TAB_IDS = ['connections', 'events'] as const;
type TabId = (typeof TAB_IDS)[number];

/** Lo que ocupa la página: la lista, el formulario (con `id: null`, uno nuevo) o una conexión por dentro. */
type View = { readonly kind: 'list' } | { readonly kind: 'edit'; readonly id: string | null } | { readonly kind: 'detail'; readonly id: string };

/**
 * PROTOTIPO «Conexiones» (Studio de MDM): el administrador del tenant crea la conexión de su sistema con MDM, elige qué entidades
 * y campos se ven, prueba la respuesta y la monitorea; quien solo puede ver la configuración, las consulta. Diseño de PADR-SSM-006 y 008
 * (satelite_ssm), sin efecto hasta que el núcleo los acepte. La muestra de la prueba se lee de MDM; las conexiones viven en el navegador y la credencial y la entrega son simuladas. El tenant
 * sale de la sesión. Solo existe en desarrollo y en builds de demo (ver `MdmRoutes`).
 */
export function ConnectionsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const { tenantCode } = useMdmScope();
  const canMaintain = useMdmSession().can('connection.maintain');
  const tenantName = useMdmConfiguration()?.tenant.name ?? tenantCode;
  return (
    <div className="flex flex-col gap-6 pb-12">
      <PageHeader title={T.title} help={MDM_PAGE_HELP.connections} subtitle={T.tenant(tenantName)} />
      <InlineNotice severity="info" title={T.prototypeTitle}>
        {T.prototype}
      </InlineNotice>
      {!canMaintain && <InlineNotice severity="info">{T.readOnly}</InlineNotice>}
      <Workspace key={tenantCode} tenantCode={tenantCode} canMaintain={canMaintain} />
    </div>
  );
}

interface NewSecret {
  readonly secret: string;
  readonly webhook: boolean;
}

function Workspace({ tenantCode, canMaintain }: { readonly tenantCode: string; readonly canMaintain: boolean }) {
  const store = useDataConnections(tenantCode);
  const snackbar = useSnackbar();
  const [view, setView] = useState<View>({ kind: 'list' });
  const [secret, setSecret] = useState<NewSecret | null>(null);
  const current = view.kind === 'list' ? null : (store.book.connections.find((item) => item.id === view.id) ?? null);
  const list = () => setView({ kind: 'list' });
  const showSecret = (saved: SavedConnection, draft: ConnectionDraft) => {
    if (saved.secret !== null) setSecret({ secret: saved.secret, webhook: usesWebhook(draft) });
  };

  const save = (draft: ConnectionDraft) => {
    const saved = current === null ? store.create(draft) : store.change(current, draft);
    showSecret(saved, draft);
    // Tras guardar toca probar: se abre la conexión por dentro.
    setView({ kind: 'detail', id: saved.id });
    snackbar.show({ text: current === null ? T.created : T.saved });
  };

  return (
    <>
      {view.kind === 'edit' && <ConnectionEditor current={current} onSave={save} onCancel={list} />}
      {view.kind === 'detail' && current !== null && <ConnectionDetail connection={current} store={store} tenantCode={tenantCode} canMaintain={canMaintain} onBack={list} />}
      {view.kind === 'list' && <Overview store={store} canMaintain={canMaintain} onView={setView} onRotate={(item) => showSecret(store.rotate(item), item)} />}
      {secret !== null && <SecretDialog {...secret} onClose={() => setSecret(null)} />}
    </>
  );
}

interface OverviewProps {
  readonly store: DataConnections;
  readonly canMaintain: boolean;
  readonly onView: (view: View) => void;
  readonly onRotate: (connection: DataConnection) => void;
}

function Overview(props: OverviewProps) {
  const baseId = useId();
  const [tab, setTab] = useState<TabId>('connections');
  return (
    <>
      <Tabs
        label={T.sections}
        baseId={baseId}
        value={tab}
        onChange={(id) => setTab(TAB_IDS.find((candidate) => candidate === id) ?? 'connections')}
        items={TAB_IDS.map((id) => ({ id, label: T.tabs[id] }))}
      />
      <div role="tabpanel" id={panelId(baseId)} aria-labelledby={tabId(baseId, tab)} className="flex flex-col gap-4">
        {tab === 'connections' ? <ConnectionsPanel {...props} /> : <EventsPanel />}
      </div>
    </>
  );
}

function EventsPanel() {
  return (
    <>
      <p className="text-body-large">{T.eventsIntro}</p>
      <InlineNotice severity="info">{T.eventsPending}</InlineNotice>
      <div className="grid items-start gap-4 medium:grid-cols-2">
        {AREAS.map((area) => (
          <SectionCard key={area} title={C.areas[area]}>
            <ul className="flex flex-col gap-2">
              {ENTITIES.filter((entity) => CATALOG[entity].area === area).map((entity) => (
                <li key={entity} className="flex min-w-0 flex-col">
                  <span className="text-body-large">{C.entities[entity]}</span>
                  <code translate="no" className="text-body-small break-all text-on-surface-variant">
                    {entityEvent(entity)}
                  </code>
                </li>
              ))}
            </ul>
          </SectionCard>
        ))}
      </div>
      <p className="text-body-medium text-on-surface-variant">{T.inside}</p>
    </>
  );
}

function ConnectionsPanel({ store, canMaintain, onView, onRotate }: OverviewProps) {
  const snackbar = useSnackbar();
  const [removing, setRemoving] = useState<DataConnection | null>(null);
  const { connections } = store.book;
  const create = (
    <Button variant="filled" icon="add" onClick={() => onView({ kind: 'edit', id: null })}>
      {T.create}
    </Button>
  );
  const actionsOf = (item: DataConnection): MenuItem[] => [
    { id: 'edit', label: T.edit, onSelect: () => onView({ kind: 'edit', id: item.id }) },
    // La contraseña de su bróker la cambia el tenant y se escribe al editar.
    ...(brokerOf(item) === null ? [{ id: 'rotate', label: T.rotate, onSelect: () => onRotate(item) }] : []),
    {
      id: 'pause',
      label: item.paused ? T.resume : T.pause,
      onSelect: () => {
        store.setPaused(item, !item.paused);
        snackbar.show({ text: item.paused ? T.resumed : T.paused });
      },
    },
    { id: 'remove', label: T.remove, onSelect: () => setRemoving(item) },
  ];

  if (connections.length === 0) {
    if (!canMaintain) return <p className="text-body-large">{T.noneReadOnly}</p>;
    return (
      <EmptyState icon="link" title={T.none} action={create}>
        {T.noneHelp}
      </EmptyState>
    );
  }
  return (
    <>
      {canMaintain && <div>{create}</div>}
      <ul aria-label={T.tabs.connections} className="flex flex-col gap-2">
        {connections.map((item) => (
          <li key={item.id} className="flex items-start gap-2 rounded-lg border border-outline-variant p-4">
            <ConnectionSummary connection={item} onOpen={() => onView({ kind: 'detail', id: item.id })} />
            {canMaintain && <ActionMenu scrollable label={T.actions(item.name)} items={actionsOf(item)} />}
          </li>
        ))}
      </ul>
      {removing !== null && (
        <ConfirmDialog
          open
          title={T.removeTitle}
          cancelLabel={T.cancel}
          onCancel={() => setRemoving(null)}
          confirm={
            <Button
              onClick={() => {
                store.remove(removing.id);
                setRemoving(null);
                snackbar.show({ text: T.removed });
              }}
            >
              {T.remove}
            </Button>
          }
        >
          <p className="text-body-medium">{T.removeText(removing.name)}</p>
        </ConfirmDialog>
      )}
    </>
  );
}

function datasetText({ entity, allFields, fields }: EntityDataset): string {
  return `${C.entities[entity]} (${allFields ? T.allFields : T.fieldCount(fields.length)})`;
}

/** Con muchas entidades, el resumen nombra las primeras y dice cuántas quedan. */
const SUMMARY_LIMIT = 4;

function summaryParts(connection: DataConnection): readonly string[] {
  const { datasets } = connection;
  const rest = datasets.length - SUMMARY_LIMIT;
  const scope = connection.onlySome ? T.someOrganizations(connection.organizations.length) : T.allOrganizations;
  return [...datasets.slice(0, SUMMARY_LIMIT).map(datasetText), ...(rest > 0 ? [T.moreEntities(rest)] : []), ...(hasOrganizationData(connection) ? [scope] : [])];
}

/** Con qué clave entra el sistema del tenant o, con su bróker, dónde deja MDM los mensajes. */
function accessText(connection: DataConnection): string {
  if (brokerOf(connection) === null) return T.secretHint(connection.secretHint);
  const destinations = brokerDestinations(connection);
  const rest = destinations.length - SUMMARY_LIMIT;
  const names = [...destinations.slice(0, SUMMARY_LIMIT), ...(rest > 0 ? [T.moreEntities(rest)] : [])];
  return T.deliversTo(names.join(', '), connection.broker.servers.replaceAll(',', ', '));
}

function ConnectionSummary({ connection, onOpen }: { readonly connection: DataConnection; readonly onOpen: () => void }) {
  const way = connection.consumption === 'api' ? T.consumption.api : `${T.consumption.projection} (${T.delivery[connection.delivery]})`;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-title-medium break-words">{connection.name}</h2>
        <ConnectionStatusTag connection={connection} />
      </div>
      <p className="text-body-medium">{way}</p>
      <p className="text-body-medium text-on-surface-variant">{summaryParts(connection).join(' · ')}</p>
      <p className="text-body-small wrap-anywhere text-on-surface-variant">{accessText(connection)}</p>
      <div className="pt-2">
        <Button variant="outlined" aria-label={T.open(connection.name)} onClick={onOpen}>
          {T.openShort}
        </Button>
      </div>
    </div>
  );
}

/** La clave se ve una sola vez: el diálogo no se cierra con un clic fuera, para no perderla sin querer. */
function SecretDialog({ secret, webhook, onClose }: NewSecret & { readonly onClose: () => void }) {
  const snackbar = useSnackbar();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      snackbar.show({ text: T.copied });
    } catch {
      snackbar.show({ text: T.copyFailed });
    }
  };
  return (
    <ModalDialog
      open
      closable={false}
      onEscape={onClose}
      onClose={onClose}
      title={T.secretTitle}
      actions={
        <>
          <Button onClick={() => void copy()}>{T.copy}</Button>
          <Button onClick={onClose}>{T.secretDone}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-medium">{webhook ? T.secretWebhook : T.secretClient}</p>
        <code aria-label={T.secretLabel} translate="no" className="rounded-sm bg-surface-container-highest p-3 text-body-medium break-all">
          {secret}
        </code>
        <p className="text-body-medium text-on-surface-variant">{T.secretDemo}</p>
      </div>
    </ModalDialog>
  );
}

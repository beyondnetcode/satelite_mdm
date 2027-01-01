import type { Currency } from '@mdm/contracts';
import { PageHeader } from '@suite/header';
import {
  ActionMenu,
  ActiveStatus,
  CollectionView,
  ListPage,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  SkeletonRows,
  Switch,
  TABLE_STYLES,
  useCollectionViewPreference,
  useDocumentTitle,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { currencyQueries, useCurrencyCache } from '../../../application/currency-queries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useIsClientTenant } from '../../../application/platform-data.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { SERVICE_CATALOG_STATE_TEXTS as STATE } from '../service-catalogs/texts.ts';
import { CurrencyDialog } from './CurrencyDialog.tsx';
import { CURRENCY_TEXTS as T } from './texts.ts';
import { ToggleCurrencyDialog } from './ToggleCurrencyDialog.tsx';

type RowCommand = 'edit' | 'deactivate' | 'activate';
type OnCommand = (command: RowCommand, currency: Currency) => void;

/** El diálogo abierto: uno a la vez. */
type OpenDialog = { readonly kind: 'form'; readonly currency: Currency | null } | { readonly kind: 'toggle'; readonly currency: Currency; readonly action: 'deactivate' | 'activate' };

function RowMenu({ currency, onCommand }: { readonly currency: Currency; readonly onCommand: OnCommand }) {
  return (
    <div data-currency-menu={currency.code}>
      <ActionMenu
        scrollable
        label={T.moreActions(currency.name)}
        items={[
          { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', currency) },
          currency.isActive
            ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', currency) }
            : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', currency) },
        ]}
      />
    </div>
  );
}

function CurrencyTable({ items, onCommand }: { readonly items: readonly Currency[]; readonly onCommand: OnCommand | null }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<Currency>> = [
    { id: 'code', label: T.code, required: true, cellClassName: 'whitespace-nowrap', render: (item) => item.code },
    { id: 'name', label: T.name, primary: true, render: (item) => item.name },
    { id: 'numericCode', label: T.numericCode, cellClassName: 'whitespace-nowrap tabular-nums', render: (item) => item.numericCode },
    { id: 'minorUnits', label: T.minorUnits, primary: true, cellClassName: 'tabular-nums', render: (item) => String(item.minorUnits) },
    { id: 'status', label: T.status, primary: true, cellClassName: 'py-2', render: (item) => <ActiveStatus active={item.isActive} activeText={STATE.active} inactiveText={STATE.inactive} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.monedas', session.userId), columns, defaultHidden: [] });
  return (
    <CollectionView
      label={T.caption(items.length)}
      rows={items}
      rowKey={(item) => item.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{T.count(items.length)}</ResultCount>}
      rowClassName={TABLE_STYLES.rowOneLine}
      rowActions={onCommand === null ? undefined : { label: T.rowActions, render: (item) => <RowMenu currency={item} onCommand={onCommand} /> }}
    />
  );
}

/**
 * «Monedas» (D-068, D-108): el catálogo ISO 4217 del que cada país toma las suyas. Se lee con `regional.read` y se mantiene con
 * `regional.approve` y desde el tenant interno: es el mismo para todos (D-069).
 */
export function CurrenciesPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const catalog = useQuery(currencyQueries.all(useMdmGateway()));
  const cache = useCurrencyCache();
  const isClient = useIsClientTenant();
  const canApprove = useMdmSession().can('regional.approve');
  const [text, setText] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<OpenDialog>(fallback, catalog.dataUpdatedAt);
  const all = catalog.data?.items ?? [];
  const items = all.filter((item) => (showInactive || item.isActive) && matchesLocalSearch(text, { ...item, extra: [item.numericCode] }));
  const onCommand: OnCommand = (command, currency) =>
    host.open(command === 'edit' ? { kind: 'form', currency } : { kind: 'toggle', currency, action: command }, () =>
      document.querySelector<HTMLElement>(`[data-currency-menu="${currency.code}"] button[aria-haspopup="menu"]`),
    );

  return (
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.currencies}
          titleRef={heading}
          actions={
            <SectionToolbar
              action={
                canApprove
                  ? { kind: 'available', label: T.add, onSelect: (trigger) => host.open({ kind: 'form', currency: null }, () => (trigger.isConnected ? trigger : null)) }
                  : { kind: 'blocked', label: T.add, reason: isClient ? T.onlyPlatform : T.onlyApprover }
              }
            />
          }
        />
      }
      search={<ListSearchBar label={LOCAL_SEARCH_TEXTS.label} value={text} onSearch={setText} recentKey="mdm.recientes.monedas" matches={(typed) => localSearchMatches(typed, all, setText, 'receipt_long')} />}
      filters={<Switch label={T.showInactive} description={T.showInactiveHelp} active={showInactive} onChange={setShowInactive} />}
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={T.loading} />}</div>
      {catalog.isError ? (
        <LoadError subject={T.loading} error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : catalog.data === undefined ? (
        <SkeletonRows count={5} rowClassName="h-12 w-full" />
      ) : items.length === 0 ? (
        <LocalCatalogEmpty text={text} total={all.length} none={T.none} noneAtAll={T.noneAtAll} hint={T.hint} />
      ) : (
        <CurrencyTable items={items} onCommand={canApprove ? onCommand : null} />
      )}
      {host.dialog?.kind === 'form' && <CurrencyDialog currency={host.dialog.currency} all={all} cache={cache} onClose={host.close} />}
      {host.dialog?.kind === 'toggle' && <ToggleCurrencyDialog currency={host.dialog.currency} action={host.dialog.action} cache={cache} onClose={host.close} />}
    </ListPage>
  );
}

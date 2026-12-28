import type { Currency } from '@mdm/contracts';
import { PageHeader } from '@suite/header';
import {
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
import { useState } from 'react';
import { currencyQueries } from '../../../application/currency-queries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { SERVICE_CATALOG_STATE_TEXTS as STATE } from '../service-catalogs/texts.ts';
import { CURRENCY_TEXTS as T } from './texts.ts';

function CurrencyTable({ items }: { readonly items: readonly Currency[] }) {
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
    />
  );
}

/** «Monedas» (D-068): el catálogo ISO 4217 del que cada país toma las suyas. Se consulta; su mantenimiento es de una entrega posterior (G-729). */
export function CurrenciesPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const catalog = useQuery(currencyQueries.all(useMdmGateway()));
  const [text, setText] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const all = catalog.data?.items ?? [];
  const items = all.filter((item) => (showInactive || item.isActive) && matchesLocalSearch(text, { ...item, extra: [item.numericCode] }));
  return (
    <ListPage
      header={<PageHeader title={T.title} help={MDM_PAGE_HELP.currencies} />}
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
        <CurrencyTable items={items} />
      )}
    </ListPage>
  );
}

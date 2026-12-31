import type { CountrySettings, Currency } from '@mdm/contracts';
import { PageHeader } from '@suite/header';
import {
  CollectionView,
  ListPage,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  SkeletonRows,
  TABLE_STYLES,
  intlLocale,
  useCollectionViewPreference,
  useDocumentTitle,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { countrySettingsQueries } from '../../../application/country-settings-queries.ts';
import { useIsClientTenant } from '../../../application/platform-data.ts';
import { currencyQueries } from '../../../application/currency-queries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { countryName } from '../../../domain/country-names.ts';
import { settingsSample } from '../../../domain/country-settings-form.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { CountrySettingsSheet } from './CountrySettingsSheet.tsx';
import { COUNTRY_SETTINGS_TEXTS as T } from './texts.ts';

interface CountryRow {
  readonly code: string;
  readonly name: string;
  readonly extra: readonly string[];
  readonly settings: CountrySettings;
}

const rowOf = (settings: CountrySettings): CountryRow => ({
  code: settings.countryCode,
  name: countryName(settings.countryCode, intlLocale()),
  extra: [...settings.currencyCodes, ...settings.timeZones],
  settings,
});

/** El primero, que es el principal, y cuántos más hay. */
const summaryOf = ([first = '', ...others]: readonly string[]): string => T.andMore(first, others.length);

function CountrySettingsTable({ rows, currencies, onOpen }: { readonly rows: readonly CountryRow[]; readonly currencies: readonly Currency[]; readonly onOpen: ((row: CountryRow) => void) | null }) {
  const session = useMdmSession();
  const [now] = useState(() => new Date());
  const sampleOf = ({ settings }: CountryRow): string => {
    const { date, money } = settingsSample(settings, currencies.find((item) => item.code === settings.currencyCodes[0])?.minorUnits ?? 2, now);
    return `${date} · ${money}`;
  };
  const columns: ReadonlyArray<CollectionColumn<CountryRow>> = [
    {
      id: 'code',
      label: T.code,
      required: true,
      cellClassName: 'py-2 whitespace-nowrap',
      render: (row) =>
        onOpen === null ? (
          row.code
        ) : (
          <button type="button" aria-haspopup="dialog" aria-label={`${row.code}, ${row.name}`} data-country-settings={row.code} onClick={() => onOpen(row)} className={TABLE_STYLES.codeButton}>
            {row.code}
          </button>
        ),
    },
    { id: 'country', label: T.country, primary: true, render: (row) => row.name },
    { id: 'currencies', label: T.currencies, primary: true, cellClassName: 'whitespace-nowrap', render: ({ settings }) => settings.currencyCodes.join(', ') },
    { id: 'timeZone', label: T.timeZonesShort, primary: true, render: ({ settings }) => summaryOf(settings.timeZones) },
    { id: 'measurementSystem', label: T.measurementSystem, render: ({ settings }) => T.systems[settings.measurementSystem] },
    { id: 'weekStart', label: T.weekStart, render: ({ settings }) => T.weekStarts[settings.weekStart] },
    { id: 'sample', label: T.sample, cellClassName: 'whitespace-nowrap', render: sampleOf },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.configuracion-regional', session.userId), columns, defaultHidden: ['weekStart'] });
  return (
    <CollectionView
      label={T.caption(rows.length)}
      rows={rows}
      rowKey={(row) => row.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{T.count(rows.length)}</ResultCount>}
      rowClassName={TABLE_STYLES.rowOneLine}
    />
  );
}

/**
 * «Configuración regional» por país (API-MDM-006, D-070): la moneda, la hora, el formato y las medidas que se proponen a quien opera en
 * cada país. No es Geografía: un país aquí es solo su código ISO. Se lee con `regional.read` y se cambia con `regional.approve` y
 * desde el tenant interno: es la misma para todos (D-069).
 */
export function CountrySettingsPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const catalog = useQuery(countrySettingsQueries.all(gateway));
  const currencies = useQuery(currencyQueries.all(gateway));
  const [text, setText] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<{ readonly current: CountrySettings | null }>(fallback, catalog.dataUpdatedAt);
  const all = (catalog.data?.items ?? []).map(rowOf);
  const rows = all.filter((row) => matchesLocalSearch(text, row));
  const failed = [catalog, currencies].find((query) => query.isError);
  const canApprove = session.can('regional.approve');
  const isClient = useIsClientTenant();
  const onOpen = (row: CountryRow): void =>
    host.open({ current: row.settings }, () => document.querySelector<HTMLElement>(`[data-country-settings="${row.code}"]`));

  return (
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.countrySettings}
          titleRef={heading}
          actions={
            <SectionToolbar
              action={
                canApprove
                  ? { kind: 'available', label: T.add, onSelect: (trigger) => host.open({ current: null }, () => (trigger.isConnected ? trigger : null)) }
                  : { kind: 'blocked', label: T.add, reason: isClient ? T.onlyPlatform : T.onlyApprover }
              }
            />
          }
        />
      }
      search={
        <ListSearchBar label={LOCAL_SEARCH_TEXTS.label} value={text} onSearch={setText} recentKey="mdm.recientes.configuracion-regional" matches={(typed) => localSearchMatches(typed, all, setText, 'schedule')} />
      }
    >
      <div className="h-1">{(catalog.isFetching || currencies.isFetching) && <LoadingBar subject={T.loading} />}</div>
      {failed !== undefined ? (
        <LoadError subject={T.loading} error={failed.error} onRetry={() => void failed.refetch()} />
      ) : catalog.data === undefined || currencies.data === undefined ? (
        <SkeletonRows count={5} rowClassName="h-12 w-full" />
      ) : rows.length === 0 ? (
        <LocalCatalogEmpty text={text} total={all.length} none={T.noneAtAll} noneAtAll={T.noneAtAll} hint={T.hint} />
      ) : (
        <CountrySettingsTable rows={rows} currencies={currencies.data.items} onOpen={canApprove ? onOpen : null} />
      )}
      {host.dialog !== null && currencies.data !== undefined && (
        <CountrySettingsSheet current={host.dialog.current} declared={all.map(({ code }) => code)} currencies={currencies.data.items} onClose={host.close} />
      )}
    </ListPage>
  );
}

import type { Source } from '@mdm/contracts';
import {
  ActionMenu,
  CollectionView,
  ListPage,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  SkeletonRows,
  formatCivilDate,
  useCollectionViewPreference,
  useDocumentTitle,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoCatalogQueries, useSourceCache, type GeoCatalogCache } from '../../../application/geo-catalog-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { localSearchMatches, matchesLocalSearch, type LocalSearchItem } from '../../common/local-search.ts';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { MDM_TITLE_SUFFIX, geoSourcePath } from '../../mdm-roots.ts';
import { LicenseLink, RedistributionTag } from './CatalogTags.tsx';
import { NewSourceDialog, SourceLicenseDialog } from './SourceDialogs.tsx';
import { SOURCE_COLUMNS as C, SOURCE_TEXTS as T } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** El diálogo abierto de la pantalla o de la ficha: uno a la vez. */
export type SourceDialogState = { readonly kind: 'create' } | { readonly kind: 'license'; readonly source: Source };

function menuSelector(code: string): string {
  return `[data-source-menu="${code}"] button[aria-haspopup="menu"]`;
}

type OnLicense = ((source: Source) => void) | null;

function RowMenu({ source, onLicense }: { readonly source: Source; readonly onLicense: OnLicense }) {
  if (onLicense === null) return null;
  return (
    <div data-source-menu={source.code}>
      <ActionMenu scrollable label={T.moreActions(source.code)} items={[{ id: 'license', label: T.changeLicense, onSelect: () => onLicense(source) }]} />
    </div>
  );
}

function CodeLink({ source }: { readonly source: Source }) {
  return (
    <Link to={geoSourcePath(source.code)} translate="no" className="text-body-medium-emphasized text-primary underline underline-offset-4">
      {source.code}
    </Link>
  );
}

function confirmedText(source: Source): string {
  return source.confirmedOn === null ? T.notConfirmed : formatCivilDate(source.confirmedOn);
}

/** Lista de P-GEO-15 sobre `CollectionView` (G-1578); en `medium` se ven por omisión código, autoridad y redistribución. */
function SourcesTable({ items, full, onLicense, summary }: { readonly items: readonly Source[]; readonly full: boolean; readonly onLicense: OnLicense; readonly summary: string }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<Source>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (source) => <CodeLink source={source} /> },
    { id: 'authority', label: C.authority, primary: true, render: (source) => source.authority },
    { id: 'license', label: C.license, render: (source) => <LicenseLink name={source.licenseName} url={source.licenseUrl} /> },
    { id: 'redistribution', label: C.redistribution, primary: true, render: (source) => <RedistributionTag value={source.redistribution} /> },
    { id: 'confirmedOn', label: C.confirmedOn, cellClassName: 'tabular-nums', render: confirmedText },
    { id: 'evidence', label: C.evidence, cellClassName: 'break-words', render: (source) => source.evidenceRef ?? T.noEvidence },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.geo-fuentes', session.userId),
    columns,
    defaultHidden: full ? [] : ['license', 'confirmedOn', 'evidence'],
  });
  return (
    <CollectionView
      label={T.caption(items.length)}
      rows={items}
      rowKey={(source) => source.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={onLicense === null ? undefined : { label: T.rowActions, render: (source) => <RowMenu source={source} onLicense={onLicense} /> }}
    />
  );
}

/** Tarjetas de P-GEO-15 en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function SourceCards({ items, onLicense }: { readonly items: readonly Source[]; readonly onLicense: OnLicense }) {
  return (
    <ul aria-label={T.title} className="flex flex-col gap-2">
      {items.map((source) => (
        <li key={source.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="break-all">
              <CodeLink source={source} />
            </span>
            <span className="text-body-medium break-words">{source.authority}</span>
            <dl className="flex flex-col text-body-medium">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.license}</dt>
                <dd className="break-words">
                  <LicenseLink name={source.licenseName} url={source.licenseUrl} />
                </dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.confirmedOn}</dt>
                <dd>{confirmedText(source)}</dd>
              </div>
            </dl>
            <span>
              <RedistributionTag value={source.redistribution} />
            </span>
          </div>
          <RowMenu source={source} onLicense={onLicense} />
        </li>
      ))}
    </ul>
  );
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
function ResultsSkeleton() {
  return <SkeletonRows count={3} rowClassName="h-12 w-full" />;
}

/** Lo que la barra busca de una fuente: código, autoridad y licencia. */
function searchItemOf(source: Source): LocalSearchItem {
  return { code: source.code, name: source.authority, extra: [source.licenseName] };
}

interface ContentProps {
  readonly all: readonly Source[] | undefined;
  readonly items: readonly Source[];
  readonly text: string;
  readonly sizeClass: WindowSizeClass;
  readonly onLicense: OnLicense;
}

function CatalogContent({ all, items, text, sizeClass, onLicense }: ContentProps) {
  if (all === undefined) return <ResultsSkeleton />;
  if (items.length === 0) return <LocalCatalogEmpty text={text} total={all.length} none={T.noneAtAll} noneAtAll={T.noneAtAll} />;
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.count(items.length);
  if (sizeClass !== 'compact') return <SourcesTable items={items} full={sizeClass !== 'medium'} onLicense={onLicense} summary={summary} />;
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <SourceCards items={items} onLicense={onLicense} />
    </div>
  );
}

interface DialogProps {
  readonly dialog: SourceDialogState;
  readonly takenCodes: readonly string[];
  readonly cache: GeoCatalogCache<Source>;
  readonly onClose: () => void;
}

/** El diálogo de una fuente: alta o cambio de licencia. Lo comparten la lista y la ficha. */
export function SourceDialogs({ dialog, takenCodes, cache, onClose }: DialogProps) {
  return dialog.kind === 'create' ? <NewSourceDialog takenCodes={takenCodes} cache={cache} onClose={onClose} /> : <SourceLicenseDialog source={dialog.source} cache={cache} onClose={onClose} />;
}

/**
 * P-GEO-15 «Fuentes y licencias» (UX-MDM-002 §5.14, API-MDM-003 SL-01 a SL-04): las fuentes con su licencia. Quien tiene
 * `geo.approve` registra fuentes y cambia su licencia; el resto consulta. Sin desactivar ni borrar: el contrato no lo
 * prevé. El servidor decide igualmente (`403`).
 */
export function SourcesPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const sizeClass = useWindowSizeClass();
  const cache = useSourceCache();
  const catalog = useQuery(geoCatalogQueries.sources(gateway, session.role));
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<SourceDialogState>(fallback, catalog.dataUpdatedAt);
  const canMaintain = session.can('geography.approve');
  const all = catalog.data?.items;
  const [text, setText] = useState('');
  const items = (all ?? []).filter((source) => matchesLocalSearch(text, searchItemOf(source)));

  const onLicense: OnLicense = canMaintain ? (source) => host.open({ kind: 'license', source }, () => document.querySelector<HTMLElement>(menuSelector(source.code))) : null;

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.geoSources}
          titleRef={heading}
          actions={
            canMaintain ? (
              <SectionToolbar action={{ kind: 'available', label: T.newSource, onSelect: (trigger) => host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null)) }} />
            ) : undefined
          }
        />
      }
      search={
        <ListSearchBar
          label={T.search}
          value={text}
          onSearch={setText}
          recentKey="mdm.recientes.fuentes"
          matches={(typed) => localSearchMatches(typed, (all ?? []).map(searchItemOf), setText, 'storage')}
        />
      }
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={T.loading} />}</div>
      {catalog.isError ? <LoadError subject={T.loading} error={catalog.error} onRetry={() => void catalog.refetch()} /> : <CatalogContent all={all} items={items} text={text} sizeClass={sizeClass} onLicense={onLicense} />}
      {host.dialog !== null && <SourceDialogs dialog={host.dialog} takenCodes={(all ?? []).map((source) => source.code)} cache={cache} onClose={host.close} />}
    </ListPage>
  );
}

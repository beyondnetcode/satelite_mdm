import type { CodeScheme } from '@mdm/contracts';
import {
  ActionMenu,
  ChoiceChip,
  CollectionView,
  ListPage,
  ListSearchBar,
  LoadError,
  LoadingBar,
  ResultCount,
  SkeletonRows,
  Switch,
  useCollectionViewPreference,
  useDocumentTitle,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoCatalogQueries, useCodeSchemeCache, type GeoCatalogCache } from '../../../application/geo-catalog-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { MDM_TITLE_SUFFIX, codeSchemePath } from '../../mdm-roots.ts';
import { CodeSchemeStatusTag } from './CatalogTags.tsx';
import { CodeSchemeDialog } from './CodeSchemeDialog.tsx';
import { ToggleCodeSchemeDialog } from './ToggleCodeSchemeDialog.tsx';
import { CODE_SCHEME_COLUMNS as C, CODE_SCHEME_TEXTS as T, placeTypesText } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** El diálogo abierto de la pantalla o de la ficha: uno a la vez. */
export type CodeSchemeDialogState =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly scheme: CodeScheme }
  | { readonly kind: 'toggle'; readonly scheme: CodeScheme; readonly action: 'deactivate' | 'activate' };

type RowCommand = 'edit' | 'deactivate' | 'activate';

/** Filtro de país: todos, solo los globales o un país. */
const ALL = '';
const GLOBAL = '__global';

function menuSelector(code: string): string {
  return `[data-code-scheme-menu="${code}"] button[aria-haspopup="menu"]`;
}

interface RowProps {
  /** `null` si la persona solo consulta: sin menú por fila. */
  readonly onCommand: ((command: RowCommand, scheme: CodeScheme) => void) | null;
  readonly countryOf: (scheme: CodeScheme) => string;
}

function RowMenu({ scheme, onCommand }: { readonly scheme: CodeScheme } & Pick<RowProps, 'onCommand'>) {
  if (onCommand === null) return null;
  const items: MenuItem[] = [
    { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', scheme) },
    scheme.isActive
      ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', scheme) }
      : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', scheme) },
  ];
  return (
    <div data-code-scheme-menu={scheme.code}>
      <ActionMenu scrollable label={T.moreActions(scheme.code)} items={items} />
    </div>
  );
}

function CodeLink({ scheme }: { readonly scheme: CodeScheme }) {
  return (
    <Link to={codeSchemePath(scheme.code)} translate="no" className="text-body-medium-emphasized text-primary underline underline-offset-4">
      {scheme.code}
    </Link>
  );
}

/** Lista de P-GEO-14 sobre `CollectionView` (G-1578); en `medium` se ven por omisión código, nombre y estado. */
function CodeSchemesTable({ items, full, onCommand, countryOf, summary }: { readonly items: readonly CodeScheme[]; readonly full: boolean; readonly summary: string } & RowProps) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<CodeScheme>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (scheme) => <CodeLink scheme={scheme} /> },
    {
      id: 'name',
      label: C.name,
      primary: true,
      render: (scheme) => (
        <>
          {scheme.name}
          <span className="block text-body-small text-on-surface-variant">{scheme.authority}</span>
        </>
      ),
    },
    { id: 'appliesTo', label: C.appliesTo, primary: true, render: (scheme) => placeTypesText(scheme.appliesTo) },
    { id: 'country', label: C.country, render: countryOf },
    {
      id: 'format',
      label: C.format,
      render: (scheme) => (
        <>
          <code translate="no" className="break-all">
            {scheme.valuePattern}
          </code>
          <span className="block text-body-small text-on-surface-variant">{T.upTo(scheme.maxLength)}</span>
        </>
      ),
    },
    { id: 'canonical', label: C.canonical, render: (scheme) => (scheme.isCanonical ? T.yes : T.no) },
    { id: 'codeCount', label: C.codeCount, cellClassName: 'tabular-nums', render: (scheme) => scheme.codeCount },
    { id: 'status', label: C.status, primary: true, render: (scheme) => <CodeSchemeStatusTag isActive={scheme.isActive} /> },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.geo-esquemas', session.userId),
    columns,
    defaultHidden: full ? [] : ['appliesTo', 'country', 'format', 'canonical', 'codeCount'],
  });
  return (
    <CollectionView
      label={T.caption(items.length)}
      rows={items}
      rowKey={(scheme) => scheme.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={onCommand === null ? undefined : { label: T.rowActions, render: (scheme) => <RowMenu scheme={scheme} onCommand={onCommand} /> }}
    />
  );
}

/** Tarjetas de P-GEO-14 en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function CodeSchemeCards({ items, onCommand, countryOf }: { readonly items: readonly CodeScheme[] } & RowProps) {
  return (
    <ul aria-label={T.title} className="flex flex-col gap-2">
      {items.map((scheme) => (
        <li key={scheme.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">{scheme.name}</span>
            <span className="break-all">
              <CodeLink scheme={scheme} />
            </span>
            <dl className="flex flex-col text-body-medium">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.appliesTo}</dt>
                <dd>{placeTypesText(scheme.appliesTo)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.country}</dt>
                <dd>{countryOf(scheme)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.codeCount}</dt>
                <dd className="tabular-nums">{scheme.codeCount}</dd>
              </div>
            </dl>
            <span>
              <CodeSchemeStatusTag isActive={scheme.isActive} />
            </span>
          </div>
          <RowMenu scheme={scheme} onCommand={onCommand} />
        </li>
      ))}
    </ul>
  );
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
function ResultsSkeleton() {
  return <SkeletonRows count={3} rowClassName="h-12 w-full" />;
}

interface ContentProps extends RowProps {
  readonly loaded: boolean;
  readonly all: readonly CodeScheme[];
  readonly items: readonly CodeScheme[];
  /** Texto aplicado en la barra: distingue «sin resultados» del catálogo vacío. */
  readonly text: string;
  readonly sizeClass: WindowSizeClass;
}

/** Exactamente uno de cargando, vacío o la lista (tabla o tarjetas según el tamaño). */
function CatalogContent({ loaded, all, items, text, sizeClass, onCommand, countryOf }: ContentProps) {
  if (!loaded) return <ResultsSkeleton />;
  if (items.length === 0) return <LocalCatalogEmpty text={text} total={all.length} none={T.none} noneAtAll={T.noneAtAll} />;
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.count(items.length);
  if (sizeClass !== 'compact') return <CodeSchemesTable items={items} full={sizeClass !== 'medium'} onCommand={onCommand} countryOf={countryOf} summary={summary} />;
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <CodeSchemeCards items={items} onCommand={onCommand} countryOf={countryOf} />
    </div>
  );
}

interface DialogProps {
  readonly dialog: CodeSchemeDialogState;
  readonly takenCodes: readonly string[];
  readonly cache: GeoCatalogCache<CodeScheme>;
  readonly onClose: () => void;
}

/** El diálogo de un esquema: alta, edición o cambio de estado. Lo comparten la lista y la ficha. */
export function CodeSchemeDialogs({ dialog, takenCodes, cache, onClose }: DialogProps) {
  switch (dialog.kind) {
    case 'create':
      return <CodeSchemeDialog scheme={null} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'edit':
      return <CodeSchemeDialog scheme={dialog.scheme} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'toggle':
      return <ToggleCodeSchemeDialog scheme={dialog.scheme} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

function matchesCountry(scheme: CodeScheme, filter: string): boolean {
  if (filter === ALL) return true;
  return filter === GLOBAL ? scheme.countryCode === null : scheme.countryCode === filter;
}

/**
 * P-GEO-14 «Esquemas de código» (UX-MDM-002 §5.13, API-MDM-003 SC-01 a SC-06): los esquemas con su país, a qué aplican y
 * su formato; por defecto solo los activos, con «Mostrar inactivos» y filtro por país. Quien tiene `geo.approve` da de
 * alta, edita, desactiva y reactiva; el resto consulta, sin botones ni menús. El servidor decide igualmente (`403`).
 */
export function CodeSchemesPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const sizeClass = useWindowSizeClass();
  const cache = useCodeSchemeCache();
  const countryNameOf = useCountryName();
  const catalog = useQuery(geoCatalogQueries.codeSchemeCatalog(gateway, session.role));
  const [showInactive, setShowInactive] = useState(false);
  const [country, setCountry] = useState(ALL);
  const [text, setText] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const all = catalog.data?.items ?? [];
  const host = useDialogHost<CodeSchemeDialogState>(fallback, catalog.dataUpdatedAt);
  const canMaintain = session.can('geography.approve');
  const countryOf = (scheme: CodeScheme) => (scheme.countryCode === null ? T.global : countryNameOf(scheme.countryCode));
  const countryCodes = [...new Set(all.flatMap((scheme) => (scheme.countryCode === null ? [] : [scheme.countryCode])))];
  const countries = [
    ...(all.some((scheme) => scheme.countryCode === null) ? [{ id: GLOBAL, name: T.globalOnly }] : []),
    ...countryCodes.map((code) => ({ id: code, name: countryNameOf(code) })).toSorted((a, b) => a.name.localeCompare(b.name, 'es')),
  ];
  const items = all.filter((scheme) => (showInactive || scheme.isActive) && matchesCountry(scheme, country) && matchesLocalSearch(text, scheme));

  const onCommand = canMaintain
    ? (command: RowCommand, scheme: CodeScheme) => {
        const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(scheme.code));
        host.open(command === 'edit' ? { kind: 'edit', scheme } : { kind: 'toggle', scheme, action: command }, returnFocus);
      }
    : null;

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.codeSchemes}
          titleRef={heading}
          actions={
            canMaintain ? (
              <SectionToolbar action={{ kind: 'available', label: T.newScheme, onSelect: (trigger) => host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null)) }} />
            ) : undefined
          }
        />
      }
      search={
        <ListSearchBar
          label={LOCAL_SEARCH_TEXTS.label}
          value={text}
          onSearch={setText}
          recentKey="mdm.recientes.esquemas-de-codigo"
          matches={(typed) => localSearchMatches(typed, all, setText, 'view_column')}
        />
      }
      filters={
        <>
          {countries.length > 1 && (
            <ChoiceChip
              label={T.filterCountry}
              options={countries}
              value={country === ALL ? null : country}
              anyText={T.allCountries}
              onChange={(value) => setCountry(value ?? ALL)}
            />
          )}
          <Switch label={T.showInactive} description={T.showInactiveHelp} active={showInactive} onChange={setShowInactive} />
        </>
      }
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={T.loading} />}</div>
      {catalog.isError ? (
        <LoadError subject={T.loading} error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : (
        <CatalogContent loaded={catalog.data !== undefined} all={all} items={items} text={text} sizeClass={sizeClass} onCommand={onCommand} countryOf={countryOf} />
      )}
      {host.dialog !== null && <CodeSchemeDialogs dialog={host.dialog} takenCodes={all.map((scheme) => scheme.code)} cache={cache} onClose={host.close} />}
    </ListPage>
  );
}

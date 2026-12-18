import type { IdentifierScheme } from '@mdm/contracts';
import {
  ActionMenu,
  ChoiceChip,
  CollectionView,
  DetailsSheet,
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
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import type { WindowSizeClass } from '@sil/ui-tokens';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useIdentifierSchemeCache, type IdentifierSchemeCache } from '../../../application/identifier-scheme-writes.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { schemeFormatSummary } from '../../common/field-messages.ts';
import { SectionToolbar } from '../../common/SectionToolbar.tsx';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { IdentifierSchemeDialog } from './IdentifierSchemeDialog.tsx';
import { IdentifierSchemeStatusTag } from './IdentifierSchemeStatusTag.tsx';
import { ToggleIdentifierSchemeDialog } from './ToggleIdentifierSchemeDialog.tsx';
import { IDENTIFIER_SCHEME_COLUMNS as C, IDENTIFIER_SCHEME_TEXTS as T, schemePartyTypesText } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** El diálogo abierto de la pantalla: uno a la vez. */
type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly scheme: IdentifierScheme }
  | { readonly kind: 'view'; readonly scheme: IdentifierScheme }
  | { readonly kind: 'toggle'; readonly scheme: IdentifierScheme; readonly action: 'deactivate' | 'activate' };

type RowCommand = 'edit' | 'deactivate' | 'activate';

/** Selector del botón del menú de una fila: el foco vuelve a él al cerrar un diálogo. */
function menuSelector(code: string): string {
  return `[data-identifier-scheme-menu="${code}"] button[aria-haspopup="menu"]`;
}

function codeSelector(code: string): string {
  return `[data-identifier-scheme-code="${code}"]`;
}

interface RowProps {
  /** `null` si la persona solo consulta: sin menú por fila. */
  readonly onCommand: ((command: RowCommand, scheme: IdentifierScheme) => void) | null;
  readonly countryNameOf: (code: string) => string;
  /** El código de la fila abre su hoja: editar para quien puede mantener, ver (solo lectura) para quien no. */
  readonly onOpen: (scheme: IdentifierScheme) => void;
}

/** Código de la fila como enlace a su hoja (patrón de la suite: el código abre la ficha o la hoja del elemento). */
function CodeButton({ scheme, onOpen }: { readonly scheme: IdentifierScheme; readonly onOpen: (scheme: IdentifierScheme) => void }) {
  return (
    <button type="button" aria-haspopup="dialog" data-identifier-scheme-code={scheme.code} onClick={() => onOpen(scheme)} className={TABLE_STYLES.codeButton}>
      {scheme.code}
    </button>
  );
}

function RowMenu({ scheme, onCommand }: { readonly scheme: IdentifierScheme } & Pick<RowProps, 'onCommand'>) {
  if (onCommand === null) return null;
  const items: MenuItem[] = [
    { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', scheme) },
    scheme.isActive
      ? { id: 'deactivate', label: T.deactivate, onSelect: () => onCommand('deactivate', scheme) }
      : { id: 'activate', label: T.activate, onSelect: () => onCommand('activate', scheme) },
  ];
  return (
    <div data-identifier-scheme-menu={scheme.code}>
      <ActionMenu scrollable label={T.moreActions(scheme.name)} items={items} />
    </div>
  );
}

/**
 * Lista de P-MDM-06 sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. En
 * `medium` se ven por omisión código, nombre y estado.
 */
function IdentifierSchemesTable({
  items,
  full,
  onCommand,
  countryNameOf,
  onOpen,
  summary,
}: { readonly items: readonly IdentifierScheme[]; readonly full: boolean; readonly summary: string } & RowProps) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<IdentifierScheme>> = [
    { id: 'country', label: C.country, primary: true, render: (scheme) => countryNameOf(scheme.countryCode) },
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (scheme) => <CodeButton scheme={scheme} onOpen={onOpen} /> },
    {
      id: 'name',
      label: C.name,
      primary: true,
      render: (scheme) => (
        <>
          {scheme.name}
          {scheme.issuingAuthority !== null && <span className="block text-body-small text-on-surface-variant">{scheme.issuingAuthority}</span>}
        </>
      ),
    },
    { id: 'format', label: C.format, render: schemeFormatSummary },
    { id: 'partyTypes', label: C.partyTypes, render: (scheme) => schemePartyTypesText(scheme.allowedPartyTypes) },
    { id: 'fiscal', label: C.fiscal, render: (scheme) => (scheme.isFiscal ? T.yes : T.no) },
    { id: 'status', label: C.status, primary: true, render: (scheme) => <IdentifierSchemeStatusTag isActive={scheme.isActive} /> },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.esquemas-identificador', session.userId),
    columns,
    defaultHidden: full ? [] : ['country', 'format', 'partyTypes', 'fiscal'],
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

/** Tarjetas de P-MDM-06 en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function IdentifierSchemeCards({ items, onCommand, countryNameOf, onOpen }: { readonly items: readonly IdentifierScheme[] } & RowProps) {
  return (
    <ul aria-label={T.title} className="flex flex-col gap-2">
      {items.map((scheme) => (
        <li key={scheme.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">{scheme.name}</span>
            <span className="break-all">
              <CodeButton scheme={scheme} onOpen={onOpen} />
            </span>
            <dl className="flex flex-col text-body-medium">
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.country}</dt>
                <dd>{countryNameOf(scheme.countryCode)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.format}</dt>
                <dd>{schemeFormatSummary(scheme)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.partyTypes}</dt>
                <dd>{schemePartyTypesText(scheme.allowedPartyTypes)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-on-surface-variant">{C.fiscal}</dt>
                <dd>{scheme.isFiscal ? T.yes : T.no}</dd>
              </div>
            </dl>
            <span>
              <IdentifierSchemeStatusTag isActive={scheme.isActive} />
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
  readonly all: readonly IdentifierScheme[];
  readonly items: readonly IdentifierScheme[];
  /** Texto aplicado en la barra: distingue «sin resultados» del catálogo vacío. */
  readonly text: string;
  readonly sizeClass: WindowSizeClass;
}

/** Exactamente uno de cargando, vacío o la lista (tabla o tarjetas según el tamaño). */
function CatalogContent({ loaded, all, items, text, sizeClass, onCommand, countryNameOf, onOpen }: ContentProps) {
  if (!loaded) return <ResultsSkeleton />;
  if (items.length === 0) return <LocalCatalogEmpty text={text} total={all.length} none={T.none} noneAtAll={T.noneAtAll} />;
  // El contador va en la barra de resultados de la tabla o, en `compact`, encima de las tarjetas (UI-SUITE-001 §4.2).
  const summary = T.count(items.length);
  if (sizeClass !== 'compact') {
    return <IdentifierSchemesTable items={items} full={sizeClass !== 'medium'} onCommand={onCommand} countryNameOf={countryNameOf} onOpen={onOpen} summary={summary} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      <IdentifierSchemeCards items={items} onCommand={onCommand} countryNameOf={countryNameOf} onOpen={onOpen} />
    </div>
  );
}

interface DetailsProps {
  readonly scheme: IdentifierScheme;
  readonly countryNameOf: (code: string) => string;
  readonly onClose: () => void;
}

/** «Ver» de quien no edita: los datos de la fila y del formulario en una hoja de detalles de solo lectura (`DetailsSheet`). */
function IdentifierSchemeDetails({ scheme, countryNameOf, onClose }: DetailsProps) {
  const items = [
    { label: C.country, value: countryNameOf(scheme.countryCode) },
    { label: C.code, value: scheme.code },
    { label: C.name, value: scheme.name },
    { label: C.issuingAuthority, value: scheme.issuingAuthority ?? T.noData },
    { label: C.format, value: schemeFormatSummary(scheme) },
    { label: C.length, value: T.lengthOnly(scheme.minLength, scheme.maxLength) },
    { label: C.pattern, value: scheme.pattern ?? T.noData },
    { label: C.example, value: scheme.example ?? T.noData },
    { label: C.icd, value: scheme.iso6523Icd ?? T.noData },
    { label: C.partyTypes, value: schemePartyTypesText(scheme.allowedPartyTypes) },
    { label: C.fiscal, value: scheme.isFiscal ? T.yes : T.no },
    { label: C.status, value: scheme.isActive ? T.active : T.inactive },
  ];
  return <DetailsSheet title={T.viewTitle(scheme.name)} items={items} onClose={onClose} />;
}

interface DialogProps {
  readonly dialog: OpenDialog;
  readonly takenCodes: readonly string[];
  readonly cache: IdentifierSchemeCache;
  readonly countryNameOf: (code: string) => string;
  readonly onClose: () => void;
}

function Dialog({ dialog, takenCodes, cache, countryNameOf, onClose }: DialogProps) {
  switch (dialog.kind) {
    case 'create':
      return <IdentifierSchemeDialog scheme={null} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'edit':
      return <IdentifierSchemeDialog scheme={dialog.scheme} takenCodes={takenCodes} cache={cache} onClose={onClose} />;
    case 'view':
      return <IdentifierSchemeDetails scheme={dialog.scheme} countryNameOf={countryNameOf} onClose={onClose} />;
    case 'toggle':
      return <ToggleIdentifierSchemeDialog scheme={dialog.scheme} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

/**
 * P-MDM-06 «Tipos de documento» (C-01, C-14 a C-17, API-MDM-002 §3.8; patrón de P-MDM-05): los esquemas de
 * identificador con su país y su formato; por defecto solo los activos, con «Mostrar inactivos» y filtro por país.
 * Quien administra (analista y responsable, SUPUESTO) da de alta, edita, desactiva y reactiva; el resto consulta, sin
 * botones ni menús. El servidor decide igualmente (`403`).
 */
export function IdentifierSchemesPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const sizeClass = useWindowSizeClass();
  const cache = useIdentifierSchemeCache();
  const countryNameOf = useCountryName();
  const catalog = useQuery(mdmQueries.identifierSchemeCatalog(gateway));
  const [showInactive, setShowInactive] = useState(false);
  const [country, setCountry] = useState<string | null>(null);
  const [text, setText] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const all = catalog.data?.items ?? [];
  const host = useDialogHost<OpenDialog>(fallback, catalog.dataUpdatedAt);
  const canMaintain = session.can('identifierScheme.maintain');
  const countries = [...new Set(all.map((scheme) => scheme.countryCode))]
    .map((code) => ({ id: code, name: countryNameOf(code) }))
    .toSorted((a, b) => a.name.localeCompare(b.name, 'es'));
  const items = all.filter((scheme) => (showInactive || scheme.isActive) && (country === null || scheme.countryCode === country) && matchesLocalSearch(text, scheme));

  const onCommand = canMaintain
    ? (command: RowCommand, scheme: IdentifierScheme) => {
        const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(scheme.code));
        host.open(command === 'edit' ? { kind: 'edit', scheme } : { kind: 'toggle', scheme, action: command }, returnFocus);
      }
    : null;

  // El código abre la hoja de la fila: la de edición para quien mantiene el catálogo y, para quien solo consulta, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen = (scheme: IdentifierScheme): void => {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(codeSelector(scheme.code));
    host.open(canMaintain ? { kind: 'edit', scheme } : { kind: 'view', scheme }, returnFocus);
  };

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={T.title}
          help={MDM_PAGE_HELP.identifierSchemes}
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
          recentKey="mdm.recientes.tipos-de-documento"
          matches={(typed) => localSearchMatches(typed, all, setText, 'description')}
        />
      }
      filters={
        <>
          {countries.length > 1 && <ChoiceChip label={T.filterCountry} options={countries} value={country} anyText={T.allCountries} onChange={setCountry} />}
          <Switch label={T.showInactive} description={T.showInactiveHelp} active={showInactive} onChange={setShowInactive} />
        </>
      }
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={T.loading} />}</div>
      {catalog.isError ? (
        <LoadError subject={T.loading} error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : (
        <CatalogContent loaded={catalog.data !== undefined} all={all} items={items} text={text} sizeClass={sizeClass} onCommand={onCommand} countryNameOf={countryNameOf} onOpen={onOpen} />
      )}

      {host.dialog !== null && <Dialog dialog={host.dialog} takenCodes={all.map((scheme) => scheme.code)} cache={cache} countryNameOf={countryNameOf} onClose={host.close} />}
    </ListPage>
  );
}

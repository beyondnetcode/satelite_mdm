import type { CountrySummary } from '@mdm/contracts';
import {
  ActionMenu,
  Button,
  ChoiceChip,
  CollectionView,
  EmptyState,
  ListSearchBar,
  LoadError,
  ListPage,
  LoadingBar,
  ResultCount,
  Skeleton,
  Switch,
  TABLE_STYLES,
  useCollectionViewPreference,
  useDocumentTitle,
  useSnackbar,
  useWindowSizeClass,
  viewPreferenceKey,
  type ChoiceOption,
  type CollectionColumn,
  type MenuItem,
} from '@suite/ui';
import { PageHeader } from '@suite/header';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useIsClientTenant } from '../../../application/platform-data.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { taxCatalogQueries, useTaxCatalogCache, type TaxCatalogCache } from '../../../application/tax-catalog-queries.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import { isDetraction, isShownByDefault, isVerified, taxCatalogState, toggleOf, type TaxCatalogKind, type TaxCatalogRow, type TaxCatalogToggle } from '../../../domain/tax-catalog-form.ts';
import { AuditStamp } from '../../common/AuditStamp.tsx';
import { sortCountries } from '../../common/CountrySelect.tsx';
import { LocalCatalogEmpty } from '../../common/LocalCatalogEmpty.tsx';
import { LOCAL_SEARCH_TEXTS, localSearchMatches, matchesLocalSearch } from '../../common/local-search.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { MDM_TITLE_SUFFIX, SERVICES_PATH } from '../../mdm-roots.ts';
import { TaxCatalogDialog } from './TaxCatalogDialog.tsx';
import { ToggleTaxCatalogDialog } from './ToggleTaxCatalogDialog.tsx';
import { VerifyTaxCatalogDialog } from './VerifyTaxCatalogDialog.tsx';
import { TAX_CATALOG_COLUMNS as C, TAX_CATALOG_KIND_TEXTS, TAX_CATALOG_STATE_TEXTS as S, TAX_CATALOG_TEXTS as T, rateSummary } from './texts.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';

/** Países activos del chip «País», el del tenant primero; el aplicado siempre figura, aunque aún no hayan llegado. */
function countryOptionsOf(countries: readonly CountrySummary[], applied: string | null, first: string): readonly ChoiceOption[] {
  const options = sortCountries(countries, first)
    .filter((item) => item.status === 'Active')
    .map((item) => ({ id: item.alpha2, name: item.officialName }));
  return applied === null || options.some((option) => option.id === applied) ? options : [...options, { id: applied, name: applied }];
}

type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly row: TaxCatalogRow }
  | { readonly kind: 'verify'; readonly row: TaxCatalogRow }
  | { readonly kind: 'toggle'; readonly row: TaxCatalogRow; readonly action: TaxCatalogToggle };

type RowCommand = 'edit' | 'verify' | TaxCatalogToggle;

const toggleLabel = (): Readonly<Record<TaxCatalogToggle, string>> => ({ activate: T.activate, reactivate: T.reactivate, deactivate: T.deactivate });

function menuSelector(code: string): string {
  return `[data-tax-catalog-menu="${code}"] button[aria-haspopup="menu"]`;
}

/** El estado y, si alguien lo contrastó con la fuente oficial, cuándo y quién (G-807). */
function TaxCatalogStatus({ row }: { readonly row: TaxCatalogRow }) {
  return (
    <>
      <TaxCatalogStateTags row={row} />
      {row.verifiedAt !== null && (
        <span className="block text-body-small text-on-surface-variant">
          {S.verified} <AuditStamp at={row.verifiedAt} by={row.verifiedBy} />
        </span>
      )}
    </>
  );
}

/** Con icono y texto: activo (con «Sin verificar» si es de la carga inicial y nadie lo contrastó), sin activar o inactivo. */
function TaxCatalogStateTags({ row }: { readonly row: TaxCatalogRow }) {
  const view = taxCatalogState(row);
  switch (view.kind) {
    case 'active':
      return (
        <span className="inline-flex flex-wrap items-center gap-1">
          <StatusTag tone="ready" icon="check_circle" text={S.active} />
          {view.unverified && <StatusTag tone="attention" icon="hourglass_top" text={S.unverified} />}
        </span>
      );
    case 'unactivated':
      return <StatusTag tone="quiet" icon="edit_note" text={S.unactivated} />;
    case 'inactive':
      return <StatusTag tone="quiet" icon="pause" text={S.inactive} />;
  }
}

/** Tasa de hoy y sus tramos, en texto (la tabla no se apoya en el color). */
function RateCell({ row }: { readonly row: TaxCatalogRow }) {
  if (!isDetraction(row)) return null;
  return (
    <>
      <span className="tabular-nums">{T.rateToday(row.ratePercent)}</span>
      {row.rates.length > 0 && (
        <span className="block text-body-small text-on-surface-variant">
          {T.rates(row.rates.length)}: {rateSummary(row.rates)}
        </span>
      )}
    </>
  );
}

function RowMenu({ row, onCommand }: { readonly row: TaxCatalogRow; readonly onCommand: (command: RowCommand, row: TaxCatalogRow) => void }) {
  const toggle = toggleOf(row);
  const items: MenuItem[] = [
    { id: 'edit', label: T.edit, onSelect: () => onCommand('edit', row) },
    ...(isVerified(row) ? [] : [{ id: 'verify', label: T.verify, onSelect: () => onCommand('verify', row) }]),
    { id: toggle, label: toggleLabel()[toggle], onSelect: () => onCommand(toggle, row) },
  ];
  return (
    <div data-tax-catalog-menu={row.code}>
      <ActionMenu scrollable label={T.moreActions(row.name)} items={items} />
    </div>
  );
}

interface ListProps {
  readonly kind: TaxCatalogKind;
  readonly rows: readonly TaxCatalogRow[];
  readonly onCommand: (command: RowCommand, row: TaxCatalogRow) => void;
  /** El código abre la hoja de edición y, al cerrar, el foco vuelve al código. */
  readonly onOpen: (row: TaxCatalogRow) => void;
}

/**
 * Código de la fila como enlace a su hoja de edición (patrón de la suite: el código abre la ficha o la hoja del
 * elemento). La pantalla solo la ve quien mantiene el catálogo, así que siempre abre la edición.
 */
function CodeButton({ row, onOpen }: { readonly row: TaxCatalogRow; readonly onOpen: ListProps['onOpen'] }) {
  return (
    <button type="button" aria-haspopup="dialog" data-tax-catalog-code={row.code} onClick={() => onOpen(row)} className={TABLE_STYLES.codeButton}>
      {row.code}
    </button>
  );
}

/** Lista desde `medium` sobre `CollectionView` (G-1578): código, nombre, código oficial, tasa de hoy (detracción) y estado. */
function TaxCatalogTable({ kind, rows, onCommand, onOpen, summary }: ListProps & { readonly summary: string }) {
  const session = useMdmSession();
  const title = TAX_CATALOG_KIND_TEXTS[kind].title;
  const columns: ReadonlyArray<CollectionColumn<(typeof rows)[number]>> = [
    { id: 'code', label: C.code, required: true, cellClassName: 'whitespace-nowrap', render: (row) => <CodeButton row={row} onOpen={onOpen} /> },
    { id: 'name', label: C.name, primary: true, render: (row) => row.name },
    { id: 'official', label: C.official, primary: true, cellClassName: 'tabular-nums', render: (row) => row.officialCode },
    ...(kind === 'detraction' ? [{ id: 'rate', label: C.rate, primary: true, render: (row: (typeof rows)[number]) => <RateCell row={row} /> }] : []),
    { id: 'status', label: C.status, primary: true, cellClassName: 'py-2', render: (row) => <TaxCatalogStatus row={row} /> },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey(`mdm.impuestos.${kind}`, session.userId), columns });
  return (
    <CollectionView
      label={T.caption(title, rows.length)}
      rows={rows}
      rowKey={(row) => row.code}
      columns={columns}
      preference={preference}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
      rowActions={{ label: T.rowActions, render: (row) => <RowMenu row={row} onCommand={onCommand} /> }}
    />
  );
}

/** `compact`: lista de tarjetas, sin tablas a 320 px (WCAG 1.4.10). */
function TaxCatalogCards({ kind, rows, onCommand, onOpen }: ListProps) {
  return (
    <ul aria-label={TAX_CATALOG_KIND_TEXTS[kind].title} className="flex flex-col gap-2">
      {rows.map((row) => (
        <li key={row.code} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">{row.name}</span>
            <span className="text-body-medium break-all">
              <CodeButton row={row} onOpen={onOpen} /> · {C.official} {row.officialCode}
            </span>
            {kind === 'detraction' && (
              <span className="text-body-medium">
                <RateCell row={row} />
              </span>
            )}
            <TaxCatalogStatus row={row} />
          </div>
          <RowMenu row={row} onCommand={onCommand} />
        </li>
      ))}
    </ul>
  );
}

interface DialogProps {
  readonly kind: TaxCatalogKind;
  readonly dialog: OpenDialog;
  readonly countryCode: string;
  readonly takenCodes: readonly string[];
  readonly cache: TaxCatalogCache;
  readonly onCreated: (code: string) => void;
  readonly onClose: () => void;
}

function Dialog({ kind, dialog, countryCode, takenCodes, cache, onCreated, onClose }: DialogProps) {
  switch (dialog.kind) {
    case 'create':
      return <TaxCatalogDialog kind={kind} row={null} countryCode={countryCode} takenCodes={takenCodes} cache={cache} onCreated={onCreated} onClose={onClose} />;
    case 'edit':
      return <TaxCatalogDialog kind={kind} row={dialog.row} countryCode={countryCode} takenCodes={takenCodes} cache={cache} onCreated={onCreated} onClose={onClose} />;
    case 'verify':
      return <VerifyTaxCatalogDialog kind={kind} row={dialog.row} cache={cache} onClose={onClose} />;
    case 'toggle':
      return <ToggleTaxCatalogDialog kind={kind} row={dialog.row} action={dialog.action} cache={cache} onClose={onClose} />;
  }
}

/** Sin `service.approve`: la pantalla explica por qué no se ofrece (el riel ya no la muestra). */
function NoPermission({ kind }: { readonly kind: TaxCatalogKind }) {
  const isClient = useIsClientTenant();
  return (
    <div className="flex max-w-210 flex-col gap-4 py-2">
      <PageHeader title={TAX_CATALOG_KIND_TEXTS[kind].title} help={MDM_PAGE_HELP[kind === 'detraction' ? 'detractionCodes' : 'taxAffectationTypes']} />
      <p className="text-body-large">{isClient ? T.onlyPlatform : T.noPermission}</p>
      <Link to={SERVICES_PATH} className="w-fit text-label-large text-primary underline">
        Ir a «Servicios»
      </Link>
    </div>
  );
}

/**
 * Mantenimiento de un catálogo tributario por país (UI-MDM-003 §7; API-MDM-004 0.10.0 §3.10), con el patrón de «Categorías de servicio».
 * No está entre los catálogos exentos de D-090: abre **vacía** y consulta al aplicar el país (ADR-0283). «Incluir inactivos»
 * filtra la lista ya leída. Solo para quien tiene `service.approve` en el tenant que opera la suite (D-119), que da de alta, corrige, contrasta, activa, desactiva y reactiva;
 * el servidor decide igual.
 */
function TaxCatalogsPage({ kind }: { readonly kind: TaxCatalogKind }) {
  const texts = TAX_CATALOG_KIND_TEXTS[kind];
  useDocumentTitle(texts.title, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const snackbar = useSnackbar();
  const sizeClass = useWindowSizeClass();
  const cache = useTaxCatalogCache(kind);
  // El país es el filtro que acota (ADR-0283): se aplica al elegirlo en su chip, sin botón «Buscar».
  const [applied, setApplied] = useState<string | null>(null);
  // Va primero en el chip, y con él abre el alta su formulario mientras no se haya elegido otro.
  const tenantCountry = useTenantCountry();
  const [text, setText] = useState('');
  const countries = useQuery({ ...mdmQueries.countries(gateway, session.role), enabled: session.can('taxCatalog.maintain') });
  const [showInactive, setShowInactive] = useState(false);
  const allowed = session.can('taxCatalog.maintain');
  const catalog = useQuery({ ...taxCatalogQueries.screen(gateway, kind, applied ?? ''), enabled: allowed && applied !== null });
  const heading = useRef<HTMLHeadingElement>(null);
  const fallback = useCallback<FocusTarget>(() => heading.current, []);
  const host = useDialogHost<OpenDialog>(fallback, catalog.dataUpdatedAt);
  if (!allowed) return <NoPermission kind={kind} />;

  const all = catalog.data?.items ?? [];
  const rows = all.filter((row) => (showInactive || isShownByDefault(row)) && matchesLocalSearch(text, row));
  const countryOptions = countryOptionsOf(countries.data?.items ?? [], applied, tenantCountry);

  function onOpen(row: TaxCatalogRow): void {
    host.open({ kind: 'edit', row }, () => document.querySelector<HTMLElement>(`[data-tax-catalog-code="${row.code}"]`));
  }

  function onCommand(command: RowCommand, row: TaxCatalogRow): void {
    const returnFocus: FocusTarget = () => document.querySelector<HTMLElement>(menuSelector(row.code));
    host.open(command === 'edit' || command === 'verify' ? { kind: command, row } : { kind: 'toggle', row, action: command }, returnFocus);
  }


  // Como en «Categorías de servicio»: el aviso del alta ofrece activarlo enseguida, con la fila recién leída.
  function onCreated(code: string): void {
    const countryCode = code.slice(0, 2);
    snackbar.show({
      text: texts.created(code),
      action: {
        label: T.activate,
        onPress: () => {
          void cache.reload({ countryCode, code }).then((fresh) => {
            if (fresh !== null && !fresh.isActive) host.open({ kind: 'toggle', row: fresh, action: 'activate' }, () => document.querySelector<HTMLElement>(menuSelector(code)));
          });
        },
      },
    });
    // Si se dio de alta en otro país, la lista pasa a ese país para que se vea.
    if (applied !== countryCode) setApplied(countryCode);
  }

  function content() {
    if (applied === null) {
      return (
        <EmptyState icon="tune" title={T.emptyTitle}>
          {T.emptyBody}
        </EmptyState>
      );
    }
    if (catalog.isError) return <LoadError subject={texts.loading} error={catalog.error} onRetry={() => void catalog.refetch()} />;
    if (catalog.data === undefined) {
      return (
        <div className="flex flex-col gap-2" aria-hidden="true">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      );
    }
    if (rows.length === 0) return <LocalCatalogEmpty text={text} total={all.length} none={texts.none} noneAtAll={texts.noneAtAll} hint={T.noneHint} />;
    const summary = texts.count(rows.length);
    if (sizeClass !== 'compact') return <TaxCatalogTable kind={kind} rows={rows} onCommand={onCommand} onOpen={onOpen} summary={summary} />;
    return (
      <div className="flex flex-col gap-3">
        <ResultCount>{summary}</ResultCount>
        <TaxCatalogCards kind={kind} rows={rows} onCommand={onCommand} onOpen={onOpen} />
      </div>
    );
  }

  return (
    // Patrón de listado de la suite (UI-SUITE-001 §4.2, PS-02).
    <ListPage
      header={
        <PageHeader
          title={texts.title}
          help={MDM_PAGE_HELP[kind === 'detraction' ? 'detractionCodes' : 'taxAffectationTypes']}
          titleRef={heading}
          actions={
              <Button
                variant="tonal"
                onClick={(event) => {
                  const trigger = event.currentTarget;
                  host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null));
                }}
              >
                {texts.newItem}
              </Button>
          }
        />
      }
      search={
        <ListSearchBar
          label={LOCAL_SEARCH_TEXTS.label}
          value={text}
          onSearch={setText}
          recentKey={`mdm.recientes.${kind}`}
          matches={(typed) => localSearchMatches(typed, all, setText, 'tag')}
        />
      }
      filters={
        <>
          <ChoiceChip label={T.country} options={countryOptions} value={applied} anyText={T.countryAny} onChange={setApplied} />
          <Switch label={T.showInactive} description={T.showInactiveHelp} active={showInactive} onChange={setShowInactive} />
        </>
      }
      notices={countries.isError ? <LoadError subject={T.countriesSubject} error={countries.error} onRetry={() => void countries.refetch()} /> : undefined}
    >
      <div className="h-1">{catalog.isFetching && <LoadingBar subject={texts.loading} />}</div>
      {content()}
      {host.dialog !== null && (
        <Dialog
          kind={kind}
          dialog={host.dialog}
          countryCode={applied ?? tenantCountry}
          takenCodes={all.map((row) => row.code)}
          cache={cache}
          onCreated={onCreated}
          onClose={host.close}
        />
      )}
    </ListPage>
  );
}

/** «Afectaciones tributarias» (`/mdm/tax-affectation-types`): SC-03 y SC-16 a SC-20. */
export function TaxAffectationTypesPage() {
  return <TaxCatalogsPage kind="affectation" />;
}

/** «Detracciones» (`/mdm/detraction-codes`): SC-04 y SC-21 a SC-25, con la tasa por tramos. */
export function DetractionCodesPage() {
  return <TaxCatalogsPage kind="detraction" />;
}

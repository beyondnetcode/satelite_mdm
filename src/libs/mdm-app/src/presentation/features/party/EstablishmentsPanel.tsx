import type { Establishment } from '@mdm/contracts';
import { EmptyState, ActionMenu, DetailsSheet, Icon, LoadError, LoadingBar, Skeleton, joinClasses, useWindowSizeClass, SecondaryTabs, secondaryTabId } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useActorLabel, useMdmSession } from '../../../application/session-context.ts';
import { establishmentRowCommands, hasTaxEstablishmentCode, type EstablishmentFilter, type EstablishmentRowCommand } from '../../../domain/establishment-form.ts';
import { FILLING_SITE_TEXTS as F } from './filling-site-texts.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { RowCodeButton, rowCodeTarget, useRowDetails } from '../../common/RowCodeButton.tsx';
import { placePath, siteLocationsPath } from '../../mdm-roots.ts';
import { SyncStatusTag } from '../../common/SyncStatusTag.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { useFocusRescue } from '../../common/use-focus-rescue.ts';
import { EstablishmentStatusTags } from './EstablishmentStatusTags.tsx';
import { hasEnabledItem, rowMenuItems, type Availability } from './row-menu.ts';
import { ESTABLISHMENT_TEXTS as T, REFERENCE_TEXTS as R, PURPOSE_LABELS } from './texts.ts';

type FilterId = 'active' | 'inactive' | 'closed' | 'all';

const FILTERS: ReadonlyArray<{ readonly id: FilterId; readonly label: string; readonly status: EstablishmentFilter; readonly empty: string }> = [
  { id: 'active', label: T.filters.active, status: 'active', empty: T.noneActive },
  { id: 'inactive', label: T.filters.inactive, status: 'inactive', empty: T.noneInactive },
  { id: 'closed', label: T.filters.closed, status: 'closed', empty: T.noneClosed },
  { id: 'all', label: T.filters.all, status: null, empty: T.noneAll },
];

const LABELS: Readonly<Record<EstablishmentRowCommand, string>> = {
  editEstablishment: T.edit,
  deactivateEstablishment: T.deactivate,
  reactivateEstablishment: T.reactivate,
  closeEstablishment: T.close,
};

interface Props {
  readonly partyId: string;
  readonly code: string;
  /** «Abrir establecimiento»: `null` si no se ofrece (sin permiso o solo lectura). */
  readonly open: SectionAction | null;
  readonly availability: Availability;
  /** `returnFocusTo`: adónde vuelve el foco al cerrar el diálogo si no lo abrió el menú de la fila (el código, en las tarjetas). */
  readonly onCommand: (command: EstablishmentRowCommand, establishment: Establishment, returnFocusTo?: FocusTarget) => void;
  /** Adónde va el foco si, tras una acción de un clic, el elemento deja de verse con el filtro (el `h2` de la sección). */
  readonly focusFallback: FocusTarget;
  /**
   * Pestaña «Lugares de llenado» del establecimiento (PROP-MDM-005 §7): la pinta la ficha, que tiene la organización y la
   * caché. `level` es el nivel de su encabezado. Sin ella, el detalle no tiene pestañas.
   */
  readonly fillingSites?: (establishment: Establishment, level: 3 | 4) => ReactNode;
}

type DetailTab = 'datos' | 'lugares';

const DETAIL_TABS: ReadonlyArray<{ readonly id: DetailTab; readonly label: string }> = [
  { id: 'datos', label: F.dataTab },
  { id: 'lugares', label: F.sitesTab },
];

/** Órdenes de un clic: sin diálogo que devuelva el foco (UX-MDM-001 §5.1). */
const QUICK_COMMANDS: ReadonlySet<EstablishmentRowCommand> = new Set(['deactivateEstablishment', 'reactivateEstablishment']);

/** Atributo del código del establecimiento en las tarjetas: el foco vuelve a él al cerrar su hoja. */
const CODE_ATTRIBUTE = 'establishment-code';

/** El código de la tarjeta abre su hoja: la de edición para quien puede editarlo; la de detalles para quien no. */
type OpenEstablishment = (establishment: Establishment) => void;

/** Selector del botón del menú de un establecimiento: el foco vuelve a él al cerrar un diálogo. */
export function establishmentMenuSelector(establishmentId: string): string {
  return `[data-establishment-menu="${establishmentId}"] button[aria-haspopup="menu"]`;
}

type KindNames = Readonly<Record<string, string>>;

function kindName(establishment: Establishment, kinds: KindNames): string {
  return kinds[establishment.kindCode] ?? establishment.kindCode;
}

function present(parts: ReadonlyArray<string | null>): string[] {
  return parts.filter((part): part is string => part !== null && part !== '');
}

/** «Callao › Callao › Callao»: de arriba abajo, lo que tenga (U7: una sola línea en vez de tres campos repetidos). */
export function placeLine(address: Establishment['address']): string {
  return present([address.department, address.province, address.district]).join(' › ');
}

/** «Av. Néstor Gambetta 0000, Callao › Callao › Callao, Perú»: lo que tenga, en orden, con el país por su nombre. */
function addressLine(establishment: Establishment, countryNameOf: (code: string) => string): string {
  const { line1, line2, countryCode } = establishment.address;
  return present([line1, line2, placeLine(establishment.address), countryNameOf(countryCode)]).join(', ');
}

/** Ubicación de la sede: enlace al lugar de Geografía con la ruta «Dep › Prov › Dist»; sin lugar, el texto anterior o el motivo. */
function Location({ address }: { readonly address: Establishment['address'] }) {
  const line = placeLine(address);
  if (address.geoPlace !== null) {
    return (
      <Link to={placePath(address.geoPlace.id)} className="text-primary underline">
        {line === '' ? address.geoPlace.officialName : line}
      </Link>
    );
  }
  // Sin lugar: con ubigeo guardado es una sede anterior a D-074 (por enlazar); si no, ciudad y región en texto libre sin catálogo.
  if (address.ubigeo !== null) return <>{line === '' ? T.placeUnlinked : T.placeUnlinkedWith(line)}</>;
  return <>{line === '' ? T.noPlace : T.noCatalogText(line)}</>;
}

/** Anexo SUNAT de la sede, o `null` si en su país no existe (D-100). */
function taxCodeText({ address, taxEstablishmentCode }: Establishment): string | null {
  return hasTaxEstablishmentCode(address.countryCode, taxEstablishmentCode) ? (taxEstablishmentCode ?? T.noTaxCode) : null;
}

/** «Sede · 0001 · Principal»: segunda línea de la lista (UI-MDM-001 §3.3). */
function summaryLine(establishment: Establishment, kinds: KindNames): string {
  return present([kindName(establishment, kinds), taxCodeText(establishment)]).join(' · ');
}

function RowMenu({ establishment, availability, onCommand }: { readonly establishment: Establishment } & Pick<Props, 'availability' | 'onCommand'>) {
  const items = rowMenuItems(establishmentRowCommands(establishment), availability, LABELS, (command) => onCommand(command, establishment));
  // Cerrado: sin menú (terminal, `INV-PTY-10`).
  if (!hasEnabledItem(items)) return null;
  return (
    <div data-establishment-menu={establishment.id}>
      <ActionMenu scrollable label={T.moreActions(establishment.code)} items={items} />
    </div>
  );
}

/**
 * Referencias externas del establecimiento (UX-MDM-001 §5.4, wireframe «SAP / PRD / KNA1 / 100234»): de la misma
 * consulta X-01 de la organización que la pestaña Referencias externas, filtradas por el establecimiento. Una sola
 * petición para todos los establecimientos. Si no se puede leer, lo dice aquí sin tapar el resto del detalle.
 */
function EstablishmentReferences({ partyId, establishmentId }: { readonly partyId: string; readonly establishmentId: string }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const references = useQuery(mdmQueries.partyReferences(gateway, role, partyId));
  if (references.isPending) return <Skeleton className="h-6 w-64" />;
  if (references.isError) return <p className="text-body-medium text-on-surface-variant">{R.establishmentLoadError}</p>;
  const own = references.data.items.filter((item) => item.mdmObjectType === 'ESTABLISHMENT' && item.mdmObjectId === establishmentId);
  if (own.length === 0) return <p className="text-body-medium text-on-surface-variant">{R.establishmentNone}</p>;
  return (
    <ul className="flex flex-col gap-1">
      {own.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center gap-2">
          <span className="text-body-medium break-words tabular-nums">{R.line(item.systemCode, item.systemInstance, item.externalObjectType, item.externalKey)}</span>
          <SyncStatusTag syncStatus={item.syncStatus} />
        </li>
      ))}
    </ul>
  );
}

/** Datos del establecimiento: los pinta el detalle de la lista-detalle y la hoja de detalles de las tarjetas. */
/** Cómo se nombra lo que la ficha muestra por código: el país y quien cerró el establecimiento (su nombre legible, no su id). */
interface PairNames {
  readonly countryNameOf: (code: string) => string;
  readonly actorName: (actor: string | null | undefined) => string;
}

/** «Facturación (por omisión), Entrega» (D-074). */
function purposesText({ purposes }: Establishment): string {
  return purposes.map(({ purposeCode, isDefault }) => (isDefault ? T.purposeDefault(PURPOSE_LABELS[purposeCode]) : PURPOSE_LABELS[purposeCode])).join(', ');
}

function establishmentPairs(establishment: Establishment, kinds: KindNames, { countryNameOf, actorName }: PairNames): ReadonlyArray<readonly [string, ReactNode]> {
  const { address } = establishment;
  const taxCode = taxCodeText(establishment);
  return [
    [T.code, establishment.code],
    [T.kind, kindName(establishment, kinds)],
    ...(taxCode === null ? [] : [[T.taxCode, taxCode] as const]),
    ...(establishment.purposes.length === 0 ? [] : [[T.purposes, purposesText(establishment)] as const]),
    ...(establishment.location === null ? [] : [[T.registeredSite, <Link key="site" to={siteLocationsPath(establishment.location.code)} className="text-primary underline">{`${establishment.location.code} · ${establishment.location.name}`}</Link>] as const]),
    [T.address, present([address.line1, address.line2]).join(', ')],
    [T.country, countryNameOf(address.countryCode)],
    [T.place, <Location key="place" address={address} />],
    ...(address.postalCode === null ? [] : [[T.postalCode, address.postalCode] as const]),
    ...(address.reference === null ? [] : [[T.reference, address.reference] as const]),
    ...(establishment.closedBy === null ? [] : [[T.closedBy, actorName(establishment.closedBy)] as const]),
  ];
}

/** «Ver» de quien no edita el establecimiento: sus datos en una hoja de detalles de solo lectura, con sus formatos. */
function EstablishmentDetails({ establishment, kinds, onClose }: { readonly establishment: Establishment; readonly kinds: KindNames; readonly onClose: () => void }) {
  const countryNameOf = useCountryName();
  const actorName = useActorLabel();
  const items = [
    { label: T.name, value: establishment.name },
    ...establishmentPairs(establishment, kinds, { countryNameOf, actorName }).map(([label, value]) => ({ label, value })),
    { label: T.status, value: <EstablishmentStatusTags establishment={establishment} /> },
  ];
  return <DetailsSheet title={T.detail(establishment.code)} items={items} onClose={onClose} />;
}

function Detail({
  partyId,
  establishment,
  kinds,
  tab,
  onTab,
  fillingSites,
  ...menu
}: {
  readonly partyId: string;
  readonly establishment: Establishment;
  readonly kinds: KindNames;
  readonly tab: DetailTab;
  readonly onTab: (tab: DetailTab) => void;
} & Pick<Props, 'availability' | 'onCommand' | 'fillingSites'>) {
  const countryNameOf = useCountryName();
  const actorName = useActorLabel();
  const pairs = establishmentPairs(establishment, kinds, { countryNameOf, actorName });
  const detailBaseId = `mdm-establecimiento-${establishment.id}`;
  const detailPanelId = `${detailBaseId}-panel`;
  return (
    <section aria-label={T.detail(establishment.code)} className="flex min-w-0 flex-1 flex-col gap-4 rounded-md border border-outline-variant p-4">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h3 className="text-title-large break-words">{establishment.name}</h3>
          <EstablishmentStatusTags establishment={establishment} />
        </div>
        <RowMenu establishment={establishment} {...menu} />
      </div>
      {fillingSites === undefined ? (
        <DataList partyId={partyId} establishment={establishment} pairs={pairs} />
      ) : (
        <>
          <SecondaryTabs label={F.detailTabs(establishment.code)} baseId={detailBaseId} panelId={detailPanelId} items={DETAIL_TABS} value={tab} onChange={onTab} />
          <div role="tabpanel" id={detailPanelId} aria-labelledby={secondaryTabId(detailBaseId, tab)}>
            {tab === 'datos' ? <DataList partyId={partyId} establishment={establishment} pairs={pairs} /> : fillingSites(establishment, 4)}
          </div>
        </>
      )}
    </section>
  );
}

/** Datos del establecimiento y sus referencias externas. */
function DataList({ partyId, establishment, pairs }: { readonly partyId: string; readonly establishment: Establishment; readonly pairs: ReadonlyArray<readonly [string, ReactNode]> }) {
  const inPartyApi = useInPartyApiArea();
  return (
      <dl className="grid gap-x-6 gap-y-3 large:grid-cols-2">
        {pairs.map(([term, value]) => (
          <div key={term} className="flex flex-col gap-1">
            <dt className="text-body-small text-on-surface-variant">{term}</dt>
            <dd className="text-body-large break-words tabular-nums">{value}</dd>
          </div>
        ))}
        {!inPartyApi && (
          <div className="flex flex-col gap-1 large:col-span-2">
            <dt className="text-body-small text-on-surface-variant">{R.establishmentReferences}</dt>
            <dd>
              <EstablishmentReferences partyId={partyId} establishmentId={establishment.id} />
            </dd>
          </div>
        )}
      </dl>
  );
}

/**
 * Lista-detalle (`expanded` o más, UI-MDM-001 §3.3): lista de 360 dp (`--mdm-establishment-list-width`, token local
 * SU-UI-MDM-01) con elementos de dos líneas y `aria-current` en el elegido, y el detalle como región con nombre. El
 * orden del DOM es lista → detalle (WCAG 1.3.2).
 */
function ListDetail({
  partyId,
  code,
  items,
  kinds,
  fillingSites,
  ...menu
}: { readonly partyId: string; readonly code: string; readonly items: readonly Establishment[]; readonly kinds: KindNames } & Pick<Props, 'availability' | 'onCommand' | 'fillingSites'>) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // La pestaña elegida se conserva al pasar de un establecimiento a otro.
  const [tab, setTab] = useState<DetailTab>('datos');
  const selected = items.find((item) => item.id === selectedId) ?? items[0];
  if (selected === undefined) return null;
  return (
    <div className="flex items-start gap-6">
      <ul aria-label={T.list(code)} className="flex w-(--mdm-establishment-list-width) shrink-0 flex-col gap-1">
        {items.map((establishment) => {
          const current = establishment.id === selected.id;
          return (
            <li key={establishment.id}>
              <button
                type="button"
                aria-current={current ? 'true' : undefined}
                onClick={() => setSelectedId(establishment.id)}
                className={joinClasses(
                  'state-layer flex min-h-18 w-full cursor-pointer flex-col items-start gap-1 rounded-md px-4 py-2 text-left',
                  current ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface',
                )}
              >
                <span className="text-body-large">{`${establishment.code} · ${establishment.name}`}</span>
                <span className={joinClasses('text-body-medium tabular-nums', current ? 'text-on-secondary-container' : 'text-on-surface-variant')}>
                  {summaryLine(establishment, kinds)}
                </span>
                <EstablishmentStatusTags establishment={establishment} onSelected={current} />
              </button>
            </li>
          );
        })}
      </ul>
      <Detail
        key={selected.id}
        partyId={partyId}
        establishment={selected}
        kinds={kinds}
        tab={tab}
        onTab={setTab}
        {...(fillingSites === undefined ? {} : { fillingSites })}
        {...menu}
      />
    </div>
  );
}

/** Tarjetas (`compact` y `medium`): el detalle —la dirección— va en la propia tarjeta. */
function Cards({
  partyId,
  items,
  kinds,
  fillingSites,
  onOpen,
  ...menu
}: { readonly partyId: string; readonly items: readonly Establishment[]; readonly kinds: KindNames; readonly onOpen: OpenEstablishment } & Pick<Props, 'availability' | 'onCommand' | 'fillingSites'>) {
  const inPartyApi = useInPartyApiArea();
  const countryNameOf = useCountryName();
  const [shown, setShown] = useState<string | null>(null);
  return (
    <ul className="flex flex-col gap-2">
      {items.map((establishment) => (
        <li key={establishment.id} className="flex items-start gap-2 rounded-md border border-outline-variant p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-title-medium break-words">
              <RowCodeButton attribute={CODE_ATTRIBUTE} id={establishment.id} onOpen={() => onOpen(establishment)}>
                {establishment.code}
              </RowCodeButton>
              {` · ${establishment.name}`}
            </span>
            <span className="text-body-medium text-on-surface-variant tabular-nums">{summaryLine(establishment, kinds)}</span>
            <EstablishmentStatusTags establishment={establishment} />
            <span className="text-body-medium text-on-surface-variant break-words">{addressLine(establishment, countryNameOf)}</span>
            {!inPartyApi && <EstablishmentReferences partyId={partyId} establishmentId={establishment.id} />}
            {fillingSites !== undefined && (
              <>
                <button
                  type="button"
                  aria-expanded={shown === establishment.id}
                  aria-controls={`mdm-lugares-tarjeta-${establishment.id}`}
                  onClick={() => setShown((current) => (current === establishment.id ? null : establishment.id))}
                  className="state-layer inline-flex min-h-12 cursor-pointer items-center gap-1 self-start rounded-full px-3 text-label-large text-primary"
                >
                  <Icon name={shown === establishment.id ? 'expand_less' : 'expand_more'} />
                  {F.toggleSites(establishment.code)}
                </button>
                {shown === establishment.id && <div id={`mdm-lugares-tarjeta-${establishment.id}`}>{fillingSites(establishment, 3)}</div>}
              </>
            )}
          </div>
          <RowMenu establishment={establishment} {...menu} />
        </li>
      ))}
    </ul>
  );
}

interface BodyProps extends Pick<Props, 'availability' | 'onCommand' | 'fillingSites'> {
  readonly partyId: string;
  readonly onOpen: OpenEstablishment;
  readonly code: string;
  readonly list: readonly Establishment[] | undefined;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly empty: string;
}

/** Cargando, error (solo en esta sección), vacío por filtro o la lista: lista-detalle desde `expanded`, tarjetas por debajo. */
/** Nombres del catálogo de tipos de establecimiento por código. */
function useKindNames(): KindNames {
  const gateway = useMdmGateway();
  const kindsQuery = useQuery(mdmQueries.establishmentKinds(gateway));
  return Object.fromEntries((kindsQuery.data?.items ?? []).map((kind) => [kind.code, kind.name]));
}

function ListBody({ partyId, code, list, error, onRetry, empty, onOpen, ...menu }: BodyProps) {
  const sizeClass = useWindowSizeClass();
  const kinds = useKindNames();
  if (error !== null) return <LoadError subject={T.loadingSubject} error={error} onRetry={onRetry} />;
  if (list === undefined) {
    return (
      <>
        <LoadingBar subject={T.loadingSubject} />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </>
    );
  }
  if (list.length === 0) return <EmptyState placement="sheet" icon="storage" title={empty} announce />;
  const listDetail = sizeClass !== 'compact' && sizeClass !== 'medium';
  // En la lista-detalle el elemento ya abre su detalle; en las tarjetas, el código abre su hoja.
  return listDetail ? <ListDetail partyId={partyId} code={code} items={list} kinds={kinds} {...menu} /> : <Cards partyId={partyId} items={list} kinds={kinds} onOpen={onOpen} {...menu} />;
}

/**
 * Sección «Establecimientos» (US-MDM-009 y 010; UX-MDM-001 §5.4; UI-MDM-001 §2.3 y §3.3): filtro por pestañas
 * secundarias «Activos · Inactivos · Cerrados · Todos» sobre P-16, lista-detalle desde `expanded` y tarjetas por
 * debajo. «Abrir establecimiento» (D-MDM-05) y, por elemento, editar, desactivar, reactivar y «Cerrar» (D-MDM-09).
 * Un error al leer se queda en esta sección; el resto de la ficha sigue.
 */
export function EstablishmentsPanel({ partyId, code, open, availability, onCommand, focusFallback, fillingSites }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const [filterId, setFilterId] = useState<FilterId>('active');
  const filter = FILTERS.find((item) => item.id === filterId) ?? FILTERS[0];
  // `null` es «Todos»: no debe confundirse con «sin filtro elegido» (G-758).
  const status = filter === undefined ? 'active' : filter.status;
  const list = useQuery(mdmQueries.establishments(gateway, role, partyId, status));
  const rescueFocus = useFocusRescue(focusFallback, list.dataUpdatedAt);
  const baseId = `mdm-establecimientos-${partyId}`;
  const panelId = `${baseId}-panel`;
  const kinds = useKindNames();
  const details = useRowDetails<Establishment>();
  // El código de la tarjeta abre la hoja del establecimiento: la de edición si su menú ofrece «Editar»; si no, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen: OpenEstablishment = (establishment) => {
    const back = rowCodeTarget(CODE_ATTRIBUTE, establishment.id);
    const editable = establishmentRowCommands(establishment).includes('editEstablishment') && availability('editEstablishment').kind === 'available';
    if (editable) onCommand('editEstablishment', establishment, back);
    else details.open(establishment, back);
  };
  const menu = {
    availability,
    onCommand: (command: EstablishmentRowCommand, establishment: Establishment) => {
      if (QUICK_COMMANDS.has(command)) {
        // El menú se cierra y su elemento desaparece: el foco vuelve a su botón y, si el elemento deja de verse con
        // el filtro, al encabezado de la sección.
        document.querySelector<HTMLElement>(establishmentMenuSelector(establishment.id))?.focus();
        rescueFocus();
      }
      onCommand(command, establishment);
    },
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionToolbar
        action={open}
        filter={
          <SecondaryTabs label={T.filter} baseId={baseId} panelId={panelId} items={FILTERS} value={filterId} onChange={(id) => setFilterId(id)} />
        }
      />
      <div role="tabpanel" id={panelId} aria-labelledby={secondaryTabId(baseId, filterId)} className="flex flex-col gap-4">
        <ListBody
          partyId={partyId}
          code={code}
          list={list.data}
          error={list.isError ? list.error : null}
          onRetry={() => void list.refetch()}
          empty={filter?.empty ?? T.noneAll}
          onOpen={onOpen}
          {...(fillingSites === undefined ? {} : { fillingSites })}
          {...menu}
        />
      </div>
      {details.dialog !== null && <EstablishmentDetails establishment={details.dialog} kinds={kinds} onClose={details.close} />}
    </div>
  );
}

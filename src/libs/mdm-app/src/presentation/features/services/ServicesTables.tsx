import type { ServiceSummary, ServiceUsageAssignmentSearchItem } from '@mdm/contracts';
import {
  CardList,
  CollectionView,
  ResultCount,
  SkeletonRows,
  TABLE_STYLES,
  Tag,
  joinClasses,
  useCollectionViewPreference,
  useWindowSizeClass,
  viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useMdmSession } from '../../../application/session-context.ts';
import type { ServiceSheetRow } from '../../../domain/service-search.ts';
import { serviceState } from '../../../domain/service-state.ts';
import { servicePath } from '../../mdm-roots.ts';
import { ServiceStateTag, UsageTags } from './ServiceTags.tsx';
import { COLUMN_TEXTS as C, SERVICES_TEXTS as T, SERVICE_STATUS_LABEL, USAGE_LABEL, sitesText } from './texts.ts';
import { nameOf, type ServiceCatalogs } from './use-service-catalogs.ts';

/* Vistas de resultados de P-SRV-01 «Servicios»: tabla, sábana, corte por empresa y tarjetas de `compact` (G-1867). */

interface ListProps {
  readonly items: readonly ServiceSummary[];
  readonly catalogs: ServiceCatalogs;
  readonly today: string;
}

/** Cabecera y celdas de la tabla de sección de MDM (UI-MDM-001 §3.7): las mismas clases que el resto de listas. */
const HEADER_CELL = TABLE_STYLES.headerCell;
const NOWRAP = TABLE_STYLES.cellNowrap;
const ROW_LINK = TABLE_STYLES.rowLink;

function validityText(service: ServiceSummary): string {
  return T.validity(service.validFrom, service.validTo);
}

/** Insignia «SIL»: la sigla se ve; el lector oye `spoken` (en la tabla, «Sí» bajo su encabezado; en la tarjeta, el nombre). */
function IntegratedBadge({ spoken }: { readonly spoken: string }) {
  return (
    <Tag tone="outline" size="compact">
      <span aria-hidden="true">{T.integratedBadge}</span>
      <span className="sr-only">{spoken}</span>
    </Tag>
  );
}

/** Columna «SIL» (encabezado accesible «Servicio integral logístico»): la insignia, o «—», que se lee «No». */
function IntegratedCell({ integrated }: { readonly integrated: boolean }) {
  if (integrated) return <IntegratedBadge spoken={T.integratedYes} />;
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{T.integratedNo}</span>
    </>
  );
}

/** Columnas que se ocultan por el ancho real de la tabla (con el riel expandido o contraído), no por el de la ventana. */
const FROM_768 = 'hidden @3xl:table-cell';
const FROM_1024 = 'hidden @5xl:table-cell';

/** Encabezado de una columna que se oculta por el ancho real de la tabla (`@container`), no por el de la ventana. */
function containerHeader(label: ReactNode, from: string) {
  return () => (
    <th scope="col" className={joinClasses(HEADER_CELL, from)}>
      {label}
    </th>
  );
}

/** Encabezado «SIL», que se lee «Servicio integral logístico». */
const INTEGRATED_HEADER = (
  <>
    <span aria-hidden="true">{C.integrated}</span>
    <span className="sr-only">{C.integratedLabel}</span>
  </>
);

/**
 * Lista de P-SRV-01 sobre `CollectionView` (G-1578): tabla, galería o compacta y columnas elegibles por usuario. En
 * `medium` se ven por omisión código, nombre, usos y estado. Desde `expanded`, la categoría aparece desde 768 px de tabla
 * y la unidad y la vigencia desde 1024 px, para que el estado nunca quede fuera de la vista.
 */
export function ServicesTable({
  items,
  catalogs,
  today,
  full,
  totalCount,
  pinMeasure,
  summary,
}: ListProps & { readonly full: boolean; readonly totalCount: number; readonly pinMeasure: boolean; readonly summary: string }) {
  const session = useMdmSession();
  type Service = (typeof items)[number];
  const columns: ReadonlyArray<CollectionColumn<Service>> = [
    {
      id: 'code',
      label: C.code,
      required: true,
      cellClassName: NOWRAP,
      render: (service) => (
        <Link to={servicePath(service.id)} className={ROW_LINK}>
          {service.code}
        </Link>
      ),
    },
    { id: 'name', label: C.name, primary: true, cellClassName: TABLE_STYLES.cellText, render: (service) => service.name },
    { id: 'category', label: C.category, cellClassName: joinClasses(NOWRAP, FROM_768), headerCell: containerHeader(C.category, FROM_768), render: (service) => nameOf(catalogs.categories, service.categoryCode) },
    { id: 'integrated', label: C.integratedLabel, cellClassName: FROM_768, headerCell: containerHeader(INTEGRATED_HEADER, FROM_768), render: (service) => <IntegratedCell integrated={service.isIntegratedLogisticsService} /> },
    { id: 'unit', label: C.unit, cellClassName: joinClasses(NOWRAP, FROM_1024), headerCell: containerHeader(C.unit, FROM_1024), render: (service) => nameOf(catalogs.units, service.unitOfMeasureCode) },
    ...(pinMeasure ? [{ id: 'measure', label: T.measureChip, render: (service: Service) => nameOf(catalogs.units, service.unitOfMeasureCode) }] : []),
    { id: 'usages', label: C.usages, primary: true, render: (service) => <UsageTags usages={service.usages} /> },
    { id: 'status', label: C.status, primary: true, render: (service) => <ServiceStateTag view={serviceState(service, today)} stacked /> },
    { id: 'validity', label: C.validity, cellClassName: joinClasses(FROM_1024, 'whitespace-nowrap tabular-nums'), headerCell: containerHeader(C.validity, FROM_1024), render: validityText },
  ];
  const preference = useCollectionViewPreference({
    storageKey: viewPreferenceKey('mdm.servicios', session.userId),
    columns,
    defaultHidden: full ? [] : ['category', 'integrated', 'unit', 'validity'],
  });
  return (
    <CollectionView
      label={T.caption(totalCount)}
      rows={items}
      rowKey={(service) => service.id}
      columns={columns}
      preference={preference}
      regionClassName="@container"
      rowClassName={full ? TABLE_STYLES.rowOneLine : TABLE_STYLES.rowTwoLines}
      toolbarStart={<ResultCount>{summary}</ResultCount>}
    />
  );
}

/**
 * El contador de una lista sobre `CollectionView` también en `compact` (UI-SUITE-001 §4.2): en la barra de resultados desde
 * `medium` y, como `compact` no pinta esa barra (galería), justo encima de la lista. Nunca en los dos sitios.
 */
function CountedCollection({ summary, children }: { readonly summary: string; readonly children: (toolbarStart: ReactNode) => ReactNode }) {
  const compact = useWindowSizeClass() === 'compact';
  if (!compact) return children(<ResultCount>{summary}</ResultCount>);
  return (
    <div className="flex flex-col gap-3">
      <ResultCount>{summary}</ResultCount>
      {children(undefined)}
    </div>
  );
}

/**
 * Sábana sobre `CollectionView` (G-1578): todas las columnas a la vista, con desplazamiento horizontal, y elegibles por
 * usuario. Una fila por servicio, uso y asociación. Empresa, unidad y sede salen de la asociación vigente; si no hay, la
 * fila igual muestra el servicio.
 */
export function SheetTable({
  rows,
  catalogs,
  parties,
  units,
  today,
}: {
  readonly rows: readonly ServiceSheetRow[];
  readonly catalogs: ServiceCatalogs;
  readonly parties: ReadonlyMap<string, string>;
  readonly units: ReadonlyMap<string, string>;
  readonly today: string;
}) {
  const session = useMdmSession();
  const sitesOf = (row: ServiceSheetRow): string => (row.assignment === null ? '—' : sitesText(row.assignment.establishments, T.noSite));
  const columns: ReadonlyArray<CollectionColumn<ServiceSheetRow>> = [
    {
      id: 'code',
      label: C.code,
      required: true,
      cellClassName: NOWRAP,
      render: (row) => (
        <Link to={servicePath(row.service.id)} className={ROW_LINK}>
          {row.service.code}
        </Link>
      ),
    },
    { id: 'name', label: C.name, primary: true, cellClassName: TABLE_STYLES.cellTruncate, render: (row) => <span title={row.service.name}>{row.service.name}</span> },
    { id: 'usage', label: T.usageChip, primary: true, cellClassName: NOWRAP, render: (row) => (row.usageKind === null ? '—' : USAGE_LABEL[row.usageKind]) },
    // Sin el detalle de fechas: la sábana ya tiene la columna Vigencia.
    { id: 'status', label: C.status, primary: true, cellClassName: NOWRAP, render: (row) => <ServiceStateTag view={serviceState(row.service, today)} withDetail={false} /> },
    { id: 'category', label: C.category, cellClassName: NOWRAP, render: (row) => nameOf(catalogs.categories, row.service.categoryCode) },
    { id: 'measure', label: T.measureChip, cellClassName: NOWRAP, render: (row) => nameOf(catalogs.units, row.service.unitOfMeasureCode) },
    {
      id: 'integrated',
      label: C.integratedLabel,
      cellClassName: NOWRAP,
      headerCell: () => <th scope="col" className={HEADER_CELL}>{INTEGRATED_HEADER}</th>,
      render: (row) => <IntegratedCell integrated={row.service.isIntegratedLogisticsService} />,
    },
    { id: 'company', label: T.companyChip, primary: true, cellClassName: NOWRAP, render: (row) => (row.assignment === null ? '—' : (parties.get(row.assignment.partyId) ?? row.assignment.partyCode)) },
    { id: 'unit', label: T.unitChip, cellClassName: NOWRAP, render: (row) => (row.assignment === null ? '—' : (units.get(row.assignment.businessUnitCode) ?? row.assignment.businessUnitCode)) },
    { id: 'site', label: T.siteChip, cellClassName: NOWRAP, render: sitesOf },
    {
      id: 'validity',
      label: C.validity,
      cellClassName: 'whitespace-nowrap tabular-nums',
      render: (row) => (row.assignment === null ? validityText(row.service) : T.validity(row.assignment.validFrom, row.assignment.validTo)),
    },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.servicios.sabana', session.userId), columns });
  return (
    <CountedCollection summary={T.count(rows.length)}>
      {(toolbarStart) => (
        <CollectionView
          label={T.sheetCaption(rows.length)}
          rows={rows}
          rowKey={(row) => row.key}
          columns={columns}
          preference={preference}
          rowHeader
          toolbarStart={toolbarStart}
        />
      )}
    </CountedCollection>
  );
}

/**
 * Corte por empresa, unidad o sede sobre `CollectionView` (G-1578): el código abre la ficha del servicio, donde se edita.
 * Desde la lista no se asocia ni se termina: eso sigue en la pestaña «Empresas y unidades» de la ficha.
 */
export function SliceTable({ items, measure }: { readonly items: readonly ServiceUsageAssignmentSearchItem[]; readonly measure: string | null }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<ServiceUsageAssignmentSearchItem>> = [
    {
      id: 'code',
      label: C.code,
      required: true,
      render: (item) => (
        <Link to={servicePath(item.serviceId)} className={joinClasses(ROW_LINK, 'break-all')}>
          {item.serviceCode}
        </Link>
      ),
    },
    { id: 'usage', label: T.usageChip, primary: true, render: (item) => USAGE_LABEL[item.usageKind] },
    ...(measure === null ? [] : [{ id: 'measure', label: T.measureChip, render: () => measure }]),
    { id: 'site', label: T.siteChip, primary: true, render: (item) => sitesText(item.establishments, '') },
    { id: 'validity', label: C.validity, cellClassName: 'whitespace-nowrap tabular-nums', render: (item) => T.validity(item.validFrom, item.validTo) },
    { id: 'status', label: C.status, primary: true, render: (item) => SERVICE_STATUS_LABEL[item.serviceStatus] },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.servicios.corte', session.userId), columns });
  return (
    <CountedCollection summary={T.count(items.length)}>
      {(toolbarStart) => (
        <CollectionView
          label={T.sliceCaption(items.length)}
          rows={items}
          rowKey={(item) => item.id}
          columns={columns}
          preference={preference}
          rowHeader
          toolbarStart={toolbarStart}
        />
      )}
    </CountedCollection>
  );
}

/** `compact`: lista de dos líneas, sin tablas a 320 px (WCAG 1.4.10). */
export function ServiceCardList({ items, catalogs, today, totalCount }: ListProps & { readonly totalCount: number }) {
  return (
    <CardList
      label={T.caption(totalCount)}
      rows={items}
      rowKey={(service) => service.id}
      rowHref={(service) => servicePath(service.id)}
      title={(service) => service.code}
      body={(service) => (
        <>
          <span className="text-body-large">{service.name}</span>
          <span className="text-body-medium text-on-surface-variant">{nameOf(catalogs.categories, service.categoryCode)}</span>
          <span className="flex flex-wrap gap-2">
            {service.isIntegratedLogisticsService && <IntegratedBadge spoken={T.integratedBadgeLabel} />}
            <UsageTags usages={service.usages} />
            <ServiceStateTag view={serviceState(service, today)} stacked />
          </span>
        </>
      )}
    />
  );
}

/** Filas de espera del alto final (sin saltos, CLS): el patrón `SkeletonRows` de la suite. */
export function ResultsSkeleton() {
  return <SkeletonRows count={5} rowClassName="h-12 w-full" />;
}

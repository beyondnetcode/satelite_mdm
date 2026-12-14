import type { FillingSite, FillingSiteKind } from '@mdm/contracts';
import { CollectionView, EmptyState, Icon, LoadError, LoadingBar, Skeleton, useWindowSizeClass, type CollectionColumn } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useId, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { useListView } from '../../common/use-list-view.ts';
import { DangerousGoodsValue, SiteCode, SiteDetail, SiteMenu, SiteStatus, Value } from './FillingSiteParts.tsx';
import { FILLING_SITE_TEXTS as T } from './filling-site-texts.ts';
import type { HeadingLevel, KindNames, RowActions } from './filling-sites-model.ts';

/* Lista de lugares de llenado: tabla desde `medium`, tarjetas por debajo, y su espera, error o vacío (G-1867). */

/** Botón que muestra u oculta el detalle y las zonas de un lugar (patrón de divulgación del APG). */
function DetailToggle({ site, expanded, controls, onToggle }: { readonly site: FillingSite; readonly expanded: boolean; readonly controls: string; readonly onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={T.zonesToggleLabel(site.zones.length, site.code)}
      onClick={onToggle}
      className="state-layer inline-flex min-h-12 min-w-12 cursor-pointer items-center gap-1 rounded-full px-3 text-label-large text-primary"
    >
      <Icon name={expanded ? 'expand_less' : 'expand_more'} />
      <span aria-hidden="true">{T.zonesToggle(site.zones.length)}</span>
    </button>
  );
}

interface ListProps extends RowActions {
  readonly code: string;
  readonly items: readonly FillingSite[];
  readonly kinds: KindNames;
  readonly level: HeadingLevel;
}

function useExpanded(): readonly [ReadonlySet<string>, (id: string) => void] {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback((id: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  return [expanded, toggle];
}

/**
 * Lugares de llenado sobre `CollectionView` (G-1578): código, nombre, tipo, reefer, carga peligrosa, horario, estado y
 * zonas (siempre visible); el detalle se despliega en su fila.
 */
function SitesTable({ code, items, kinds, level, ...actions }: ListProps) {
  const [expanded, toggle] = useExpanded();
  const baseId = useId();
  const withActions = actions.availability('editFillingSite').kind !== 'hidden';
  const detailId = (site: FillingSite): string => `${baseId}-${site.id}`;
  const columns: ReadonlyArray<CollectionColumn<FillingSite>> = [
    { id: 'code', label: T.columns.code, required: true, cellClassName: 'whitespace-nowrap tabular-nums', render: (site) => <SiteCode site={site} onOpenSite={actions.onOpenSite} /> },
    { id: 'name', label: T.columns.name, primary: true, render: (site) => site.name },
    { id: 'kind', label: T.columns.kind, primary: true, render: (site) => kinds[site.kindCode] ?? site.kindCode },
    { id: 'reefer', label: T.columns.reefer, render: (site) => (site.acceptsReefer ? T.yes : T.no) },
    { id: 'dangerous', label: T.columns.dangerous, render: (site) => <DangerousGoodsValue site={site} full={false} /> },
    { id: 'schedule', label: T.columns.schedule, render: (site) => <Value value={site.scheduleNotes} /> },
    { id: 'status', label: T.columns.status, primary: true, render: (site) => <SiteStatus site={site} /> },
    {
      id: 'zones',
      label: T.columns.zones,
      required: true,
      primary: true,
      render: (site) => <DetailToggle site={site} expanded={expanded.has(site.id)} controls={detailId(site)} onToggle={() => toggle(site.id)} />,
    },
  ];
  const preference = useListView('ficha.lugares-llenado', columns);
  return (
    <CollectionView
      label={T.caption(code, items.length)}
      rows={items}
      rowKey={(site) => site.id}
      columns={columns}
      preference={preference}
      rowHeader="name"
      rowActions={withActions ? { label: T.rowActions, render: (site) => <SiteMenu site={site} {...actions} /> } : undefined}
      rowDetail={{
        id: detailId,
        className: 'bg-surface-container-lowest',
        render: (site) => (expanded.has(site.id) ? <SiteDetail site={site} level={level === 3 ? 4 : 5} compact={false} {...actions} /> : null),
      }}
    />
  );
}

/** Tarjetas en `compact`: sin tablas a 320 px (WCAG 1.4.10). */
function SiteCards({ code, items, kinds, level, ...actions }: ListProps) {
  const [expanded, toggle] = useExpanded();
  const baseId = useId();
  return (
    <ul aria-label={T.heading(code)} className="flex flex-col gap-2">
      {items.map((site) => {
        const open = expanded.has(site.id);
        const detailId = `${baseId}-${site.id}`;
        const conditions = [...(site.acceptsReefer ? [T.reeferTag] : []), ...(site.acceptsDangerousGoods ? [T.dangerousTag] : [])];
        return (
          <li key={site.id} className="flex flex-col gap-1 rounded-md border border-outline-variant p-4">
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-title-medium break-words">
                  <SiteCode site={site} onOpenSite={actions.onOpenSite} />
                  {` · ${site.name}`}
                </span>
                <span className="text-body-medium text-on-surface-variant">{kinds[site.kindCode] ?? site.kindCode}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <SiteStatus site={site} />
                  {conditions.map((text) => (
                    <StatusTag key={text} tone="quiet" icon={text === T.reeferTag ? 'ac_unit' : 'warning'} text={text} />
                  ))}
                </span>
                {site.scheduleNotes !== null && <span className="text-body-medium">{`${T.columns.schedule}: ${site.scheduleNotes}`}</span>}
              </div>
              <SiteMenu site={site} {...actions} />
            </div>
            <div>
              <DetailToggle site={site} expanded={open} controls={detailId} onToggle={() => toggle(site.id)} />
            </div>
            {open && (
              <div id={detailId}>
                <SiteDetail site={site} level={level === 3 ? 4 : 5} compact {...actions} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface BodyProps extends RowActions {
  readonly code: string;
  readonly list: readonly FillingSite[] | undefined;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly empty: string;
  readonly level: HeadingLevel;
}

export function ListBody({ code, list, error, onRetry, empty, level, ...actions }: BodyProps) {
  const gateway = useMdmGateway();
  const sizeClass = useWindowSizeClass();
  const kindsQuery = useQuery(mdmQueries.fillingSiteKinds(gateway));
  const kinds: KindNames = Object.fromEntries((kindsQuery.data?.items ?? []).map((kind: FillingSiteKind) => [kind.code, kind.name]));
  if (error !== null) return <LoadError subject={T.loadingSubject} error={error} onRetry={onRetry} />;
  if (list === undefined) {
    return (
      <>
        <LoadingBar subject={T.loadingSubject} />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </>
    );
  }
  if (list.length === 0) return <EmptyState placement="sheet" icon="warehouse" title={empty} announce />;
  const props = { code, items: list, kinds, level, ...actions };
  return sizeClass === 'compact' ? <SiteCards {...props} /> : <SitesTable {...props} />;
}

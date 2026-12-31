import type { PostalZone } from '@mdm/contracts';
import { PageHeader } from '@suite/header';
import {
  Button, Checkbox, CollectionView, EmptyState, LoadError, LoadingBar, SelectField, Skeleton, TABLE_STYLES, TextField, formatCivilDate, useCollectionViewPreference, useDocumentTitle, viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoChangeQueries, type PostalZoneFilter } from '../../../application/geo-change-queries.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { GEOGRAPHY_PATH, MDM_TITLE_SUFFIX, placePath } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { GEO_CHANGE_TEXTS as C, POSTAL_ZONE_TEXTS as T } from './change-texts.ts';
import { useDebounced } from './place-search.ts';
import { ExpirePostalZoneDialog, RegisterPostalZoneSheet, ZonePlacesSheet } from './PostalZoneDialogs.tsx';

type Dialog = { readonly kind: 'none' } | { readonly kind: 'register' } | { readonly kind: 'places' | 'expire'; readonly zone: PostalZone };

const NONE: Dialog = { kind: 'none' };

function PlacesCell({ zone }: { readonly zone: PostalZone }) {
  if (zone.places.length === 0) return <>{T.noPlacesYet}</>;
  return (
    <ul className="flex flex-wrap gap-x-3">
      {zone.places.map((place) => (
        <li key={place.id}><Link className="text-primary underline-offset-2 hover:underline" to={placePath(place.id)}>{place.officialName}</Link></li>
      ))}
    </ul>
  );
}

function ZonesTable({ items, canMaintain, onOpen }: { readonly items: readonly PostalZone[]; readonly canMaintain: boolean; readonly onOpen: (dialog: Dialog) => void }) {
  const session = useMdmSession();
  const actions: CollectionColumn<PostalZone> = {
    id: 'actions',
    label: T.columns.actions,
    required: true,
    cellClassName: 'py-2',
    render: (zone) =>
      zone.validTo === null && (
        <>
          <Button variant="text" aria-label={T.editPlacesOf(zone.code)} onClick={() => onOpen({ kind: 'places', zone })}>{T.editPlaces}</Button>
          <Button variant="text" aria-label={T.expireOf(zone.code)} onClick={() => onOpen({ kind: 'expire', zone })}>{C.expire}</Button>
        </>
      ),
  };
  const columns: ReadonlyArray<CollectionColumn<PostalZone>> = [
    { id: 'code', label: T.columns.code, required: true, cellClassName: 'py-2', render: (zone) => <span className="text-body-medium-emphasized">{zone.code}</span> },
    { id: 'places', label: T.columns.places, primary: true, cellClassName: 'py-2', render: (zone) => <PlacesCell zone={zone} /> },
    {
      id: 'validity',
      label: T.columns.validity,
      primary: true,
      cellClassName: 'py-2',
      render: (zone) => (zone.validTo === null ? T.from(formatCivilDate(zone.validFrom)) : T.until(formatCivilDate(zone.validFrom), formatCivilDate(zone.validTo))),
    },
    { id: 'source', label: T.columns.source, cellClassName: 'py-2', render: (zone) => zone.source.code },
    ...(canMaintain ? [actions] : []),
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.zonas-postales', session.userId), columns });
  return <CollectionView label={T.caption} rows={items} rowKey={(zone) => zone.id} columns={columns} preference={preference} rowHeader rowClassName={TABLE_STYLES.rowTwoLines} />;
}

function DialogOf({ dialog, countryCode, onClose }: { readonly dialog: Dialog; readonly countryCode: string; readonly onClose: () => void }) {
  switch (dialog.kind) {
    case 'none':
      return null;
    case 'register':
      return <RegisterPostalZoneSheet countryCode={countryCode} onClose={onClose} />;
    case 'places':
      return <ZonePlacesSheet zone={dialog.zone} onClose={onClose} />;
    case 'expire':
      return <ExpirePostalZoneDialog zone={dialog.zone} onClose={onClose} />;
  }
}

function Results({ filter, canMaintain, onOpen }: { readonly filter: PostalZoneFilter; readonly canMaintain: boolean; readonly onOpen: (dialog: Dialog) => void }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const result = useInfiniteQuery(geoChangeQueries.postalZones(gateway, role, filter));
  const items = result.data?.pages.flatMap((page) => page.items);
  return (
    <>
      {result.isFetching && <LoadingBar subject={T.subject} />}
      {result.isError && <LoadError subject={T.subject} error={result.error} onRetry={() => void result.refetch()} />}
      {items === undefined && !result.isError && <Skeleton className="h-28 w-full" />}
      {items?.length === 0 && <EmptyState icon="info" title={T.empty} />}
      {items !== undefined && items.length > 0 && <ZonesTable items={items} canMaintain={canMaintain} onOpen={onOpen} />}
      {result.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outlined" disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>{result.isFetchingNextPage ? C.loading : C.loadMore}</Button>
        </div>
      )}
    </>
  );
}

/** «Zonas postales» (PZ-01 a PZ-05): por país, con los lugares que cubre cada código. El país va en la dirección (`?country=`). */
export function PostalZonesPage() {
  useDocumentTitle(C.postalZones, MDM_TITLE_SUFFIX);
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const [params, setParams] = useSearchParams();
  const countryCode = params.get('country') ?? '';
  const [code, setCode] = useState('');
  const [expired, setExpired] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(NONE);
  const settled = useDebounced(code.trim().toUpperCase());
  const countries = useQuery(mdmQueries.countries(gateway, session.role));
  const canMaintain = session.can('geography.maintain');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={C.postalZones}
        help={MDM_PAGE_HELP.postalZones}
        backTo={GEOGRAPHY_PATH}
        backLabel={C.backToGeography}
        actions={canMaintain && countryCode !== '' ? <Button variant="tonal" onClick={() => setDialog({ kind: 'register' })}>{T.register}</Button> : undefined}
      />
      <div className="flex flex-wrap items-start gap-3">
        <SelectField
          label={T.country}
          value={countryCode}
          options={(countries.data?.items ?? []).map((country) => ({ id: country.alpha2, name: country.officialName }))}
          onChange={(event) => setParams(event.target.value === '' ? {} : { country: event.target.value })}
        />
        <TextField label={T.codeFilter} value={code} maxLength={20} onChange={(event) => setCode(event.target.value)} />
        <Checkbox label={T.showExpired} checked={expired} onChange={setExpired} />
      </div>
      {countries.isError && <LoadError subject={T.subject} error={countries.error} onRetry={() => void countries.refetch()} />}
      {countryCode === '' ? <EmptyState icon="public" title={T.chooseCountry} /> : <Results filter={{ countryCode, code: settled, currentOnly: !expired }} canMaintain={canMaintain} onOpen={setDialog} />}
      <DialogOf dialog={dialog} countryCode={countryCode} onClose={() => setDialog(NONE)} />
    </div>
  );
}

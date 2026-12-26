import { ADDRESS_REVIEW_STATUSES, type AddressReviewStatus, type AffectedAddress, type Succession } from '@mdm/contracts';
import {
  Button, ChoiceChip, CollectionView, EmptyState, LoadError, LoadingBar, RadioGroup, TABLE_STYLES, TextAreaField, useCollectionViewPreference, useSnackbar, viewPreferenceKey,
  type CollectionColumn,
} from '@suite/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { geoChangeQueries, useGeoChangeCache } from '../../../application/geo-change-queries.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { REASON_MAX } from '../../../domain/place-edit-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { organizationEstablishmentsPath, siteLocationsPath } from '../../mdm-roots.ts';
import { GEO_CHANGE_TEXTS as C, SUCCESSION_TEXTS as T } from './change-texts.ts';
import { useGeoWrite } from './use-geo-write.ts';

const LINK = 'text-body-medium-emphasized text-primary underline-offset-2 hover:underline';
const KEEP = 'Keep';

type NameOf = (placeId: string) => string;

/** Los lugares de la sucesión por su nombre: el actual y los candidatos siempre están entre sus participantes. */
function namesOf(succession: Succession): NameOf {
  return (placeId) => succession.participants.find((item) => item.place.id === placeId)?.place.officialName ?? placeId;
}

/** El dueño con enlace a donde se corrige: la lista solo trae identificadores y el código, y el nombre del socio se lee aparte. */
function OwnerCell({ address }: { readonly address: AffectedAddress }) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const partyId = address.partyId ?? '';
  const party = useQuery({ ...mdmQueries.party(gateway, session.role, partyId), enabled: partyId !== '' && session.can('party.read') });
  if (address.partyId === null) {
    return (
      <>
        <Link className={LINK} to={siteLocationsPath(address.code)}>{address.code}</Link>
        <span className="block text-body-small text-on-surface-variant">{T.location}</span>
      </>
    );
  }
  return (
    <>
      <Link className={LINK} to={organizationEstablishmentsPath(address.partyId)}>{address.code}</Link>
      <span className="block text-body-small text-on-surface-variant">{T.site}{party.data === undefined ? '' : ` · ${party.data.legalName}`}</span>
    </>
  );
}

function DecisionCell({ address, nameOf, onDecide }: { readonly address: AffectedAddress; readonly nameOf: NameOf; readonly onDecide: (() => void) | null }) {
  if (address.reviewStatus === 'Pending' && onDecide !== null) return <Button variant="text" aria-label={T.decideOf(address.code)} onClick={onDecide}>{T.decide}</Button>;
  return (
    <>
      {T.reviews[address.reviewStatus]}
      {address.targetPlaceId !== null && <span className="block text-body-small text-on-surface-variant">{nameOf(address.targetPlaceId)}</span>}
      {address.reason !== null && <span className="block text-body-small text-on-surface-variant">{address.reason}</span>}
    </>
  );
}

function AddressesTable({ items, nameOf, onDecide }: { readonly items: readonly AffectedAddress[]; readonly nameOf: NameOf; readonly onDecide: ((address: AffectedAddress) => void) | null }) {
  const session = useMdmSession();
  const columns: ReadonlyArray<CollectionColumn<AffectedAddress>> = [
    { id: 'owner', label: T.addressColumns.owner, required: true, cellClassName: 'py-2', render: (address) => <OwnerCell address={address} /> },
    { id: 'place', label: T.addressColumns.place, primary: true, cellClassName: 'py-2', render: (address) => nameOf(address.currentPlaceId) },
    {
      id: 'decision',
      label: T.addressColumns.decision,
      primary: true,
      cellClassName: 'py-2',
      render: (address) => <DecisionCell address={address} nameOf={nameOf} onDecide={onDecide === null ? null : () => onDecide(address)} />,
    },
  ];
  const preference = useCollectionViewPreference({ storageKey: viewPreferenceKey('mdm.sucesiones.direcciones', session.userId), columns });
  return <CollectionView label={T.addresses} rows={items} rowKey={(address) => address.reviewId} columns={columns} preference={preference} rowHeader rowClassName={TABLE_STYLES.rowTwoLines} />;
}

/** SU-07: guarda qué hacer con la dirección. La dirección sigue igual hasta que se corrige en su ficha. */
function DecideDialog({ successionId, address, nameOf, onClose }: { readonly successionId: string; readonly address: AffectedAddress; readonly nameOf: NameOf; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const cache = useGeoChangeCache();
  const snackbar = useSnackbar();
  const [choice, setChoice] = useState(address.candidatePlaceIds[0] ?? KEEP);
  const [reason, setReason] = useState('');
  const submit = useGeoWrite({
    operation: 'SU-07',
    write: () =>
      gateway.resolveAffectedAddress(
        successionId,
        address.reviewId,
        { decision: choice === KEEP ? 'Keep' : 'Reassign', targetPlaceId: choice === KEEP ? null : choice, reason: reason.trim() === '' ? null : reason.trim() },
        address.version,
      ),
    onSaved: async () => {
      await cache.afterSuccession();
      snackbar.show({ text: T.decided });
      onClose();
    },
  });
  const options = [...address.candidatePlaceIds.map((placeId) => ({ value: placeId, label: T.moveTo(nameOf(placeId)) })), { value: KEEP, label: T.keep }];
  return (
    <ConfirmDialog
      title={T.decideTitle(address.code)}
      confirmLabel={C.save}
      tone="primary"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void cache.afterSuccession().then(onClose)} onDiscard={onClose} conflictText={C.conflict} context={{ notFoundSubject: 'la sucesión' }} />}
    >
      <p>{T.decideBody}</p>
      <RadioGroup legend={T.decisionLegend} options={options} value={choice} onChange={setChoice} readOnly={submit.pending} />
      <TextAreaField label={C.reason} value={reason} max={REASON_MAX} currentValue={reason} readOnly={submit.pending} onChange={(event) => setReason(event.target.value)} />
    </ConfirmDialog>
  );
}

/** Se decide desde que la sucesión se aprueba; antes la lista solo informa. */
function canDecideOn({ status }: Succession): boolean {
  return status === 'Approved' || status === 'Applied';
}

/** Direcciones de la empresa que apuntan a un lugar que cambia (SU-06): se listan y se deciden; ninguna cambia sola. */
export function AffectedAddresses({ succession }: { readonly succession: Succession }) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const [filter, setFilter] = useState<AddressReviewStatus | null>(null);
  const [deciding, setDeciding] = useState<AffectedAddress | null>(null);
  const result = useInfiniteQuery(geoChangeQueries.affectedAddresses(gateway, session.role, succession.id, filter));
  const items = result.data?.pages.flatMap((page) => page.items);
  const nameOf = namesOf(succession);
  const canDecide = session.can('establishment.maintain') && canDecideOn(succession);
  return (
    <section aria-labelledby="succession-addresses" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
      <h2 id="succession-addresses" className="text-title-large">{T.addresses}</h2>
      <p className="text-body-medium text-on-surface-variant">{T.addressesHelp}</p>
      <div>
        <ChoiceChip
          label={T.reviewFilter}
          options={ADDRESS_REVIEW_STATUSES.map((status) => ({ id: status, name: T.reviews[status] }))}
          value={filter}
          anyText={T.reviewAll}
          onChange={(value) => setFilter(ADDRESS_REVIEW_STATUSES.find((status) => status === value) ?? null)}
        />
      </div>
      {result.isFetching && <LoadingBar subject={T.addressesSubject} />}
      {result.isError && <LoadError subject={T.addressesSubject} error={result.error} onRetry={() => void result.refetch()} />}
      {items?.length === 0 && <EmptyState icon="info" title={filter === null ? T.addressesEmpty : T.addressesEmptyFilter} />}
      {items !== undefined && items.length > 0 && <AddressesTable items={items} nameOf={nameOf} onDecide={canDecide ? setDeciding : null} />}
      {result.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outlined" disabled={result.isFetchingNextPage} onClick={() => void result.fetchNextPage()}>{result.isFetchingNextPage ? C.loading : C.loadMore}</Button>
        </div>
      )}
      {deciding !== null && <DecideDialog successionId={succession.id} address={deciding} nameOf={nameOf} onClose={() => setDeciding(null)} />}
    </section>
  );
}

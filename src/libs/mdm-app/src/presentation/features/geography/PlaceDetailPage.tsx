import type { OfficialCode, Place, PlaceStatus } from '@mdm/contracts';
import { EmptyState, Button, LoadError, LoadingBar, Skeleton, formatCivilDate, useDocumentTitle } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { usePlaceCache, type PlaceCache } from '../../../application/place-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { MDM_TITLE_SUFFIX, GEOGRAPHY_PATH, placePath, successionPath } from '../../mdm-roots.ts';
import { canMovePlace } from '../../../domain/place-edit-form.ts';
import { AddPlaceCodeSheet, CorrectPlaceNameSheet } from './PlaceEditDialogs.tsx';
import { ExpirePlaceCodeDialog, TogglePlaceDialog } from './PlaceStatusDialogs.tsx';
import { GeoReferenceSheet, MovePlaceSheet } from './PlaceMoveGeoSheets.tsx';
import { SUCCESSION_TEXTS as S, GEO_CHANGE_TEXTS as C } from './change-texts.ts';
import { PlaceNamesPanel } from './PlaceNamesPanel.tsx';
import { SuccessionStatusTag } from './SuccessionStatusTag.tsx';
import { PlaceEstablishmentsPanel } from './PlaceEstablishmentsPanel.tsx';
import { PLACE_TYPE_NAME, useLevelLabel, useSchemeName } from './place-display.ts';
import { GEOGRAPHY_FICHA_TEXTS as F, GEOGRAPHY_LIST_TEXTS as L, PLACE_EDIT_TEXTS as E, PLACE_GEOREF_TEXTS as G, PLACE_MOVE_TEXTS as M, PLACE_STATUS_TEXTS } from './texts.ts';

/** Se lee al pintar (no al importar): el texto sigue el idioma actual. */
function placeStatus(status: PlaceStatus): { readonly text: string; readonly tone: 'ready' | 'quiet' | 'outline'; readonly icon: 'check_circle' | 'pause' | 'history' } {
  if (status === 'Active') return { text: PLACE_STATUS_TEXTS.active, tone: 'ready', icon: 'check_circle' };
  if (status === 'Inactive') return { text: PLACE_STATUS_TEXTS.inactive, tone: 'quiet', icon: 'pause' };
  return { text: PLACE_STATUS_TEXTS.historical, tone: 'outline', icon: 'history' };
}

function OfficialCodes({ place, canMaintain, canApprove, onExpire }: { readonly place: Place; readonly canMaintain: boolean; readonly canApprove: boolean; readonly onExpire: (code: OfficialCode) => void }) {
  const schemeName = useSchemeName();
  if (place.codes.length === 0) return <EmptyState icon="info" title={F.noCodes} />;
  return (
    <ul className="divide-y divide-outline-variant">
      {place.codes.map((code) => {
        const canExpire = code.isCurrent && canMaintain && (!code.isCanonical || canApprove);
        const label = `${schemeName(code.schemeCode)} ${code.value}`;
        return (
          <li key={code.codeId} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className="flex flex-col">
              <span className="text-body-medium-emphasized">
                {label}
                {code.isCanonical && <span className="ms-2 text-body-small text-on-surface-variant">({F.principal})</span>}
              </span>
              <span className="text-body-small text-on-surface-variant">
                {code.authority} · {code.validFrom !== null && `${formatCivilDate(code.validFrom)} — `}
                {code.validTo === null ? F.currentCode : formatCivilDate(code.validTo)}
              </span>
            </span>
            {canExpire && (
              <Button variant="text" aria-label={`${E.expireCode} ${label}`} onClick={() => onExpire(code)}>
                {E.expireCode}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function GeoReferencePanel({ place, canMaintain, onEdit }: { readonly place: Place; readonly canMaintain: boolean; readonly onEdit: () => void }) {
  const point = place.geoReference;
  return (
    <section aria-labelledby="place-georef-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="place-georef-heading" className="text-title-large">{G.heading}</h2>
        {canMaintain && place.status !== 'Historical' && <Button variant="outlined" onClick={onEdit}>{point === null ? G.set : G.correct}</Button>}
      </div>
      {point === null ? (
        <p className="text-body-medium text-on-surface-variant">{G.none}</p>
      ) : (
        <dl className="grid gap-3 medium:grid-cols-3">
          <div><dt className="text-label-medium text-on-surface-variant">{F.coordinates}</dt><dd className="text-body-large">{G.coordinates(point.latitude, point.longitude)}</dd></div>
          <div><dt className="text-label-medium text-on-surface-variant">{G.precision}</dt><dd className="text-body-large">{G.precisions[point.precision]}</dd></div>
          <div>
            <dt className="text-label-medium text-on-surface-variant">{G.source}</dt>
            <dd className="text-body-large">{point.source.code}{point.source.version === null ? '' : ` ${point.source.version}`}<span className="ms-2 text-body-small text-on-surface-variant">{G.license[point.license.redistribution]}</span></dd>
          </div>
        </dl>
      )}
    </section>
  );
}

function PlaceHierarchy({ place }: { readonly place: Place }) {
  const levelLabel = useLevelLabel([place.countryCode]);
  const schemeName = useSchemeName();
  if (place.ancestors.length === 0) return <p className="text-body-medium text-on-surface-variant">{F.noAncestors}</p>;
  return (
    <ol className="flex flex-col gap-2">
      {place.ancestors.map((ancestor) => (
        <li key={ancestor.id}>
          <span className="me-2 text-body-small text-on-surface-variant">{levelLabel(place.countryCode, ancestor.level)}</span>
          <Link className="text-primary underline underline-offset-4" to={placePath(ancestor.id)}>{ancestor.officialName}</Link>
          <span className="ms-2 text-body-small text-on-surface-variant">{ancestor.canonicalCode === null ? '' : `${schemeName(ancestor.canonicalCode.schemeCode)} ${ancestor.canonicalCode.value}`}</span>
        </li>
      ))}
    </ol>
  );
}

/** Sucesiones en las que participa el lugar, con su papel y su estado. */
function PlaceSuccessions({ place }: { readonly place: Place }) {
  return (
    <section aria-labelledby="place-successions-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
      <h2 id="place-successions-heading" className="text-title-large">{C.successions}</h2>
      {place.successions.length === 0 ? (
        <p className="text-body-medium text-on-surface-variant">{S.placeNone}</p>
      ) : (
        <ul className="divide-y divide-outline-variant">
          {place.successions.map((item) => (
            <li key={item.successionId} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="flex flex-col">
                <Link className="text-body-medium-emphasized text-primary underline-offset-4 hover:underline" to={successionPath(item.successionId)}>{S.types[item.type]}</Link>
                <span className="text-body-small text-on-surface-variant">{S.roles[item.role]} · {formatCivilDate(item.effectiveOn)}</span>
              </span>
              <SuccessionStatusTag status={item.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function usePlace() {
  const { placeId = '' } = useParams();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  return useQuery({
    queryKey: ['mdm', session.role, 'geo', 'place', placeId],
    queryFn: ({ signal }) => gateway.getPlace(placeId, { signal }),
    enabled: placeId.length > 0,
  });
}

type Editing =
  | { readonly kind: 'none' }
  | { readonly kind: 'name' }
  | { readonly kind: 'add-code' }
  | { readonly kind: 'move' }
  | { readonly kind: 'geo-reference' }
  | { readonly kind: 'toggle'; readonly action: 'deactivate' | 'reactivate' }
  | { readonly kind: 'expire'; readonly code: OfficialCode };

/** Acciones de mantenimiento del lugar: solo las que el rol puede hacer (el servidor decide; ocultar no es control). */
function PlaceActions({ place, canMaintain, canApprove, onEdit }: { readonly place: Place; readonly canMaintain: boolean; readonly canApprove: boolean; readonly onEdit: (next: Editing) => void }) {
  if (!canMaintain) return <p className="max-w-prose text-right text-body-small text-on-surface-variant">{E.forbiddenHint}</p>;
  const editable = place.status !== 'Historical';
  const movable = canMovePlace(place);
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        {editable && <Button variant="outlined" onClick={() => onEdit({ kind: 'name' })}>{E.correctName}</Button>}
        {editable && <Button variant="outlined" onClick={() => onEdit({ kind: 'add-code' })}>{E.addCode}</Button>}
        {movable && canApprove && place.childCount === 0 && <Button variant="outlined" onClick={() => onEdit({ kind: 'move' })}>{M.action}</Button>}
        {place.status === 'Active' && <Button variant="text" onClick={() => onEdit({ kind: 'toggle', action: 'deactivate' })}>{E.deactivate}</Button>}
        {place.status === 'Inactive' && <Button variant="text" onClick={() => onEdit({ kind: 'toggle', action: 'reactivate' })}>{E.reactivate}</Button>}
      </div>
      {movable && canApprove && place.childCount > 0 && <p className="max-w-prose text-right text-body-small text-on-surface-variant">{M.hasChildrenHint(place.officialName, place.childCount)}</p>}
      {movable && !canApprove && <p className="max-w-prose text-right text-body-small text-on-surface-variant">{M.forbiddenHint}</p>}
    </div>
  );
}

/** De la cabecera, `mdm-api` solo sirve corregir el nombre oficial (PL-05), y no el de un país ni el de un puerto, que llegan de su fuente (D-079). */
function isNameable(place: Place): boolean {
  return place.status !== 'Historical' && (place.type === 'AdministrativeDivision' || place.type === 'Locality');
}

function ServedPlaceActions({ place, onEdit }: { readonly place: Place; readonly onEdit: (next: Editing) => void }) {
  return isNameable(place) ? <Button variant="outlined" onClick={() => onEdit({ kind: 'name' })}>{E.correctName}</Button> : null;
}

function EditDialog({ editing, place, cache, onClose }: { readonly editing: Editing; readonly place: Place; readonly cache: PlaceCache; readonly onClose: () => void }) {
  const schemeName = useSchemeName();
  switch (editing.kind) {
    case 'none':
      return null;
    case 'name':
      return <CorrectPlaceNameSheet place={place} cache={cache} onClose={onClose} />;
    case 'add-code':
      return <AddPlaceCodeSheet place={place} cache={cache} onClose={onClose} />;
    case 'move':
      return <MovePlaceSheet place={place} cache={cache} onClose={onClose} />;
    case 'geo-reference':
      return <GeoReferenceSheet place={place} cache={cache} onClose={onClose} />;
    case 'toggle':
      return <TogglePlaceDialog place={place} action={editing.action} cache={cache} onClose={onClose} />;
    case 'expire':
      return <ExpirePlaceCodeDialog place={place} code={editing.code} schemeName={schemeName(editing.code.schemeCode)} cache={cache} onClose={onClose} />;
  }
}

function PlaceData({ place }: { readonly place: Place }) {
  const countryNameOf = useCountryName();
  const schemeName = useSchemeName();
  const canonical = place.canonicalCode;
  return (
    <dl className="grid gap-3 medium:grid-cols-2">
      <div><dt className="text-label-medium text-on-surface-variant">{F.type}</dt><dd className="text-body-large">{PLACE_TYPE_NAME[place.type]}</dd></div>
      <div><dt className="text-label-medium text-on-surface-variant">{F.country}</dt><dd className="text-body-large">{countryNameOf(place.countryCode)}</dd></div>
      <div><dt className="text-label-medium text-on-surface-variant">{F.level}</dt><dd className="text-body-large">{place.levelLabel ?? F.levelNotApplicable}</dd></div>
      <div>
        <dt className="text-label-medium text-on-surface-variant">{F.officialCode}</dt>
        <dd className="text-body-large">
          {canonical === null ? '—' : canonical.value}
          {canonical !== null && <span className="ms-2 text-body-small text-on-surface-variant">{schemeName(canonical.schemeCode)}</span>}
        </dd>
      </div>
      <div><dt className="text-label-medium text-on-surface-variant">{F.validity}</dt><dd className="text-body-large">{place.validFrom !== null && `${formatCivilDate(place.validFrom)} · `}{place.validTo === null ? F.noEndDate : formatCivilDate(place.validTo)}</dd></div>
      <div>
        <dt className="text-label-medium text-on-surface-variant">{F.childrenCount}</dt>
        <dd className="text-body-large">
          {place.childCount}
          {place.childCount > 0 && (
            <Link className="ms-3 text-body-medium text-primary underline-offset-4 hover:underline" to={`${GEOGRAPHY_PATH}?country=${encodeURIComponent(place.countryCode)}&parent=${encodeURIComponent(place.id)}`}>
              {L.viewChildren(place.childCount)}
            </Link>
          )}
        </dd>
      </div>
    </dl>
  );
}

export function PlaceDetailPage() {
  const inApi = useInPartyApiArea();
  const result = usePlace();
  const session = useMdmSession();
  const { placeId = '' } = useParams();
  const cache = usePlaceCache(placeId);
  const [editing, setEditing] = useState<Editing>({ kind: 'none' });
  useDocumentTitle(result.data?.officialName ?? F.placeTitle, MDM_TITLE_SUFFIX);

  if (result.isError) return <LoadError subject={F.placeSubject} error={result.error} onRetry={() => void result.refetch()} />;
  if (result.data === undefined) return <div className="flex flex-col gap-3"><LoadingBar subject={F.loadingPlace} /><Skeleton className="h-12 w-full" /><Skeleton className="h-40 w-full" /></div>;

  const place = result.data;
  const status = placeStatus(place.status);
  const canMaintain = session.can('geography.maintain');
  const close = (): void => setEditing({ kind: 'none' });
  return (
    <div className="flex flex-col gap-5">
      <BackLink to={GEOGRAPHY_PATH}>{F.backToGeography}</BackLink>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-headline-small">{place.officialName}</h1>
          <p className="mt-1 text-body-medium text-on-surface-variant">{place.displayPath}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <StatusTag {...status} size="regular" />
          {inApi && canMaintain ? <ServedPlaceActions place={place} onEdit={setEditing} /> : <PlaceActions place={place} canMaintain={canMaintain} canApprove={session.can('geography.approve')} onEdit={setEditing} />}
        </div>
      </header>

      <section aria-labelledby="place-general-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
        <h2 id="place-general-heading" className="text-title-large">{F.placeData}</h2>
        <PlaceData place={place} />
      </section>

      <section aria-labelledby="place-codes-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
        <h2 id="place-codes-heading" className="text-title-large">{F.officialCodes}</h2>
        <OfficialCodes place={place} canMaintain={canMaintain && !inApi} canApprove={session.can('geography.approve')} onExpire={(code) => setEditing({ kind: 'expire', code })} />
      </section>

      <PlaceNamesPanel place={place} cache={cache} canMaintain={canMaintain} />

      <GeoReferencePanel place={place} canMaintain={canMaintain && !inApi} onEdit={() => setEditing({ kind: 'geo-reference' })} />

      <PlaceSuccessions place={place} />

      {!inApi && <PlaceEstablishmentsPanel placeId={place.id} placeName={place.officialName} />}

      <section aria-labelledby="place-hierarchy-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
        <h2 id="place-hierarchy-heading" className="text-title-large">{F.hierarchy}</h2>
        <PlaceHierarchy place={place} />
      </section>
      <EditDialog editing={editing} place={place} cache={cache} onClose={close} />
    </div>
  );
}

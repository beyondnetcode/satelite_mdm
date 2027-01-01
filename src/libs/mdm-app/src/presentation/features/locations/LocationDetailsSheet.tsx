import type { SiteLocation, SiteLocationIdentifier } from '@mdm/contracts';
import { Button, DetailsSheet, LoadError, SkeletonRows, formatCivilDate } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { siteLocationQueries } from '../../../application/site-location-queries.ts';
import { AuditStamp } from '../../common/AuditStamp.tsx';
import { organizationPath, placePath } from '../../mdm-roots.ts';
import { siteLabel } from './LocationPicker.tsx';
import { LocationStatus } from './LocationStatus.tsx';
import { PointCredit } from './PointProposals.tsx';
import { LOCATION_TEXTS as T, PRECISION_NAMES, SCHEME_NAMES } from './texts.ts';

function validityText(from: string, to: string | null): string {
  return `${formatCivilDate(from)} – ${to === null ? T.noEnd : formatCivilDate(to)}`;
}

function PlaceLink({ location }: { readonly location: SiteLocation }) {
  if (location.geoPlace === null) return T.noData;
  return (
    <Link to={placePath(location.geoPlace.id)} className="text-primary underline">
      {location.geoPlace.officialName}
    </Link>
  );
}

function Point({ location: { point } }: { readonly location: SiteLocation }) {
  if (point === null) return T.noData;
  return (
    <span className="flex flex-col gap-1">
      {`${String(point.latitude)}, ${String(point.longitude)} · ${PRECISION_NAMES[point.precision]}`}
      {point.license !== null && <PointCredit license={point.license} />}
    </span>
  );
}

function detailItems(location: SiteLocation, typeName: string, countryName: string): ReadonlyArray<{ readonly label: string; readonly value: ReactNode }> {
  return [
    { label: T.code, value: location.code },
    { label: T.type, value: typeName },
    { label: T.status, value: <LocationStatus item={location} /> },
    { label: T.country, value: countryName },
    { label: T.place, value: <PlaceLink location={location} /> },
    { label: T.address, value: location.address === null ? T.noData : location.address.formattedLines.join(', ') },
    { label: T.point, value: <Point location={location} /> },
    ...(location.parent === null ? [] : [{ label: T.parent, value: siteLabel(location.parent) }]),
    { label: T.validity, value: validityText(location.validFrom, location.validTo) },
    { label: T.createdAt, value: <AuditStamp at={location.createdAt} by={location.createdBy} /> },
    ...(location.updatedAt === null ? [] : [{ label: T.updatedAt, value: <AuditStamp at={location.updatedAt} by={location.updatedBy} /> }]),
  ];
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2 pt-6">
      <h3 id={id} className="text-title-small">
        {title}
      </h3>
      {children}
    </section>
  );
}

type OnEnd = (identifier: SiteLocationIdentifier) => void;

/** Cómo se llama lo que da el código. Un sistema que el catálogo no tiene, o que no se pudo leer, no se nombra. */
function useSchemeName(identifiers: readonly SiteLocationIdentifier[]): (identifier: SiteLocationIdentifier) => string {
  const gateway = useMdmGateway();
  const systems = useQuery({ ...mdmQueries.externalSystems(gateway), enabled: identifiers.some((item) => item.externalSystemId !== null) });
  return ({ scheme, externalSystemId }) => systems.data?.items.find((system) => externalSystemId !== null && system.id === externalSystemId)?.name ?? SCHEME_NAMES[scheme];
}

/** Todos sus códigos, también los terminados: cada uno con su tipo y sus fechas. */
function Identifiers({ location, onEnd }: { readonly location: SiteLocation; readonly onEnd: OnEnd | null }) {
  const schemeNameOf = useSchemeName(location.identifiers);
  if (location.identifiers.length === 0) return <p className="text-body-medium text-on-surface-variant">{T.noIdentifiers}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {location.identifiers.map((item) => (
        <li key={item.identifierId} className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex min-w-0 flex-col">
            <span className="text-body-large tabular-nums break-words">{item.value}</span>
            <span className="text-body-small text-on-surface-variant">
              {`${schemeNameOf(item)} · ${validityText(item.validFrom, item.validTo)}`}
              {item.isCurrent || item.validTo === null ? '' : ` · ${T.ended}`}
            </span>
          </span>
          {onEnd !== null && item.validTo === null && (
            <Button aria-label={T.endIdentifierOf(item.value)} onClick={() => onEnd(item)}>
              {T.endIdentifier}
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Uses({ locationId }: { readonly locationId: string }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const uses = useQuery(siteLocationQueries.uses(gateway, role, locationId));
  if (uses.isError) return <LoadError subject={T.usesSubject} error={uses.error} onRetry={() => void uses.refetch()} />;
  if (uses.data === undefined) return <SkeletonRows count={2} rowClassName="h-6 w-full" />;
  if (uses.data.items.length === 0) return <p className="text-body-medium text-on-surface-variant">{T.noUses}</p>;
  return (
    <ul className="flex flex-col gap-1">
      {uses.data.items.map((use) => (
        <li key={use.id}>
          <Link to={`${organizationPath(use.partyId)}?section=establishments`} className="text-primary underline">
            {T.usedBy(use.partyLegalName, use.code, use.name)}
          </Link>
          {use.kind === 'FILLING_SITE' && <span className="text-body-small text-on-surface-variant">{` · ${T.useFillingSite}`}</span>}
          {!use.isActive && <span className="text-body-small text-on-surface-variant">{` · ${T.useInactive}`}</span>}
        </li>
      ))}
    </ul>
  );
}

interface Props {
  readonly locationId: string;
  readonly code: string;
  readonly typeNameOf: (code: string) => string;
  /** `null`: sin permiso para terminarlos. */
  readonly onEnd: ((location: SiteLocation, identifier: SiteLocationIdentifier) => void) | null;
  readonly onClose: () => void;
}

/** Ficha del sitio (LO-03) con sus identificadores y quién lo usa. Se lee al abrirla. */
export function LocationDetailsSheet({ locationId, code, typeNameOf, onEnd, onClose }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const countryNameOf = useCountryName();
  const detail = useQuery(siteLocationQueries.item(gateway, role, locationId));
  const location = detail.data;
  if (location === undefined) {
    return (
      <DetailsSheet title={T.detail(code)} items={[]} onClose={onClose}>
        {detail.isError ? <LoadError subject={T.detailSubject} error={detail.error} onRetry={() => void detail.refetch()} /> : <SkeletonRows count={6} rowClassName="h-10 w-full" />}
      </DetailsSheet>
    );
  }
  return (
    <DetailsSheet title={T.detail(location.code)} subtitle={location.name} items={detailItems(location, typeNameOf(location.locationTypeCode), countryNameOf(location.countryCode))} onClose={onClose}>
      <Section title={T.identifiers}>
        <Identifiers location={location} onEnd={onEnd === null ? null : (identifier) => onEnd(location, identifier)} />
      </Section>
      <Section title={T.uses}>
        <Uses locationId={location.id} />
      </Section>
    </DetailsSheet>
  );
}

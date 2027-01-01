import type { Country, PlaceStatus, TerritorialSchema } from '@mdm/contracts';
import { EmptyState, Button, LoadError, LoadingBar, Skeleton, useDocumentTitle } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useCountryCache } from '../../../application/geo-catalog-writes.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { BackLink } from '../../common/BackLink.tsx';
import { StatusTag } from '../../common/StatusTag.tsx';
import { GEOGRAPHY_PATH, MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { describePostalCodePattern, useSchemeName } from './place-display.ts';
import { COUNTRY_EDIT_TEXTS as E, GEOGRAPHY_FICHA_TEXTS as F, PLACE_STATUS_TEXTS, TERRITORIAL_CHANGE_TEXTS as C } from './texts.ts';
import { TerritorialSchemaSheet } from './TerritorialSchemaSheet.tsx';
import { CountryAddressFormat, CountryCodeSchemes } from './CountryConfiguration.tsx';
import { CountryStatusDialog, RenameCountrySheet } from './CountryEditDialogs.tsx';

/** Estado del país (UI-MDM-002 §2.1): para `Country`, `Historical` se dice «Retirado». El texto lleva el significado. */
function countryStatus(status: PlaceStatus): { readonly text: string; readonly tone: 'ready' | 'quiet' | 'outline'; readonly icon: 'check_circle' | 'pause' | 'cancel' } {
  if (status === 'Active') return { text: PLACE_STATUS_TEXTS.active, tone: 'ready', icon: 'check_circle' };
  if (status === 'Inactive') return { text: PLACE_STATUS_TEXTS.inactive, tone: 'quiet', icon: 'pause' };
  return { text: PLACE_STATUS_TEXTS.retired, tone: 'outline', icon: 'cancel' };
}

/** El diálogo abierto de la ficha: uno a la vez. */
type CountryEditing = { readonly kind: 'none' } | { readonly kind: 'schema' } | { readonly kind: 'rename' } | { readonly kind: 'status'; readonly action: 'deactivate' | 'reactivate' };

/**
 * Acciones de la ficha del país (US-GEO-024): «Cambiar nombre» con `geo.approve` (CO-04) y desactivar o reactivar con
 * `geo.maintain` (PL-09, PL-10 sobre el lugar país). Un país retirado no se edita. Ocultar no es control: decide el servidor.
 */
function CountryActions({ country, canApprove, canMaintain, onEdit }: { readonly country: Country; readonly canApprove: boolean; readonly canMaintain: boolean; readonly onEdit: (next: CountryEditing) => void }) {
  if (country.status === 'Historical' || (!canApprove && !canMaintain)) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {canApprove && <Button variant="outlined" onClick={() => onEdit({ kind: 'rename' })}>{E.rename}</Button>}
      {canMaintain && country.status === 'Active' && <Button variant="text" onClick={() => onEdit({ kind: 'status', action: 'deactivate' })}>{E.deactivate}</Button>}
      {canMaintain && country.status === 'Inactive' && <Button variant="text" onClick={() => onEdit({ kind: 'status', action: 'reactivate' })}>{E.reactivate}</Button>}
    </div>
  );
}

function PostalCodeLine({ schema }: { readonly schema: TerritorialSchema }) {
  if (!schema.usesPostalCode) return <p className="text-body-medium">{F.postalNo}</p>;
  const words = describePostalCodePattern(schema.postalCodePattern);
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body-medium">{words === null ? F.postalCustom : F.postalFormat(words)}</p>
      {schema.postalCodePattern !== null && words === null && (
        <p className="text-body-small text-on-surface-variant">{F.technicalDetail}: <code>{schema.postalCodePattern}</code></p>
      )}
    </div>
  );
}

function SchemaDetails({ schema }: { readonly schema: TerritorialSchema }) {
  const schemeName = useSchemeName();
  return (
    <div className="flex flex-col gap-3">
      <PostalCodeLine schema={schema} />
      {schema.levels.length === 0 ? <EmptyState icon="info" title={F.noLevels} /> :
        <ol aria-label={F.levelsHeading} className="flex flex-col gap-2">
          {schema.levels.map((level) => (
            <li key={level.order} className="flex flex-wrap items-baseline justify-between gap-2 rounded-md bg-surface-container-low p-3">
              <span className="text-body-medium-emphasized">{level.order}. {level.localLabel}{level.isAddressLevel ? ` · ${F.addressLevel.toLocaleLowerCase('es')}` : ''}</span>
              <span className="text-body-small text-on-surface-variant">
                {level.placeCount === 0 ? F.levelNoPlaces : F.levelPlaces(level.placeCount)} · {schemeName(level.canonicalSchemeCode)}
                <span className="ms-1">({level.canonicalLabel})</span>
              </span>
            </li>
          ))}
        </ol>}
    </div>
  );
}

/** «Definir» si aún no hay escalera; «Cambiar» cuando ya se leyó (el cambio parte de la versión vigente). */
function schemaActionLabel(declared: boolean, loaded: boolean): string | null {
  if (!declared) return C.defineAction;
  return loaded ? C.action : null;
}

/** `mdm-api` activa y desactiva el país, pero aún no cambia su nombre (CO-04) ni declara su escalera (CO-06): ahí no se ofrecen. */
function CountryHeader({ country, onEdit }: { readonly country: Country; readonly onEdit: (next: CountryEditing) => void }) {
  const session = useMdmSession();
  const inApi = useInPartyApiArea();
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-headline-small">{country.officialName}</h1>
        {country.englishName !== null && <p lang="en" className="mt-1 text-body-medium text-on-surface-variant">{country.englishName}</p>}
      </div>
      <div className="flex flex-col items-end gap-2">
        <StatusTag {...countryStatus(country.status)} size="regular" />
        <CountryActions country={country} canApprove={!inApi && session.can('geography.approve')} canMaintain={session.can('geography.maintain')} onEdit={onEdit} />
      </div>
    </header>
  );
}

/** El diálogo abierto de la ficha del país, si lo hay. */
function CountryDialog({ editing, country, schema, onClose }: { readonly editing: CountryEditing; readonly country: Country; readonly schema: TerritorialSchema | undefined; readonly onClose: () => void }) {
  const cache = useCountryCache(country.alpha2);
  switch (editing.kind) {
    case 'none':
      return null;
    case 'schema':
      return <TerritorialSchemaSheet countryCode={country.alpha2} countryName={country.officialName} current={schema} onClose={onClose} />;
    case 'rename':
      return <RenameCountrySheet country={country} cache={cache} onClose={onClose} />;
    case 'status':
      return <CountryStatusDialog country={country} action={editing.action} cache={cache} onClose={onClose} />;
  }
}

export function CountryDetailPage() {
  const inApi = useInPartyApiArea();
  const { countryCode = '' } = useParams();
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const [editing, setEditing] = useState<CountryEditing>({ kind: 'none' });
  const country = useQuery({
    queryKey: ['mdm', session.role, 'geo', 'country', countryCode],
    queryFn: ({ signal }) => gateway.getCountry(countryCode, { signal }),
    enabled: countryCode.length > 0,
  });
  const schema = useQuery({
    queryKey: ['mdm', session.role, 'geo', 'territorial-schema', countryCode],
    queryFn: ({ signal }) => gateway.getTerritorialSchema(countryCode, { signal }),
    enabled: country.data?.territorialSchema.declared === true,
  });
  useDocumentTitle(country.data?.officialName ?? F.countryTitle, MDM_TITLE_SUFFIX);

  if (country.isError) return <LoadError subject={F.countrySubject} error={country.error} onRetry={() => void country.refetch()} />;
  if (country.data === undefined) return <div className="flex flex-col gap-3"><LoadingBar subject={F.loadingCountry} /><Skeleton className="h-12 w-full" /><Skeleton className="h-40 w-full" /></div>;

  const item = country.data;
  const schemaAction = inApi ? null : schemaActionLabel(item.territorialSchema.declared, schema.data !== undefined && !schema.isFetching);
  return (
    <div className="flex flex-col gap-5">
      <BackLink to={GEOGRAPHY_PATH}>{F.backToGeography}</BackLink>
      <CountryHeader country={item} onEdit={setEditing} />
      <section aria-labelledby="country-codes-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
        <h2 id="country-codes-heading" className="text-title-large">{F.identification}</h2>
        <dl className="grid gap-3 medium:grid-cols-3">
          <div><dt className="text-label-medium text-on-surface-variant">{F.isoAlpha2}</dt><dd className="text-body-large">{item.alpha2}</dd></div>
          <div><dt className="text-label-medium text-on-surface-variant">{F.isoAlpha3}</dt><dd className="text-body-large">{item.alpha3}</dd></div>
          <div><dt className="text-label-medium text-on-surface-variant">{F.isoNumeric}</dt><dd className="text-body-large">{item.numeric}</dd></div>
        </dl>
      </section>
      <section aria-labelledby="country-schema-heading" className="flex flex-col gap-3 rounded-md border border-outline-variant p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="country-schema-heading" className="text-title-large">{F.territorialPolicy}</h2>
          {session.can('geography.approve') && schemaAction !== null ? <Button variant="outlined" onClick={() => setEditing({ kind: 'schema' })}>{schemaAction}</Button> : null}
        </div>
        {schema.isError ? <LoadError subject={F.schemaSubject} error={schema.error} onRetry={() => void schema.refetch()} /> :
          schema.isFetching ? <Skeleton className="h-28 w-full" /> :
            schema.data !== undefined ? <SchemaDetails schema={schema.data} /> :
            <p className="text-body-medium text-on-surface-variant">{inApi ? F.noSchemaYet : F.noSchema}</p>}
      </section>
      <CountryCodeSchemes countryCode={item.alpha2} />
      <CountryAddressFormat countryCode={item.alpha2} />
      <section aria-labelledby="country-place-heading" className="flex flex-col gap-2 rounded-md border border-outline-variant p-4">
        <h2 id="country-place-heading" className="text-title-large">{F.catalog}</h2>
        <p className="text-body-medium text-on-surface-variant">{F.catalogIntro}</p>
        <Link className="w-fit text-primary underline-offset-4 hover:underline" to={`${GEOGRAPHY_PATH}?country=${encodeURIComponent(item.alpha2)}`}>{F.viewPlaces(item.officialName)}</Link>
      </section>
      <CountryDialog editing={editing} country={item} schema={schema.data} onClose={() => setEditing({ kind: 'none' })} />
    </div>
  );
}

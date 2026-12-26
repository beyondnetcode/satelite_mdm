import { ADDRESS_FIELDS, type AddressFormat, type CodeScheme } from '@mdm/contracts';
import { LoadError, Skeleton } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { StatusTag } from '../../common/StatusTag.tsx';
import { codeSchemePath } from '../../mdm-roots.ts';
import { GEOGRAPHY_FICHA_TEXTS as F } from './texts.ts';

/* Lo que MDM sabe de cómo se codifican los lugares y se escriben las direcciones de un país. */

const SECTION = 'flex flex-col gap-3 rounded-md border border-outline-variant p-4';

function SchemeRow({ scheme }: { readonly scheme: CodeScheme }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-container-low p-3">
      <span className="flex min-w-0 flex-col">
        <Link to={codeSchemePath(scheme.code)} className="w-fit text-body-medium-emphasized text-primary underline-offset-4 hover:underline">
          {scheme.name}
        </Link>
        <span className="text-body-small text-on-surface-variant">{`${F.schemeAuthority(scheme.authority)} · ${F.schemeCodes(scheme.codeCount)}`}</span>
      </span>
      <span className="flex flex-wrap gap-2">
        {scheme.isCanonical && <StatusTag tone="ready" icon="check_circle" text={F.schemeCanonical} />}
        {scheme.countryCode === null && <StatusTag tone="outline" icon="public" text={F.schemeGlobal} />}
      </span>
    </li>
  );
}

/** Primero los del país, y entre ellos el principal; después los que valen en todos. */
function rankOf(scheme: CodeScheme): number {
  if (scheme.countryCode === null) return 2;
  return scheme.isCanonical ? 0 : 1;
}

/** Sistemas de códigos del país y los comunes a todos, con su autoridad y cuántos códigos hay de verdad cargados. */
export function CountryCodeSchemes({ countryCode }: { readonly countryCode: string }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const schemes = useQuery({
    queryKey: ['mdm', role, 'geo', 'code-schemes', 'all'],
    queryFn: ({ signal }) => gateway.listCodeSchemes({ countryCode: null, appliesTo: null, includeInactive: true }, { signal }),
    staleTime: 10 * 60_000,
  });
  const own = schemes.data?.items.filter((scheme) => scheme.isActive && (scheme.countryCode === null || scheme.countryCode === countryCode)).toSorted((a, b) => rankOf(a) - rankOf(b) || a.name.localeCompare(b.name));
  return (
    <section aria-labelledby="country-schemes-heading" className={SECTION}>
      <h2 id="country-schemes-heading" className="text-title-large">
        {F.schemes}
      </h2>
      <p className="text-body-medium text-on-surface-variant">{F.schemesIntro}</p>
      {schemes.isError && <LoadError subject={F.schemesSubject} error={schemes.error} onRetry={() => void schemes.refetch()} />}
      {schemes.isPending && <Skeleton className="h-28 w-full" />}
      {own?.length === 0 && <p className="text-body-medium text-on-surface-variant">{F.noSchemes}</p>}
      {own !== undefined && own.length > 0 && (
        <ul aria-label={F.schemes} className="flex flex-col gap-2">
          {own.map((scheme) => (
            <SchemeRow key={scheme.code} scheme={scheme} />
          ))}
        </ul>
      )}
    </section>
  );
}

function FormatLines({ format }: { readonly format: AddressFormat }) {
  const required = ADDRESS_FIELDS.filter((field) => format.requiredFields.includes(field)).map((field) => format.labels[field]);
  return (
    <>
      <p className="text-body-medium text-on-surface-variant">{format.isGeneric ? F.addressFormatGeneric : F.addressFormatOwn}</p>
      <ol className="flex flex-col gap-1 rounded-md bg-surface-container-low p-3 text-body-large">
        {format.lineOrder.map((line) => (
          <li key={line.join('-')}>{line.map((field) => format.labels[field]).join(' · ')}</li>
        ))}
      </ol>
      <p className="text-body-small text-on-surface-variant">{`${F.addressRequired}: ${required.join(', ')}`}</p>
    </>
  );
}

/** En qué orden se escribe la dirección del país, cómo se llama cada parte y cuáles son obligatorias (CO-08). */
export function CountryAddressFormat({ countryCode }: { readonly countryCode: string }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const format = useQuery({
    queryKey: ['mdm', role, 'geo', 'address-format', countryCode],
    queryFn: ({ signal }) => gateway.getAddressFormat(countryCode, { signal }),
    retry: false,
  });
  return (
    <section aria-labelledby="country-address-heading" className={SECTION}>
      <h2 id="country-address-heading" className="text-title-large">
        {F.addressFormat}
      </h2>
      {format.isError && <LoadError subject={F.addressFormatSubject} error={format.error} onRetry={() => void format.refetch()} />}
      {format.isPending && <Skeleton className="h-20 w-full" />}
      {format.data !== undefined && <FormatLines format={format.data} />}
    </section>
  );
}

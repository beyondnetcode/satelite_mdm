import type { Establishment, Party, PartyClassification } from '@mdm/contracts';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useInPartyApiArea } from '../../../application/party-api.ts';
import { findActivePrincipal } from '../../../domain/establishment-form.ts';
import { locationPathText } from '../../../domain/location-form.ts';
import { organizationCountryOf } from '../../../domain/party-policy.ts';
import { AuditStamp } from '../../common/AuditStamp.tsx';
import { CountryLabel } from '../../common/CountryLabel.tsx';
import { PartyStatusTag } from '../../common/PartyStatusTag.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { ClassificationSection } from './ClassificationSection.tsx';
import { GENERAL_TEXTS as T, LOCATION_TEXTS as L } from './texts.ts';

function Field({ term, children }: { readonly term: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-body-small text-on-surface-variant">{term}</dt>
      <dd className="text-body-large break-words">{children}</dd>
    </div>
  );
}

function Hint({ children }: { readonly children: ReactNode }) {
  return <span className="block text-body-small text-on-surface-variant">{children}</span>;
}

/**
 * País de la organización: el de su ubicación (D-1057) o, sin ella, el derivado del identificador primario vigente
 * (D-1056), con la pista de dónde sale; sin ninguno, «Sin país» y cómo conseguirlo.
 */
function OrganizationCountry({ party }: { readonly party: Party }) {
  const countryNameOf = useCountryName();
  const country = organizationCountryOf(party);
  if (country === null) {
    return (
      <>
        {T.noCountry}
        <Hint>{T.noCountryHint}</Hint>
      </>
    );
  }
  const { code, origin } = country;
  return (
    <>
      <CountryLabel code={code} text={T.countryName(countryNameOf(code), code)} />
      <Hint>{origin === 'location' ? T.countryFromLocationHint : T.countryHint}</Hint>
    </>
  );
}

/** Valor de la ubicación: bandera, país y ruta («Perú · Lima › Lima › Miraflores»); sin ella, «Sin ubicación» y la pista. */
function LocationValue({ location }: { readonly location: Party['location'] }) {
  if (location === null) {
    return (
      <>
        <span className="block text-body-large">{L.none}</span>
        <Hint>{L.noneHint}</Hint>
      </>
    );
  }
  const path = locationPathText(location);
  return (
    <>
      <span className="block text-body-large break-words">
        <CountryLabel code={location.countryCode} text={L.value(location.countryName, path)} />
      </span>
      {path === '' && <Hint>{L.countryOnlyHint}</Hint>}
    </>
  );
}

/**
 * «Ubicación de la organización» (D-1057): país y lugar territorial propios, sin líneas de dirección, con «Editar
 * ubicación» (P-04). La acción sigue al comando de datos generales: sin permiso no se pinta; con la organización
 * suspendida queda bloqueada con su explicación visible.
 */
function LocationSection({ location, edit }: { readonly location: Party['location']; readonly edit: SectionAction | null }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex max-w-210 flex-col gap-2 border-t border-outline-variant pt-4">
      <h3 id={headingId} className="text-title-medium">
        {L.heading}
      </h3>
      <p className="text-body-small text-on-surface-variant">{L.help}</p>
      <div>
        <LocationValue location={location} />
      </div>
      <SectionToolbar action={edit} />
    </section>
  );
}

/**
 * Resumen de solo lectura de la sede principal activa (D-1056): nombre, líneas de la dirección y país, sin los niveles
 * territoriales, que se ven en la propia sede. «Ver sede» lleva a «Establecimientos».
 */
function PrincipalSite({ establishments }: { readonly establishments: readonly Establishment[] }) {
  const countryNameOf = useCountryName();
  const principal = findActivePrincipal(establishments, null);
  if (principal === undefined) {
    return (
      <>
        {T.noPrincipalSite}
        <Hint>{T.noPrincipalSiteHint}</Hint>
      </>
    );
  }
  const { address } = principal;
  return (
    <>
      <span className="block">{T.principalSiteName(principal.name, principal.code)}</span>
      <span className="block text-body-medium">{address.line2 === null ? address.line1 : `${address.line1}, ${address.line2}`}</span>
      <span className="block text-body-medium">
        <CountryLabel code={address.countryCode} text={countryNameOf(address.countryCode)} />
      </span>
      <Link to={{ search: '?seccion=establecimientos' }} className="mt-1 inline-flex min-h-6 items-center text-body-medium text-primary underline">
        {T.viewSite}
      </Link>
    </>
  );
}

/**
 * Sección «Datos generales» (UX-MDM-001 §5.4; UI-MDM-001 §3.3): pares etiqueta-valor, en dos columnas desde
 * `expanded`, con la auditoría (fecha, hora y usuario), el país de la organización y su domicilio principal (D-1056),
 * y debajo su clasificación (D-074) y su ubicación propia (D-1057). Los nombres se editan con «Editar nombres»; la ubicación, con «Editar
 * ubicación».
 */
export function GeneralDataPanel({
  party,
  editLocation = null,
  classify = null,
  onEndClassification = null,
}: {
  readonly party: Party;
  readonly editLocation?: SectionAction | null;
  /** «Clasificar» (P-30): `null` si no se ofrece. */
  readonly classify?: SectionAction | null;
  readonly onEndClassification?: ((classification: PartyClassification, trigger: HTMLElement) => void) | null;
}) {
  const inPartyApi = useInPartyApiArea();
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid max-w-210 gap-4 expanded:grid-cols-2">
        <Field term={T.type}>{T.organization}</Field>
        <Field term={T.code}>{party.code}</Field>
        <Field term={T.legalName}>{party.legalName}</Field>
        <Field term={T.tradeName}>{party.tradeName ?? '—'}</Field>
        <Field term={T.country}>
          <OrganizationCountry party={party} />
        </Field>
        <Field term={T.principalSite}>
          <PrincipalSite establishments={party.establishments} />
        </Field>
        <Field term={T.status}>
          <PartyStatusTag status={party.status} />
        </Field>
        <Field term={T.created}>
          <span className="text-body-small">
            <AuditStamp at={party.createdAt} by={party.createdBy} />
          </span>
        </Field>
        <Field term={T.updated}>
          <span className="text-body-small">{party.updatedAt === null ? '—' : <AuditStamp at={party.updatedAt} by={party.updatedBy} />}</span>
        </Field>
      </dl>
      <ClassificationSection classifications={party.classifications} classify={classify} onEnd={onEndClassification} />
      {!inPartyApi && <LocationSection location={party.location} edit={editLocation} />}
    </div>
  );
}

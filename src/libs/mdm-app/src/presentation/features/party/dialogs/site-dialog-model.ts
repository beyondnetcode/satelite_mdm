import { hasProblemCode, normalizeCode, type EstablishmentInput, type EstablishmentKind, type LocatedEstablishmentInput, type MdmErrorCode, type OpenEstablishmentRequest, type Place } from '@mdm/contracts';
import { useQuery } from '@tanstack/react-query';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { useMdmSession } from '../../../../application/session-context.ts';
import {
  ESTABLISHMENT_DRAFT_FIELDS,
  toEstablishmentInput,
  toLocatedEstablishmentInput,
  toOpenEstablishmentRequest,
  type DefaultPlace,
  type EstablishmentDraft,
  type EstablishmentDraftField,
  type PlaceSuggestion,
  type SiteRecord,
} from '../../../../domain/establishment-form.ts';
import type { FieldKind } from '../../../common/field-messages.ts';
import { problemSentence } from '../../../common/problem-text.ts';

/*
 * Modelo de D-MDM-05 «Abrir o editar establecimiento»: quién contiene la sede, cómo se pinta cada rechazo del servidor en su campo y
 * la propuesta de lugar desde el ubigeo guardado (U8). Sin presentación (G-1867).
 */

/** Abrir (P-18) o editar (P-19) un establecimiento. */
export type EstablishmentDialogMode = { readonly kind: 'open' } | { readonly kind: 'edit'; readonly establishment: SiteRecord };

/**
 * Quién contiene las sedes que se abren o editan: la organización (P-18, P-19) o un Tenant manual (API-MDM-001 1.0.0
 * T-14, T-16). El formulario, sus reglas y sus mensajes son los mismos; cambian la escritura, la caché y los `409`.
 */
export interface SiteOwner {
  /** Versión del agregado cargada al abrir: la que viaja en `If-Match`. */
  readonly version: number;
  readonly sites: readonly SiteRecord[];
  /** Lectura fresca del agregado («Recargar y revisar»). */
  readonly reload: () => Promise<{ readonly version: number; readonly sites: readonly SiteRecord[] }>;
  readonly afterWrite: () => Promise<void>;
  readonly open: (request: OpenEstablishmentRequest, ifMatch: number) => Promise<unknown>;
  readonly change: (siteId: string, input: EstablishmentInput, ifMatch: number) => Promise<unknown>;
  /** Abrir o cambiar con un sitio registrado (ADR-MDM-003); `null`: quien la contiene solo admite direcciones propias. */
  readonly located: {
    readonly open: (request: LocatedEstablishmentInput & { readonly code: string }, ifMatch: number) => Promise<unknown>;
    readonly change: (siteId: string, input: LocatedEstablishmentInput, ifMatch: number) => Promise<unknown>;
  } | null;
  /** Operaciones que se registran ante un error de programa (P-18 y P-19, T-14 y T-16). */
  readonly operations: { readonly open: string; readonly change: string };
  /** `409` de código repetido y de principal ocupado, que se pintan en su campo. */
  readonly conflicts: { readonly codeNotUnique: MdmErrorCode; readonly principalExists: MdmErrorCode };
  readonly texts: SiteDialogTexts;
  /** País con el que nace una sede nueva (D-1056): el de la organización o, si quien la contiene no tiene país, `FALLBACK_COUNTRY_CODE`. */
  readonly defaultCountryCode: string;
  /** De dónde sale `defaultCountryCode`: solo el país de la organización da pie al aviso de sede fuera del país. */
  readonly defaultCountryOrigin: DefaultCountryOrigin;
  /** Lugar con el que nace la cascada de una sede nueva (D-1057): el de la ubicación de la organización, o `null`. */
  readonly defaultPlace: DefaultPlace | null;
  /** Para qué sirve cada sede (D-074): solo las de una organización; las propias de un Tenant no lo llevan. */
  readonly offersPurposes: boolean;
}

/** `organization`: el país de la organización (su ubicación o su primario vigente); `fallback`: el de omisión (Tenant, o Party sin ninguno). */
export type DefaultCountryOrigin = 'organization' | 'fallback';

/** Lo que cambia en el diálogo según quién contiene la sede. */
export interface SiteDialogTexts {
  readonly openTitle: string;
  readonly editTitle: (code: string) => string;
  readonly opened: string;
  readonly codeHelp: string;
  readonly principalHelp: string;
}

/** Abre o cambia la sede con lo que se eligió: el sitio registrado o su propia dirección. */
export function writeSite(owner: SiteOwner, draft: EstablishmentDraft, { editing, version }: { readonly editing: SiteRecord | null; readonly version: number }): Promise<unknown> {
  if (owner.located !== null && draft.usesLocation) {
    return editing === null
      ? owner.located.open({ ...toLocatedEstablishmentInput(draft), code: normalizeCode(draft.code) }, version)
      : owner.located.change(editing.id, toLocatedEstablishmentInput(draft, editing.purposes), version);
  }
  return editing === null ? owner.open(toOpenEstablishmentRequest(draft), version) : owner.change(editing.id, toEstablishmentInput(draft, editing.purposes), version);
}

export type Errors = Partial<Record<EstablishmentDraftField, string>>;
export type TextFieldName = Exclude<EstablishmentDraftField, 'kindCode' | 'isPrincipal' | 'purposes' | 'geoPlaceId' | 'countryCode' | 'locationId'>;

export const KIND: Readonly<Record<EstablishmentDraftField, FieldKind>> = {
  code: 'establishmentCode',
  kindCode: 'kindCode',
  name: 'establishmentName',
  taxEstablishmentCode: 'taxEstablishmentCode',
  isPrincipal: 'establishmentCode',
  purposes: 'establishmentCode',
  line1: 'addressLine1',
  line2: 'addressLine2',
  geoPlaceId: 'geoPlace',
  locationId: 'registeredSite',
  city: 'addressCity',
  region: 'addressRegion',
  postalCode: 'postalCode',
  countryCode: 'addressCountry',
  reference: 'reference',
};

/** `422` del enlace con el lugar (§5.5) que se pintan en la cascada; `country_mismatch` y `country_unknown` van en el país. */
const GEO_PLACE_CODES = [
  'address.geo_place.not_found',
  'address.geo_place.not_active',
  'address.geo_place.not_address_level',
  'address.geo_place.required',
  'address.geo_place.text_mismatch',
] as const;

/** `422` del sitio registrado, que se pintan en su selector. */
const LOCATION_CODES = ['establishment.location_not_found', 'establishment.location_not_usable', 'establishment.location_without_address', 'establishment.location_required'] as const;

/** `422` del tipo de establecimiento y del enlace con el lugar: cada uno se pinta en su campo. */
export function catalogRejection(error: unknown): Errors | null {
  if (hasProblemCode(error, 'establishment.kind_unknown') || hasProblemCode(error, 'establishment.kind_not_supported')) {
    return { kindCode: problemSentence(error) };
  }
  if (LOCATION_CODES.some((code) => hasProblemCode(error, code))) return { locationId: problemSentence(error) };
  if (hasProblemCode(error, 'address.geo_place.country_mismatch') || hasProblemCode(error, 'address.country_unknown')) return { countryCode: problemSentence(error) };
  return GEO_PLACE_CODES.some((code) => hasProblemCode(error, code)) ? { geoPlaceId: problemSentence(error) } : null;
}

/** Campo del cuerpo de P-18/P-19 (`address.line1`) → campo del formulario. */
export function draftFieldOf(contractField: string): EstablishmentDraftField | undefined {
  const name = contractField.startsWith('address.') ? contractField.slice('address.'.length) : contractField;
  // Sin escalera, la ciudad viaja como `localityText` y la región como `administrativeAreaText` (0.34.0).
  const field = name === 'localityText' ? 'city' : name === 'administrativeAreaText' ? 'region' : name;
  return ESTABLISHMENT_DRAFT_FIELDS.find((candidate) => candidate === field);
}

/** Tipo vigente de la sede que se edita si ya no se asigna a sedes nuevas (O16: «Sede principal» se retiró), o `null`. */
export function retiredKindOf(editing: SiteRecord | null, kinds: readonly EstablishmentKind[]): string | null {
  return editing !== null && kinds.some((kind) => kind.code === editing.kindCode && !kind.isSupported) ? editing.kindCode : null;
}

/** Texto de la dirección anterior de una sede sin lugar, o `null`. */
export function previousAddressText(draft: EstablishmentDraft): string | null {
  const { ubigeo, department, province, district } = draft.previousText;
  const parts = [district, province, department, ubigeo].filter((part): part is string => part !== null && part !== '');
  return parts.length === 0 ? null : parts.join(', ');
}

const UBIGEO = /^[0-9]{6}$/;
const UBIGEO_SCHEME = 'UBIGEO-INEI';

/** Ubigeo guardado de una dirección sin lugar enlazado; `null` si no aplica. */
function legacyUbigeo(address: SiteRecord['address']): string | null {
  // El ubigeo solo se guarda en países cuya escalera lo declara (D-054): su presencia basta; si el país no lo resuelve, no hay propuesta.
  if (address.geoPlaceId !== null || address.ubigeo === null) return null;
  return UBIGEO.test(address.ubigeo) ? address.ubigeo : null;
}


/**
 * Sede peruana anterior a D-074: sin lugar, pero con ubigeo guardado → se propone el lugar que le corresponde (U8). Sin
 * coincidencia (404) o sin red, la sede se edita como antes: la propuesta es una ayuda, no un requisito.
 */
export function useLegacySuggestion(mode: EstablishmentDialogMode): { readonly suggestion: LegacySuggestion; readonly pending: boolean } {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const ubigeo = mode.kind === 'edit' ? legacyUbigeo(mode.establishment.address) : null;
  const resolved = useQuery({
    queryKey: ['mdm', role, 'geo', 'resolve', UBIGEO_SCHEME, ubigeo],
    queryFn: ({ signal }) => gateway.resolvePlace({ scheme: UBIGEO_SCHEME, value: ubigeo ?? '', asOf: null }, { signal }),
    enabled: ubigeo !== null,
    retry: false,
  });
  const place = resolved.data?.place;
  const suggestion = ubigeo !== null && place?.status === 'Active' ? { ubigeo, geoPlaceId: place.id, ancestorIds: ancestorIdsOf(place) } : null;
  return { suggestion, pending: ubigeo !== null && resolved.isPending };
}

/** Lugares de los niveles superiores (departamento, provincia), de arriba abajo; sin el país (nivel 0). */
export function ancestorIdsOf(place: Pick<Place, 'ancestors'> | undefined): readonly string[] {
  return (place?.ancestors ?? []).filter((ancestor) => (ancestor.level ?? 0) >= 1).map((ancestor) => ancestor.id);
}

/** Lugar resuelto del ubigeo guardado de una sede sin lugar (U8), o `null`. */
export type LegacySuggestion = (PlaceSuggestion & { readonly ubigeo: string }) | null;

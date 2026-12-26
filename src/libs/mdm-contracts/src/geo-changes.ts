import { ADDRESS_OWNER_TYPES, PARTICIPANT_ROLES, SUCCESSION_STATUSES, SUCCESSION_TYPES, parseCodeRef, parseLicense, parsePlaceRef, parseSourceRef } from './geography.ts';
import type { AddressOwnerType, CodeRef, LicenseInfo, NameKind, ParticipantRole, PlaceRef, SourceRef, SuccessionStatus, SuccessionType } from './geography.ts';
import type { CursorPage } from './geo-imports.ts';
import { auditShape, type Audit } from './party.ts';
import { absentAsNull as nullable, array, boolean, civilDate, instant, integer, object, oneOf, text, uuid, type Parser } from './parse.ts';

/**
 * Cambios territoriales y zonas postales (API-MDM-003 0.20.0: SU-01 a SU-08, PL-07, PL-08 y PZ-01 a PZ-05; D-079). Una sucesión dice qué
 * lugares terminan y cuáles quedan, con su norma: quien la propone no la aprueba, y ninguna dirección cambia sola.
 */

export const ADDRESS_REVIEW_STATUSES = ['Pending', 'Reassigned', 'Kept'] as const;
export type AddressReviewStatus = (typeof ADDRESS_REVIEW_STATUSES)[number];

export type AddressDecision = 'Reassign' | 'Keep';

/** Clases de nombre que se agregan a mano (PL-07): el oficial solo cambia con PL-05 o con una sucesión. */
export const ADDABLE_NAME_KINDS = ['Alternative', 'InternationalTrade', 'Transliterated', 'Short'] as const satisfies readonly NameKind[];
export type AddableNameKind = (typeof ADDABLE_NAME_KINDS)[number];

/** Rango más largo que admite SU-01 entre las dos fechas de efecto. */
export const SUCCESSION_MAX_RANGE_DAYS = 31;
export const SUCCESSION_MAX_PARTICIPANTS = 50;
export const POSTAL_ZONE_MAX_PLACES = 500;
/** PZ-01: el prefijo del código basta como filtro desde aquí. */
export const POSTAL_CODE_SEARCH_MIN = 3;

export interface SuccessionSummary {
  readonly id: string;
  readonly type: SuccessionType;
  readonly status: SuccessionStatus;
  readonly legalAct: string;
  readonly effectiveOn: string;
  readonly participantCount: number;
  readonly appliedParticipantCount: number;
  /** Solo las direcciones del tenant que pregunta. */
  readonly affectedAddressCount: number | null;
  readonly version: number;
}

export type SuccessionPage = CursorPage<SuccessionSummary>;

export interface SuccessionParticipant {
  readonly id: string;
  readonly place: PlaceRef;
  readonly role: ParticipantRole;
  /** Solo en un predecesor: `true` si sigue existiendo. */
  readonly continues: boolean | null;
  readonly newParentId: string | null;
  readonly newCode: CodeRef | null;
  readonly newOfficialName: string | null;
  readonly appliedAt: string | null;
  readonly attempts: number;
  /** Con valor, ya no se reintenta solo (SU-08 lo devuelve a la cola). */
  readonly failedAt: string | null;
  /** Código estable del último fallo, nunca un mensaje. */
  readonly failureReason: string | null;
}

export interface Succession extends SuccessionSummary {
  readonly note: string | null;
  readonly participants: readonly SuccessionParticipant[];
  readonly proposedAt: string;
  readonly proposedBy: string;
  readonly decidedAt: string | null;
  readonly decidedBy: string | null;
  readonly decisionReason: string | null;
}

/** Dirección que apunta a un lugar que cambia: solo identificadores, nunca la calle. */
export interface AffectedAddress {
  /** El de su dueño: la sede o la ubicación. */
  readonly reviewId: string;
  readonly ownerType: AddressOwnerType;
  readonly partyId: string | null;
  readonly establishmentId: string | null;
  readonly locationId: string | null;
  /** Código de la sede o de la ubicación. */
  readonly code: string;
  readonly currentPlaceId: string;
  readonly candidatePlaceIds: readonly string[];
  readonly reviewStatus: AddressReviewStatus;
  readonly targetPlaceId: string | null;
  readonly resolvedAt: string | null;
  readonly resolvedBy: string | null;
  readonly reason: string | null;
  /** Versión de la decisión: 1 si aún no hay. */
  readonly version: number;
}

export type AffectedAddressPage = CursorPage<AffectedAddress>;

export interface SuccessionApproval {
  readonly successionId: string;
  readonly status: SuccessionStatus;
  readonly version: number;
  readonly affectedAddresses: {
    readonly totalCount: number;
    /** Cuántas hay en otros tenants: solo el número. */
    readonly otherTenantsCount: number;
    readonly items: readonly AffectedAddress[];
    readonly next: string | null;
  };
}

export interface PostalZone extends Audit {
  readonly id: string;
  readonly countryCode: string;
  readonly code: string;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly isCurrent: boolean;
  readonly places: readonly PlaceRef[];
  readonly source: SourceRef;
  readonly license: LicenseInfo;
  readonly version: number;
}

export type PostalZonePage = CursorPage<PostalZone>;

// --- Consultas y cuerpos ---

/** SU-01: exige `placeId`, `status: Proposed` o el rango completo, de hasta 31 días. */
export interface SuccessionQuery {
  readonly status: SuccessionStatus | null;
  readonly type: SuccessionType | null;
  readonly placeId: string | null;
  readonly effectiveFrom: string | null;
  readonly effectiveTo: string | null;
  readonly limit: number;
  readonly cursor: string | null;
}

export interface ParticipantInput {
  readonly placeId: string;
  readonly role: ParticipantRole;
  readonly continues: boolean | null;
  readonly newParentId: string | null;
  readonly newCode: CodeRef | null;
  readonly newOfficialName: string | null;
}

export interface ProposeSuccessionRequest {
  readonly type: SuccessionType;
  readonly legalAct: string;
  readonly effectiveOn: string;
  readonly participants: readonly ParticipantInput[];
  readonly note: string | null;
}

/** SU-06. */
export interface AffectedAddressQuery {
  readonly reviewStatus: AddressReviewStatus | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** SU-07: registra la decisión; la dirección se corrige en su sede o en su ubicación. */
export interface ResolveAffectedAddressRequest {
  readonly decision: AddressDecision;
  /** Obligatorio con `Reassign`: uno de los candidatos. */
  readonly targetPlaceId: string | null;
  readonly reason: string | null;
}

/** PL-07. */
export interface AddPlaceNameRequest {
  readonly name: string;
  readonly languageCode: string;
  readonly kind: AddableNameKind;
  readonly isPreferred: boolean;
  readonly validFrom: string | null;
  readonly sourceCode: string;
  readonly sourceVersion: string | null;
}

/** PZ-01: exige país, lugar o un prefijo de código de 3 caracteres o más. */
export interface PostalZoneQuery {
  readonly countryCode: string | null;
  readonly code: string | null;
  readonly placeId: string | null;
  readonly currentOnly: boolean;
  readonly limit: number;
  readonly cursor: string | null;
}

/** PZ-02. */
export interface RegisterPostalZoneRequest {
  readonly countryCode: string;
  readonly code: string;
  readonly placeIds: readonly string[];
  readonly validFrom: string | null;
  readonly sourceCode: string;
  readonly sourceVersion: string | null;
}

// --- Validadores de runtime (ADR-0109 P-FE-06) ---

const version = integer(1);
const count = integer(0);
const actor = text({ min: 1, max: 200 });
const reason = nullable(text({ max: 500 }));

function pageOf<T>(item: Parser<T>): Parser<CursorPage<T>> {
  return object<CursorPage<T>>({ items: array(item), nextCursor: nullable(text({ min: 1, max: 500 })), hasMore: boolean });
}

const summaryShape = {
  id: uuid,
  type: oneOf(SUCCESSION_TYPES),
  status: oneOf(SUCCESSION_STATUSES),
  legalAct: text({ min: 1, max: 300 }),
  effectiveOn: civilDate,
  participantCount: count,
  appliedParticipantCount: count,
  affectedAddressCount: nullable(count),
  version,
} as const;

export const parseSuccessionPage: Parser<SuccessionPage> = pageOf(object<SuccessionSummary>(summaryShape));

const parseParticipant = object<SuccessionParticipant>({
  id: uuid,
  place: parsePlaceRef,
  role: oneOf(PARTICIPANT_ROLES),
  continues: nullable(boolean),
  newParentId: nullable(uuid),
  newCode: nullable(parseCodeRef),
  newOfficialName: nullable(text({ max: 200 })),
  appliedAt: nullable(instant),
  attempts: count,
  failedAt: nullable(instant),
  failureReason: nullable(text({ max: 100 })),
});

export const parseSuccession: Parser<Succession> = object<Succession>({
  ...summaryShape,
  note: nullable(text({ max: 500 })),
  participants: array(parseParticipant, SUCCESSION_MAX_PARTICIPANTS),
  proposedAt: instant,
  proposedBy: actor,
  decidedAt: nullable(instant),
  decidedBy: nullable(actor),
  decisionReason: reason,
});

const parseAffectedAddress = object<AffectedAddress>({
  reviewId: uuid,
  ownerType: oneOf(ADDRESS_OWNER_TYPES),
  partyId: nullable(uuid),
  establishmentId: nullable(uuid),
  locationId: nullable(uuid),
  code: text({ min: 1, max: 100 }),
  currentPlaceId: uuid,
  candidatePlaceIds: array(uuid),
  reviewStatus: oneOf(ADDRESS_REVIEW_STATUSES),
  targetPlaceId: nullable(uuid),
  resolvedAt: nullable(instant),
  resolvedBy: nullable(actor),
  reason,
  version,
});

export const parseAffectedAddressPage: Parser<AffectedAddressPage> = pageOf(parseAffectedAddress);

export const parseSuccessionApproval: Parser<SuccessionApproval> = object<SuccessionApproval>({
  successionId: uuid,
  status: oneOf(SUCCESSION_STATUSES),
  version,
  affectedAddresses: object<SuccessionApproval['affectedAddresses']>({
    totalCount: count,
    otherTenantsCount: count,
    items: array(parseAffectedAddress),
    next: nullable(text({ max: 2000 })),
  }),
});

export const parsePostalZone: Parser<PostalZone> = object<PostalZone>({
  id: uuid,
  countryCode: text({ pattern: /^[A-Z]{2}$/ }),
  code: text({ min: 1, max: 20 }),
  validFrom: civilDate,
  validTo: nullable(civilDate),
  isCurrent: boolean,
  places: array(parsePlaceRef, POSTAL_ZONE_MAX_PLACES),
  source: parseSourceRef,
  license: parseLicense,
  version,
  ...auditShape,
});

export const parsePostalZonePage: Parser<PostalZonePage> = pageOf(parsePostalZone);

import { array, boolean, integer, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { countryCode } from './party.ts';

/*
 * P-23 y P-24 (API-MDM-002 0.9.0, O9): informe y enlace masivo de las sedes anteriores sin lugar de geografía.
 */

/** Motivos por los que una sede sin lugar no se enlaza sola y va a revisión humana. */
export const PLACE_LINK_REVIEW_REASONS = ['ubigeo_missing', 'ubigeo_unknown', 'place_not_active', 'ambiguous', 'text_differs'] as const;
export type PlaceLinkReviewReason = (typeof PLACE_LINK_REVIEW_REASONS)[number];

export interface PlaceLinkEstablishment {
  readonly partyId: string;
  readonly partyName: string;
  readonly establishmentId: string;
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly countryCode: string;
  readonly ubigeo: string | null;
  readonly department: string | null;
  readonly province: string | null;
  readonly district: string | null;
}

export interface PlaceLinkCandidate {
  readonly id: string;
  readonly officialName: string;
  readonly status: 'Active' | 'Inactive';
}

export interface PlaceLinkProposal {
  readonly establishment: PlaceLinkEstablishment;
  readonly place: PlaceLinkCandidate;
}

export interface PlaceLinkReviewItem {
  readonly establishment: PlaceLinkEstablishment;
  readonly reason: PlaceLinkReviewReason;
  readonly candidates: readonly PlaceLinkCandidate[];
}

export interface PlaceLinkSkipped {
  readonly partyId: string;
  readonly establishmentId: string;
  readonly code: string;
}

/** Informe de P-23 y resultado de P-24: los conteos son exactos; las listas, recortadas al `limit` pedido. */
export interface PlaceLinkReport {
  readonly dryRun: boolean;
  readonly totalWithoutPlace: number;
  readonly linkableCount: number;
  readonly reviewCount: number;
  readonly linkedCount: number;
  readonly linkable: readonly PlaceLinkProposal[];
  readonly review: readonly PlaceLinkReviewItem[];
  readonly skipped: readonly PlaceLinkSkipped[];
}

/** Cuerpo de P-24: sin `apply` (o falso) es la simulación; aplicar exige confirmar el número de enlazables revisado. */
export interface PlaceLinkRequest {
  readonly apply: boolean;
  readonly expectedLinkable: number | null;
}

const optionalText = nullable(text({ max: 400 }));

const parseEstablishmentRow: Parser<PlaceLinkEstablishment> = object<PlaceLinkEstablishment>({
  partyId: uuid,
  partyName: text({ max: 400 }),
  establishmentId: uuid,
  code: text({ max: 100 }),
  name: text({ max: 200 }),
  isActive: boolean,
  countryCode,
  ubigeo: optionalText,
  department: optionalText,
  province: optionalText,
  district: optionalText,
});

const parseCandidate: Parser<PlaceLinkCandidate> = object<PlaceLinkCandidate>({
  id: uuid,
  officialName: text({ max: 400 }),
  status: oneOf(['Active', 'Inactive']),
});

export const parsePlaceLinkReport: Parser<PlaceLinkReport> = object<PlaceLinkReport>({
  dryRun: boolean,
  totalWithoutPlace: integer(0),
  linkableCount: integer(0),
  reviewCount: integer(0),
  linkedCount: integer(0),
  linkable: array(object<PlaceLinkProposal>({ establishment: parseEstablishmentRow, place: parseCandidate })),
  review: array(
    object<PlaceLinkReviewItem>({
      establishment: parseEstablishmentRow,
      reason: oneOf(PLACE_LINK_REVIEW_REASONS),
      candidates: array(parseCandidate),
    }),
  ),
  skipped: array(object<PlaceLinkSkipped>({ partyId: uuid, establishmentId: uuid, code: text({ max: 200 }) })),
});

/*
 * P-25 (API-MDM-002 0.12.0, observación 16 del inventario): sedes que usan un lugar de Geografía o sus descendientes.
 */

/** Estado de la sede como lo publica P-25 (el filtro de P-16). */
export const PLACE_ESTABLISHMENT_STATUSES = ['active', 'inactive', 'closed'] as const;
export type PlaceEstablishmentStatus = (typeof PLACE_ESTABLISHMENT_STATUSES)[number];

/** Una sede que usa el lugar: lo justo para reconocerla y llegar a su ficha. */
export interface PlaceEstablishment {
  readonly partyId: string;
  readonly partyCode: string;
  readonly partyName: string;
  readonly establishmentId: string;
  readonly code: string;
  readonly name: string;
  readonly kindCode: string;
  readonly status: PlaceEstablishmentStatus;
  readonly isPrincipal: boolean;
  /** El lugar exacto de la sede: el consultado o un descendiente. */
  readonly placeId: string;
  readonly placeName: string;
}

/** Página por cursor (ADR-0261): sin total. */
export interface PlaceEstablishmentPage {
  readonly items: readonly PlaceEstablishment[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** `limit` de 1 a 200 y el cursor opaco que devolvió la página anterior. */
export interface PlaceEstablishmentQuery {
  readonly limit: number;
  readonly cursor: string | null;
}

export const parsePlaceEstablishmentPage: Parser<PlaceEstablishmentPage> = object<PlaceEstablishmentPage>({
  items: array(
    object<PlaceEstablishment>({
      partyId: uuid,
      partyCode: text({ max: 100 }),
      partyName: text({ max: 400 }),
      establishmentId: uuid,
      code: text({ max: 100 }),
      name: text({ max: 200 }),
      kindCode: text({ max: 100 }),
      status: oneOf(PLACE_ESTABLISHMENT_STATUSES),
      isPrincipal: boolean,
      placeId: uuid,
      placeName: text({ max: 400 }),
    }),
  ),
  nextCursor: nullable(text({ min: 1, max: 500 })),
  hasMore: boolean,
});

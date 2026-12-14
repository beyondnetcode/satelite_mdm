import { LOGISTICS_STATUSES, type LogisticsStatus } from './logistics.ts';
import { absentAs, array, boolean, failure, instant, integer, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { actor, version } from './party.ts';

/**
 * Naves de MDM (API-MDM-005 0.8.0 §3.12, PROP-MDM-009 §3.1, organizacion_arch#ADR-0301 D2 y D3). Agregado propio de logística con su
 * `Guid` (`vesselId`, el `MDMReferenceId` de las proyecciones), el IMO como clave natural corregible (VS-07) y una referencia
 * obligatoria a la Party con el rol `SHIPPING_LINE`. Nace activa; VS-01 exige filtro (ADR-0283). Permisos propios: `vessel.read`,
 * `vessel.maintain` y `vessel.correct_identifier` (DA-5, DA-7).
 */

/** Rol de la naviera (§3.1). */
export const SHIPPING_LINE_ROLE = 'SHIPPING_LINE';

export const IMO_NUMBER_PATTERN = /^[0-9]{7}$/;
export const VESSEL_NAME_MAX = 120;
export const CALL_SIGN_PATTERN = /^[A-Z0-9]{1,10}$/;
export const CALL_SIGN_MAX = 10;
export const MMSI_PATTERN = /^[0-9]{9}$/;
export const IMO_CORRECTION_REASON_MIN = 10;
export const IMO_CORRECTION_REASON_MAX = 500;
/** Tope de lectura del historial de correcciones de una nave: son unas pocas por nave; el tope solo acota una respuesta anómala. */
export const IMO_CORRECTIONS_MAX = 200;
export const VESSEL_SEARCH_MIN = 3;
export const VESSEL_SEARCH_MAX = 100;
export const VESSEL_PAGE_DEFAULT = 50;
export const VESSEL_PAGE_MAX = 200;

/** Filtro de estado de VS-01: `active` o `inactive` (solo, no cuenta como filtro mínimo). */
export const VESSEL_STATUS_FILTERS = ['active', 'inactive'] as const;
export type VesselStatusFilter = (typeof VESSEL_STATUS_FILTERS)[number];

/** `shippingLineEligibility=ineligible`: naves cuya naviera ya no es elegible (lista del Responsable de MDM, ADR-0301 D3.7). */
export const SHIPPING_LINE_ELIGIBILITY_INELIGIBLE = 'ineligible';

const IMO_WEIGHTS = [7, 6, 5, 4, 3, 2] as const;

/**
 * INV-VS-01: siete dígitos cuyo séptimo es la última cifra de la suma de los seis primeros por 7, 6, 5, 4, 3 y 2
 * (`9811012`: 9·7 + 8·6 + 1·5 + 1·4 + 0·3 + 1·2 = 122 → 2). La misma regla que el servidor; la web la usa al salir del campo.
 */
export function isValidImoNumber(raw: string): boolean {
  const imo = raw.trim();
  if (!IMO_NUMBER_PATTERN.test(imo)) return false;
  const sum = IMO_WEIGHTS.reduce((total, weight, index) => total + Number(imo[index]) * weight, 0);
  return sum % 10 === Number(imo[6]);
}

/** `search` normalizado: recorte y espacios interiores unidos. */
export function normalizeVesselSearch(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** La bandera: país ISO 3166-1 alfa-2 de la geografía de MDM, con su nombre (vacío si ya no está). */
export interface VesselFlag {
  readonly code: string;
  readonly name: string;
}

/** La naviera, leída al responder: `isEligible` falso no cambia la nave, pero no se reactivaría ni se reasignaría (DA-9). */
export interface VesselShippingLine {
  readonly partyId: string;
  /** `Party.Code`, inmutable (INV-PTY-07). */
  readonly code: string;
  /** Nombre comercial o razón social; vacío si la Party ya no está. */
  readonly name: string;
  readonly isEligible: boolean;
}

/** Elemento de VS-01. */
export interface Vessel {
  readonly vesselId: string;
  readonly imoNumber: string;
  readonly name: string;
  readonly flag: VesselFlag;
  readonly shippingLine: VesselShippingLine;
  readonly callSign: string | null;
  readonly mmsi: string | null;
  readonly status: LogisticsStatus;
  readonly version: number;
}

/**
 * Una corrección del IMO hecha con VS-07 (API-MDM-005 0.10.0): el IMO anterior, el nuevo, el motivo, quién la hizo y cuándo. El
 * servidor solo las inserta: una corrección posterior no cambia las anteriores.
 */
export interface VesselImoCorrection {
  readonly previousImoNumber: string;
  readonly newImoNumber: string;
  readonly reason: string;
  /** El actor de la escritura, como `createdBy` y `updatedBy`. */
  readonly correctedBy: string;
  readonly correctedAt: string;
}

/**
 * VS-03: la ficha con la última corrección del IMO (VS-07), el historial de correcciones y la auditoría. Sin `304`.
 * `imoCorrections` va de la más reciente a la más antigua y está vacío si la nave nunca se corrigió (o si responde un `mdm-api`
 * anterior a la 0.10.0, que no lo envía).
 */
export interface VesselDetail extends Vessel {
  readonly previousImoNumber: string | null;
  readonly imoCorrectionReason: string | null;
  readonly imoCorrections: readonly VesselImoCorrection[];
  readonly createdAt: string | null;
  readonly createdBy: string | null;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
}

/** VS-01: exige `search`, `imoNumber`, `shippingLinePartyId`, `flagCountryCode` o `shippingLineEligibility`; `status` solo, no. */
export interface VesselQuery {
  readonly search: string | null;
  readonly imoNumber: string | null;
  readonly shippingLinePartyId: string | null;
  readonly flagCountryCode: string | null;
  readonly shippingLineEligibility: typeof SHIPPING_LINE_ELIGIBILITY_INELIGIBLE | null;
  readonly status: VesselStatusFilter | null;
  readonly limit: number;
  readonly cursor: string | null;
}

export interface VesselPage {
  readonly items: readonly Vessel[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** VS-02: nace activa. */
export interface CreateVesselRequest {
  readonly imoNumber: string;
  readonly name: string;
  readonly flagCountryCode: string;
  readonly shippingLinePartyId: string;
  readonly callSign: string | null;
  readonly mmsi: string | null;
}

/** VS-04: el IMO no se edita (si llega distinto, `422` `logistics.vessel.imo_immutable`); cambiar de naviera escribe la nave. */
export interface ChangeVesselRequest {
  readonly name: string;
  readonly flagCountryCode: string;
  readonly shippingLinePartyId: string;
  readonly callSign: string | null;
  readonly mmsi: string | null;
}

/** VS-07 (DA-5): solo el Responsable de MDM. */
export interface CorrectVesselImoRequest {
  readonly imoNumber: string;
  readonly reason: string;
}

/** `201` de VS-02. */
export interface VesselCreatedResponse {
  readonly vesselId: string;
  readonly version: number;
}

const status: Parser<LogisticsStatus> = oneOf(LOGISTICS_STATUSES);
const imoNumber = text({ min: 7, max: 7, pattern: IMO_NUMBER_PATTERN });

const shape = {
  vesselId: uuid,
  imoNumber,
  name: text({ min: 1, max: VESSEL_NAME_MAX }),
  flag: object<VesselFlag>({ code: text({ min: 2, max: 2, pattern: /^[A-Z]{2}$/ }), name: text({ max: 200 }) }),
  shippingLine: object<VesselShippingLine>({ partyId: uuid, code: text({ min: 1, max: 100 }), name: text({ max: 300 }), isEligible: boolean }),
  callSign: absentAs(nullable(text({ min: 1, max: CALL_SIGN_MAX, pattern: CALL_SIGN_PATTERN })), null),
  mmsi: absentAs(nullable(text({ min: 9, max: 9, pattern: MMSI_PATTERN })), null),
  status,
  version,
};

export const parseVessel: Parser<Vessel> = object<Vessel>(shape);

const imoCorrection: Parser<VesselImoCorrection> = object<VesselImoCorrection>({
  previousImoNumber: imoNumber,
  newImoNumber: imoNumber,
  reason: text({ min: 1, max: IMO_CORRECTION_REASON_MAX }),
  correctedBy: actor,
  correctedAt: instant,
});

export const parseVesselDetail: Parser<VesselDetail> = object<VesselDetail>({
  ...shape,
  previousImoNumber: absentAs(nullable(imoNumber), null),
  imoCorrectionReason: absentAs(nullable(text({ min: 1, max: IMO_CORRECTION_REASON_MAX })), null),
  imoCorrections: absentAs(array(imoCorrection, IMO_CORRECTIONS_MAX), []),
  createdAt: absentAs(nullable(instant), null),
  createdBy: absentAs(nullable(actor), null),
  updatedAt: absentAs(nullable(instant), null),
  updatedBy: absentAs(nullable(actor), null),
});

const cursor: Parser<string | null> = absentAs(nullable(text({ min: 1, max: 2000 })), null);

/** Página de VS-01: `hasMore` si y solo si hay `nextCursor`. */
export const parseVesselPage: Parser<VesselPage> = (input, path) => {
  const result = object<VesselPage>({ items: array(parseVessel, VESSEL_PAGE_MAX), nextCursor: cursor, hasMore: boolean })(input, path);
  if (!result.ok) return result;
  return result.value.hasMore === (result.value.nextCursor !== null) ? result : failure(`${path}.nextCursor`, 'cursor presente si y solo si hasMore');
};

export const parseVesselCreated: Parser<VesselCreatedResponse> = object<VesselCreatedResponse>({ vesselId: uuid, version: integer(1, 1) });

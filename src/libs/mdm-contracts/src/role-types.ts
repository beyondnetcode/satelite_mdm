import { array, boolean, integer, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { catalogCode } from './party.ts';
import type { PartyType } from './vocabulary.ts';

/**
 * Reglas del catálogo de tipos de rol que el contrato publica (API-MDM-002 §5.4, D-046) y que la interfaz anticipa.
 * El servidor sigue siendo quien decide; aquí solo se evita enviar lo que se sabe inválido.
 */

/** Código del tipo de rol ya normalizado: empieza por letra; letras, dígitos y `_`; de 2 a 50 caracteres. */
export const ROLE_TYPE_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,49}$/;

/** Código UN/EDIFACT 3035 (calificador de parte): dos letras mayúsculas (D-046). */
export const EDIFACT_3035_PATTERN = /^[A-Z]{2}$/;

/** Longitudes del contrato. */
export const ROLE_TYPE_NAME_MAX = 200;
export const ROLE_TYPE_DESCRIPTION_MAX = 500;

/**
 * `code` del tipo de rol normalizado a MAYÚSCULAS_CON_GUION_BAJO: recorte, mayúsculas invariantes y cada tramo de
 * espacios o guiones por un `_`. «agente  de-carga» → `AGENTE_DE_CARGA`.
 */
export function normalizeRoleTypeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

/** ¿El código, ya normalizado, cumple el patrón (`party_role_type.code_invalid` si no)? */
export function isValidRoleTypeCode(normalized: string): boolean {
  return ROLE_TYPE_CODE_PATTERN.test(normalized);
}

/** Código UN/EDIFACT 3035 normalizado: recorte y mayúsculas; vacío es `null` (opcional). */
export function normalizeEdifact3035Code(value: string): string | null {
  const clean = value.trim().toUpperCase();
  return clean === '' ? null : clean;
}

/** ¿El código UN/EDIFACT 3035, ya normalizado, son dos letras (`party_role_type.edifact_invalid` si no)? */
export function isValidEdifact3035Code(normalized: string): boolean {
  return EDIFACT_3035_PATTERN.test(normalized);
}

/*
 * C-18 (API-MDM-002 0.13.0, G-604): organizaciones que dejarían de cumplir las reglas propuestas de un tipo de rol.
 * Es solo lectura: no bloquea el cambio; sirve a la confirmación de C-06.
 */

/** Por qué una organización deja de cumplir la regla propuesta. */
export const ROLE_TYPE_IMPACT_REASONS = ['party_type_not_allowed', 'fiscal_identifier_missing'] as const;
export type RoleTypeImpactReason = (typeof ROLE_TYPE_IMPACT_REASONS)[number];

export interface RoleTypeImpactItem {
  readonly partyId: string;
  readonly code: string;
  readonly legalName: string;
  readonly reasons: readonly RoleTypeImpactReason[];
}

/** Conteos del tipo entero y, por cursor, las organizaciones afectadas. */
export interface RoleTypeImpact {
  readonly roleTypeCode: string;
  /** Parties vivas con un rol vigente del tipo. */
  readonly partyCount: number;
  /** De ellas, las que dejarían de cumplir las reglas propuestas. */
  readonly affectedCount: number;
  readonly items: readonly RoleTypeImpactItem[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** Reglas propuestas (lo omitido es el valor actual del tipo) y la ventana del cursor. */
export interface RoleTypeImpactQuery {
  readonly allowedPartyTypes: readonly PartyType[] | null;
  readonly requiresFiscalIdentifier: boolean | null;
  readonly limit: number;
  readonly cursor: string | null;
}

export const parseRoleTypeImpact: Parser<RoleTypeImpact> = object<RoleTypeImpact>({
  roleTypeCode: catalogCode,
  partyCount: integer(0),
  affectedCount: integer(0),
  items: array(
    object<RoleTypeImpactItem>({
      partyId: uuid,
      code: text({ min: 1, max: 50 }),
      legalName: text({ min: 1, max: 200 }),
      reasons: array(oneOf(ROLE_TYPE_IMPACT_REASONS)),
    }),
  ),
  nextCursor: nullable(text({ min: 1 })),
  hasMore: boolean,
});

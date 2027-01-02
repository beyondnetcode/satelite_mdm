import { absentAsNull, array, boolean, civilDate, integer, nullable, object, oneOf, text, uuid, type Parser } from './parse.ts';
import { catalogCode } from './party.ts';

/*
 * Regla de roles de los tipos de relación (API-MDM-002 0.21.0 §3.9.1, D-971): C-24 la sustituye por extremo y C-25
 * dice qué relaciones vigentes, o que aún no empiezan (0.41.0), dependen de un rol que se quitaría. El tipo de relación en sí sigue siendo de solo
 * lectura (G-555); la lectura es C-04 (`RelationshipKind`).
 */

/** Tope de códigos por extremo del contrato (C-24 y C-25). */
export const ROLE_RULE_MAX_CODES = 50;

/** Cuerpo de C-24: los conjuntos completos por extremo; vacío = cualquier organización. */
export interface RelationshipKindRoleRulesInput {
  readonly fromRoleTypeCodes: readonly string[];
  readonly toRoleTypeCodes: readonly string[];
}

export const RELATIONSHIP_ENDS = ['from', 'to'] as const;
export type RelationshipEnd = (typeof RELATIONSHIP_ENDS)[number];

/** Un extremo de una relación vigente o por empezar que dejaría de cumplir la regla propuesta. */
export interface RelationshipKindImpactItem {
  readonly relationshipId: string;
  readonly end: RelationshipEnd;
  readonly partyId: string;
  /** Código de la organización del extremo. */
  readonly code: string;
  readonly legalName: string;
  /** 0.41.0: el «desde» de la relación, posterior a hoy si aún no empieza. `null` si el servidor aún no lo dice. */
  readonly validFrom: string | null;
  /** Roles que se quitan y que la organización tiene vigentes hoy o, si la relación aún no empieza, el día en que empieza. */
  readonly roleTypeCodes: readonly string[];
}

/** C-25: conteos del tipo entero y, por cursor, los extremos afectados. */
export interface RelationshipKindImpact {
  readonly kindCode: string;
  /** Relaciones del tipo vigentes hoy o por empezar. */
  readonly relationshipCount: number;
  /** Extremos que dejarían de cumplir la regla propuesta: si es mayor que 0, C-24 responde `409` `relationship_kind.role_in_use`. */
  readonly affectedCount: number;
  /** 0.39.0: relaciones afectadas, de todos los tenants. `null` si el servidor aún no lo dice. */
  readonly affectedRelationshipCount: number | null;
  /** 0.39.0: de ellas, las de otros tenants, que `items` no nombra. `null` si el servidor aún no lo dice. */
  readonly otherTenantsRelationshipCount: number | null;
  readonly items: readonly RelationshipKindImpactItem[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** Regla propuesta por extremo (`null` = la actual del tipo) y la ventana del cursor. */
export interface RelationshipKindImpactQuery {
  readonly fromRoleTypeCodes: readonly string[] | null;
  readonly toRoleTypeCodes: readonly string[] | null;
  readonly limit: number;
  readonly cursor: string | null;
}

export const parseRelationshipKindImpact: Parser<RelationshipKindImpact> = object<RelationshipKindImpact>({
  kindCode: catalogCode,
  relationshipCount: integer(0),
  affectedCount: integer(0),
  affectedRelationshipCount: absentAsNull(integer(0)),
  otherTenantsRelationshipCount: absentAsNull(integer(0)),
  items: array(
    object<RelationshipKindImpactItem>({
      relationshipId: uuid,
      end: oneOf(RELATIONSHIP_ENDS),
      partyId: uuid,
      code: text({ min: 1, max: 50 }),
      legalName: text({ min: 1, max: 200 }),
      validFrom: absentAsNull(civilDate),
      roleTypeCodes: array(catalogCode),
    }),
  ),
  nextCursor: nullable(text({ min: 1 })),
  hasMore: boolean,
});

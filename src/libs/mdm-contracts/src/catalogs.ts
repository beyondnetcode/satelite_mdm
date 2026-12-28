import { absentAs, array, boolean, instant, integer, nullable, object, oneOf, success, text, type Parser } from './parse.ts';
import { actor, auditShape, catalogCode, countryCode, version, type Audit } from './party.ts';
import { EDIFACT_3035_PATTERN } from './role-types.ts';
import { PARTY_TYPES, ROLE_NATURES, type PartyType, type RoleNature } from './vocabulary.ts';

/**
 * Catálogos (C-01 a C-04). Se devuelven completos, sin paginar: `{ "items": [ … ] }`. Los tipos de rol (C-05 a C-08,
 * D-046) y los esquemas de identificador (C-14 a C-17, 0.7.0) son administrables desde MDM, con versión propia por
 * elemento; los tipos de establecimiento y de relación son de solo lectura (G-555), salvo la regla de roles por extremo de
 * cada tipo de relación, que se mantiene desde 0.21.0 (C-24, `relationship-kinds.ts`).
 */

/**
 * Esquema de identificador («tipo de documento»). Los sembrados conservan su patrón y, el RUC peruano, su dígito
 * verificador; los que crea el administrador se validan solo de forma declarativa: patrón opcional y longitud.
 */
export interface IdentifierScheme extends Audit {
  readonly code: string;
  readonly countryCode: string;
  readonly name: string;
  readonly issuingAuthority: string | null;
  /** Expresión regular que valida el valor normalizado; `null` si el esquema solo valida la longitud. */
  readonly pattern: string | null;
  /** Longitud mínima y máxima del valor normalizado (1 a 50). */
  readonly minLength: number;
  readonly maxLength: number;
  readonly isFiscal: boolean;
  readonly iso6523Icd: string | null;
  readonly allowedPartyTypes: readonly PartyType[];
  /** Pista de formato en español para quien escribe el valor. */
  readonly formatHint: string | null;
  /** Valor de ejemplo ya normalizado. */
  readonly example: string | null;
  readonly isActive: boolean;
  /** Versión propia del esquema: es la que exige `If-Match` en C-15 a C-17. */
  readonly version: number;
}

/**
 * Tipo de rol (D-046). El `code` es inmutable y no se reutiliza, ni el de un tipo desactivado. Un tipo desactivado no
 * se asigna a roles nuevos; los roles existentes se conservan.
 */
export interface PartyRoleType extends Audit {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  /** Código del calificador de parte UN/EDIFACT 3035 (dos letras), como código y no como estructura. */
  readonly unEdifact3035Code: string | null;
  readonly allowedPartyTypes: readonly PartyType[];
  readonly requiresFiscalIdentifier: boolean;
  /**
   * ¿Una Party con un rol vigente de este tipo puede tener unidades de negocio (PROP-MDM-006 DA-06, `organizacion_arch#ADR-0295`)?
   * Dato del catálogo FIJADO POR MIGRACIÓN y de solo lectura: C-02 lo publica y C-05 a C-08 no lo admiten en su cuerpo
   * (`400` `validation.field_not_allowed`). Hoy, `true` solo en `INTERNAL_COMPANY`.
   */
  readonly allowsBusinessUnits: boolean;
  /** Papel estable o función en un documento (0.33.0, D-074). Un servidor que aún no la emite se lee como `STANDING`. */
  readonly nature: RoleNature;
  readonly isActive: boolean;
  /** Versión propia del tipo: es su `ETag` y la que exige `If-Match` en C-06 a C-08. */
  readonly version: number;
}

/**
 * Esquema de clasificación (C-37, 0.33.0, D-074) con sus valores: forma jurídica, sector, entidad pública. Solo lectura. Que
 * el servidor responda C-37 es también la señal de que admite lo nuevo de D-074 (empresa del rol, clasificación, propósitos).
 */
export interface ClassificationScheme {
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly values: readonly ClassificationValue[];
}

export interface ClassificationValue {
  readonly code: string;
  readonly name: string;
  readonly isActive: boolean;
}

export interface EstablishmentKind {
  readonly code: string;
  readonly name: string;
  /** `false` para `WAREHOUSE` en la primera entrega (G-547). */
  readonly isSupported: boolean;
  readonly isActive: boolean;
}

export interface RelationshipKind {
  readonly code: string;
  readonly name: string;
  /** Papel del extremo `from` («Matriz»). */
  readonly fromLabel: string;
  /** Papel del extremo `to` («Filial»). */
  readonly toLabel: string;
  readonly isActive: boolean;
  /**
   * Códigos de rol de los que el origen debe tener alguno vigente para iniciar la relación (0.8.0, G-790).
   * Vacío = cualquier organización. Es un dato del catálogo, no una regla escrita en la interfaz.
   */
  readonly fromRoleTypeCodes: readonly string[];
  /** Ídem para el destino. */
  readonly toRoleTypeCodes: readonly string[];
  /** 0.21.0: el origen no puede quedar sin regla (C-24 responde `422` `relationship_kind.end_rule_required`). */
  readonly fromRoleRequired: boolean;
  /** 0.21.0: ídem para el destino. */
  readonly toRoleRequired: boolean;
  /** 0.21.0: versión propia del tipo, la que exige `If-Match` en C-24. */
  readonly version: number;
  /** 0.21.0: último cambio de la regla; `null` mientras sea la carga inicial. */
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
}

export interface CatalogPage<T> {
  readonly items: readonly T[];
}

/** El patrón del esquema debe ser una expresión regular válida: si no, el catálogo no es utilizable. */
const regexSource: Parser<string> = (input, path) => {
  const result = text({ min: 1, max: 200 })(input, path);
  if (!result.ok) return result;
  try {
    new RegExp(result.value);
    return result;
  } catch {
    return { ok: false, path, expected: 'expresión regular válida' };
  }
};

const partyTypes = array(oneOf(PARTY_TYPES));

export const parseIdentifierScheme: Parser<IdentifierScheme> = object<IdentifierScheme>({
  ...auditShape,
  code: catalogCode,
  countryCode,
  name: text({ max: 200 }),
  issuingAuthority: nullable(text({ max: 200 })),
  pattern: nullable(regexSource),
  minLength: integer(1, 50),
  maxLength: integer(1, 50),
  isFiscal: boolean,
  iso6523Icd: nullable(text({ pattern: /^[0-9]{4}$/ })),
  allowedPartyTypes: partyTypes,
  formatHint: nullable(text({ max: 200 })),
  example: nullable(text({ max: 50 })),
  isActive: boolean,
  version,
});

export const parsePartyRoleType: Parser<PartyRoleType> = object<PartyRoleType>({
  ...auditShape,
  code: catalogCode,
  name: text({ min: 1, max: 200 }),
  description: nullable(text({ max: 500 })),
  unEdifact3035Code: nullable(text({ pattern: EDIFACT_3035_PATTERN })),
  allowedPartyTypes: array(oneOf(PARTY_TYPES), PARTY_TYPES.length),
  requiresFiscalIdentifier: boolean,
  // Lector tolerante (PROP-MDM-006 §10): un servidor que aún no lo emite no habilita la pestaña «Unidades de negocio».
  allowsBusinessUnits: absentAs(boolean, false),
  nature: absentAs(oneOf(ROLE_NATURES), 'STANDING'),
  isActive: boolean,
  version,
});

const classificationValueShape = { code: catalogCode, name: text({ min: 1, max: 200 }), isActive: boolean } as const;

export const parseClassificationScheme: Parser<ClassificationScheme> = object<ClassificationScheme>({
  ...classificationValueShape,
  values: array(object<ClassificationValue>(classificationValueShape)),
});

export const parseEstablishmentKind: Parser<EstablishmentKind> = object<EstablishmentKind>({
  code: catalogCode,
  name: text({ max: 200 }),
  isSupported: boolean,
  isActive: boolean,
});

/** Lector tolerante (0.8.0): un servidor anterior no envía la regla de roles; ausente = cualquier organización. */
const optionalCodes: Parser<readonly string[]> = (input, path) => (input === undefined ? success([]) : array(catalogCode)(input, path));

export const parseRelationshipKind: Parser<RelationshipKind> = object<RelationshipKind>({
  code: catalogCode,
  name: text({ max: 200 }),
  fromLabel: text({ max: 100 }),
  toLabel: text({ max: 100 }),
  isActive: boolean,
  fromRoleTypeCodes: optionalCodes,
  toRoleTypeCodes: optionalCodes,
  // 0.21.0, lector tolerante: un servidor anterior no los envía (versión 1, sin exigencia, sin cambios).
  fromRoleRequired: absentAs(boolean, false),
  toRoleRequired: absentAs(boolean, false),
  version: absentAs(version, 1),
  updatedAt: absentAs(nullable(instant), null),
  updatedBy: absentAs(nullable(actor), null),
});

export function catalogOf<T>(parser: Parser<T>): Parser<CatalogPage<T>> {
  return object<CatalogPage<T>>({ items: array(parser) });
}

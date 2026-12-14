import { LOGISTICS_STATUSES, type LogisticsCreatedResponse, type LogisticsStatus } from './logistics.ts';
import { absentAs, array, boolean, failure, instant, integer, nullable, object, oneOf, success, text, uuid, type Parser } from './parse.ts';
import { actor, version } from './party.ts';

/**
 * Asociaciones Puerto ↔ Institución Portuaria (PROP-MDM-008 0.2.0 §3.2 a §4.3; se incorpora a API-MDM-005 como §3.6). Une
 * un puerto del maestro de Puertos (un `GeoPlace` `TradeLocation` con UN/LOCODE y función portuaria) con una organización
 * que tiene el rol `PORT_INSTITUTION`. Se persisten los dos IDs por separado; el código compuesto `{UN/LOCODE}-{sufijo}`
 * (`PECLL-DPWORLD`) solo identifica, busca y sirve para elegir (DA-03, DA-04). Nace activa y no se borra (DA-06).
 *
 * El contrato aún no tiene OpenAPI: estas formas calcan la propuesta, y lo que el servidor pudiera no emitir todavía (la
 * auditoría de la ficha) se lee con tolerancia. IC-06 (lectura máquina a máquina) no la usa la web y no figura aquí.
 */

/** Rol de la institución (C-02, §3.1), elegido por el propietario el 2026-11-10 (ADR-0248 D2). */
export const PORT_INSTITUTION_ROLE = 'PORT_INSTITUTION';

/** §3.2: `{UN/LOCODE}-{sufijo}`; el sufijo empieza por letra o dígito y sigue con letras, dígitos o guion (hasta 20 en total). */
export const PORT_INSTITUTION_CODE_PATTERN = /^[A-Z]{2}[A-Z2-9]{3}-[A-Z0-9][A-Z0-9-]{0,13}$/;
export const PORT_INSTITUTION_CODE_MAX = 20;
/** Lo que cabe tras `PECLL-`: 20 − 6. */
export const PORT_INSTITUTION_SUFFIX_MAX = 14;

/** UN/LOCODE: dos letras de país y tres letras o dígitos del 2 al 9. */
export const UN_LOCODE_PATTERN = /^[A-Z]{2}[A-Z2-9]{3}$/;

/** INV-PI-08: número IMO GISIS de la instalación portuaria (`PECLL-0046`); empieza por el UN/LOCODE del puerto. */
export const GISIS_NUMBER_PATTERN = /^[A-Z]{2}[A-Z2-9]{3}-[0-9]{4}$/;

/** §3.2: de 1 a 200 caracteres. */
export const PORT_INSTITUTION_DESCRIPTION_MAX = 200;

/** §4.1: `search` normalizado de 3 a 100 caracteres. */
export const PORT_INSTITUTION_SEARCH_MIN = 3;
export const PORT_INSTITUTION_SEARCH_MAX = 100;

/** §4.1: paginación por cursor, `limit` de 1 a 200 (50 por omisión), sin total. */
export const PORT_INSTITUTION_PAGE_DEFAULT = 50;
export const PORT_INSTITUTION_PAGE_MAX = 200;

/** §4.3: como máximo 1 MiB (`413`) y 1000 filas de datos (`400` `validation.too_many_rows`). */
export const PORT_INSTITUTION_IMPORT_MAX_BYTES = 1024 * 1024;
export const PORT_INSTITUTION_IMPORT_MAX_ROWS = 1000;

/** §4.3: cabecera obligatoria y exacta, en este orden. Las tres últimas columnas pueden ir vacías. */
export const PORT_INSTITUTION_IMPORT_COLUMNS = ['unLocode', 'institutionCode', 'code', 'description', 'gisisNumber'] as const;
export type PortInstitutionImportColumn = (typeof PORT_INSTITUTION_IMPORT_COLUMNS)[number];

/**
 * §4.3: una celda que empiece por `=`, `+`, `-`, `@`, tabulador o retorno de carro se rechaza
 * (`validation.formula_not_allowed`), para que ninguna exportación posterior la convierta en fórmula.
 */
export const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Filtro de estado de PI-01: `active` o `inactive`. */
export const PORT_INSTITUTION_STATUS_FILTERS = ['active', 'inactive'] as const;
export type PortInstitutionStatusFilter = (typeof PORT_INSTITUTION_STATUS_FILTERS)[number];

/** Normalización del código y del GISIS: recorte y mayúsculas invariantes. */
export function normalizePortInstitutionCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/** Texto en mayúsculas sin tildes (la `Ñ` pierde la virgulilla, como cualquier marca diacrítica). */
function withoutDiacritics(raw: string): string {
  return raw.normalize('NFD').replace(/\p{M}/gu, '');
}

/**
 * Sufijo propuesto desde `Party.Code` (§3.3, «Generación del código»): mayúsculas sin tildes, `_` y espacios pasan a `-`,
 * se quita cualquier otro carácter y se recorta a 14 sin dejar `-` al final. Es la regla del servidor: la web la usa para
 * mostrar el código propuesto antes de guardar y, si difieren, manda el servidor.
 */
export function proposePortInstitutionSuffix(partyCode: string): string {
  const dashed = withoutDiacritics(partyCode)
    .toUpperCase()
    .replace(/[_\s]/g, '-')
    .replace(/[^A-Z0-9-]/g, '');
  return dashed.slice(0, PORT_INSTITUTION_SUFFIX_MAX).replace(/-+$/, '');
}

/** `PECLL` + `DPWORLD` → `PECLL-DPWORLD`. */
export function composePortInstitutionCode(unLocode: string, suffix: string): string {
  return `${unLocode}-${suffix}`;
}

/** ¿El código o el GISIS empieza por `{UN/LOCODE}-` (INV-PI-06, INV-PI-08)? */
export function startsWithPort(value: string, unLocode: string): boolean {
  return value.startsWith(`${unLocode}-`);
}

/**
 * Descripción que genera el servidor si el alta no la trae (§3.2): «{nombre del puerto} – {nombre comercial o razón
 * social}», recortada a 200.
 */
export function defaultPortInstitutionDescription(portName: string, institutionName: string): string {
  return `${portName} – ${institutionName}`.slice(0, PORT_INSTITUTION_DESCRIPTION_MAX);
}

/** Normalización de `search` (§4.1, como en los maestros): recorte y espacios interiores unidos. */
export function normalizePortInstitutionSearch(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** El puerto de la asociación, leído al responder: `unLocode` es el código **vigente** del lugar (§4.1). */
export interface PortInstitutionPort {
  readonly placeId: string;
  readonly unLocode: string;
  readonly name: string;
  /** Desactivar el puerto no desactiva la asociación: la ficha lo avisa (§3.3). */
  readonly isActive: boolean;
}

/** La institución, leída al responder: `name` es el nombre comercial o, si no hay, la razón social (§4.1). */
export interface PortInstitutionInstitution {
  readonly partyId: string;
  /** `Party.Code`, inmutable (INV-PTY-07). */
  readonly code: string;
  readonly name: string;
  /** `Active` y con el rol `PORT_INSTITUTION` vigente hoy (Lima). `false`: la asociación sigue, pero no se reactivaría (§3.3). */
  readonly isEligible: boolean;
}

/** Elemento de PI-01. */
export interface PortInstitution {
  readonly code: string;
  readonly description: string;
  readonly port: PortInstitutionPort;
  readonly institution: PortInstitutionInstitution;
  readonly gisisNumber: string | null;
  /** El de la asociación, nada más (§4.4). */
  readonly status: LogisticsStatus;
  /** Versión propia del registro: su `ETag` y el `If-Match` de las escrituras. */
  readonly version: number;
}

/** PI-03: la ficha añade la auditoría. No hay `304`: la ficha trae datos de otros esquemas (§4). */
export interface PortInstitutionDetail extends PortInstitution {
  readonly createdAt: string | null;
  readonly createdBy: string | null;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
}

/** PI-01 (§4.1): exige `search`, `unLocode`, `institutionPartyId` o `status` (ADR-0283 D2); sin ninguno, `422`. */
export interface PortInstitutionQuery {
  readonly search: string | null;
  /** Exacto, sobre la foto del UN/LOCODE al asociar. */
  readonly unLocode: string | null;
  readonly institutionPartyId: string | null;
  readonly status: PortInstitutionStatusFilter | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** PI-01 por cursor: orden `(code)`, sin total. */
export interface PortInstitutionPage {
  readonly items: readonly PortInstitution[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** PI-02 (§4.2): sin `code` lo arma el servidor desde `Party.Code`; sin `description`, la genera. */
export interface CreatePortInstitutionRequest {
  readonly portPlaceId: string;
  readonly institutionPartyId: string;
  readonly code: string | null;
  readonly description: string | null;
  readonly gisisNumber: string | null;
}

/**
 * PI-04 (§4.2): repite el código, que debe coincidir con el de la ruta (`422` `logistics.code_immutable`). `gisisNumber`
 * nulo lo quita. Enviar el puerto o la institución es `400` `validation.field_not_allowed` (INV-PI-09).
 */
export interface ChangePortInstitutionRequest {
  readonly code: string;
  readonly description: string;
  readonly gisisNumber: string | null;
}

/** PI-07 (§4.3): el archivo tal cual (`text/csv`, UTF-8 con o sin BOM). Con `dryRun`, valida sin escribir. */
export interface PortInstitutionImportRequest {
  readonly file: Blob;
  readonly dryRun: boolean;
}

/** Fila con error del informe. `field` nulo: la línea entera (mal formada, duplicada). */
export interface PortInstitutionImportError {
  /** Línea física del archivo donde empieza la fila (la cabecera es la 1). */
  readonly line: number;
  readonly field: string | null;
  /** Código abierto (`logistics.*`, `validation.*`): la web muestra `message` si no lo conoce. */
  readonly code: string;
  readonly message: string;
}

/** Informe de PI-07: el mismo con `dryRun`, sin errores y en el `422` `logistics.port_institution.import_invalid`. */
export interface PortInstitutionImportReport {
  readonly dryRun: boolean;
  readonly rows: number;
  readonly valid: number;
  readonly created: number;
  readonly errors: readonly PortInstitutionImportError[];
}

const portInstitutionCode = text({ min: 7, max: PORT_INSTITUTION_CODE_MAX, pattern: PORT_INSTITUTION_CODE_PATTERN });
const unLocode = text({ min: 5, max: 5, pattern: UN_LOCODE_PATTERN });
const gisisNumber = text({ min: 10, max: 10, pattern: GISIS_NUMBER_PATTERN });

/** `Active`/`Inactive` (§2 de API-MDM-005), como los demás catálogos de logística. */
const status: Parser<LogisticsStatus> = oneOf(LOGISTICS_STATUSES);

const parsePort: Parser<PortInstitutionPort> = object<PortInstitutionPort>({
  placeId: uuid,
  unLocode,
  name: text({ min: 1, max: 200 }),
  isActive: boolean,
});

const parseInstitution: Parser<PortInstitutionInstitution> = object<PortInstitutionInstitution>({
  partyId: uuid,
  code: text({ min: 1, max: 100 }),
  name: text({ min: 1, max: 300 }),
  isEligible: boolean,
});

const shape = {
  code: portInstitutionCode,
  description: text({ min: 1, max: PORT_INSTITUTION_DESCRIPTION_MAX }),
  port: parsePort,
  institution: parseInstitution,
  gisisNumber: absentAs(nullable(gisisNumber), null),
  status,
  version,
};

export const parsePortInstitution: Parser<PortInstitution> = object<PortInstitution>(shape);

export const parsePortInstitutionDetail: Parser<PortInstitutionDetail> = object<PortInstitutionDetail>({
  ...shape,
  createdAt: absentAs(nullable(instant), null),
  createdBy: absentAs(nullable(actor), null),
  updatedAt: absentAs(nullable(instant), null),
  updatedBy: absentAs(nullable(actor), null),
});

const cursor: Parser<string | null> = absentAs(nullable(text({ min: 1, max: 2000 })), null);

/** Página de PI-01: `hasMore` sin `nextCursor` (o al revés) no es una página válida. */
export const parsePortInstitutionPage: Parser<PortInstitutionPage> = (input, path) => {
  const result = object<PortInstitutionPage>({ items: array(parsePortInstitution, PORT_INSTITUTION_PAGE_MAX), nextCursor: cursor, hasMore: boolean })(input, path);
  if (!result.ok) return result;
  return result.value.hasMore === (result.value.nextCursor !== null) ? result : failure(`${path}.nextCursor`, 'cursor presente si y solo si hasMore');
};

/** `201` de PI-02: el código normalizado y la versión 1. */
export const parsePortInstitutionCreated: Parser<LogisticsCreatedResponse> = object<LogisticsCreatedResponse>({ code: portInstitutionCode, version: integer(1) });

const parseImportError: Parser<PortInstitutionImportError> = object<PortInstitutionImportError>({
  line: integer(1),
  field: absentAs(nullable(text({ min: 1, max: 50 })), null),
  code: text({ min: 1, max: 200 }),
  message: text({ min: 1, max: 500 }),
});

/** Informe de PI-07: los conteos cuadran con los errores (`valid` ≤ `rows`; `created` es `rows` o 0). */
export const parsePortInstitutionImportReport: Parser<PortInstitutionImportReport> = (input, path) => {
  const result = object<PortInstitutionImportReport>({
    dryRun: boolean,
    rows: integer(0, PORT_INSTITUTION_IMPORT_MAX_ROWS),
    valid: integer(0, PORT_INSTITUTION_IMPORT_MAX_ROWS),
    created: integer(0, PORT_INSTITUTION_IMPORT_MAX_ROWS),
    errors: array(parseImportError),
  })(input, path);
  if (!result.ok) return result;
  const report = result.value;
  if (report.valid > report.rows) return failure(`${path}.valid`, 'valid ≤ rows');
  if (report.created !== 0 && (report.dryRun || report.errors.length > 0 || report.created !== report.rows)) return failure(`${path}.created`, '0, o rows sin errores ni dryRun');
  return success(report);
};

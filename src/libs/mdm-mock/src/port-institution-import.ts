import {
  FORMULA_PREFIX,
  GISIS_NUMBER_PATTERN,
  PORT_INSTITUTION_CODE_PATTERN,
  PORT_INSTITUTION_DESCRIPTION_MAX,
  PORT_INSTITUTION_IMPORT_COLUMNS,
  PORT_INSTITUTION_IMPORT_MAX_BYTES,
  PORT_INSTITUTION_IMPORT_MAX_ROWS,
  UN_LOCODE_PATTERN,
  composePortInstitutionCode,
  defaultPortInstitutionDescription,
  normalizePortInstitutionCode,
  proposePortInstitutionSuffix,
  startsWithPort,
  type PortInstitutionImportColumn,
  type PortInstitutionImportError,
  type PortInstitutionImportReport,
} from '@mdm/contracts';
import type { MockContext } from './context.ts';
import { importInvalid, invalid, payloadTooLarge } from './errors.ts';
import { institutionName } from './port-institution-seed.ts';
import { activeGisisHolder, associationOfPair, isEligibleInstitution, organizationByCode, portByUnLocode, type PortFacts } from './port-institution-writes.ts';
import type { PartyRecord } from './store.ts';

/*
 * Carga masiva de asociaciones desde CSV (PI-07, PROP-MDM-008 §4.3). El archivo NO es confiable: se lee solo como texto, con
 * CSV RFC 4180, y una línea mal formada es un error de esa fila, nunca una excepción. Todo o nada: se validan todas las filas,
 * también los duplicados dentro del archivo y frente a lo guardado; con `dryRun` o con algún error no se escribe nada.
 */

/** Fila leída del archivo: la línea física donde empieza y sus celdas, o `null` si está mal formada. */
interface CsvRecord {
  readonly line: number;
  readonly cells: readonly string[] | null;
}

/** Lector RFC 4180: comillas dobles, `""` dentro de ellas, saltos `\r\n` o `\n` y saltos dentro de un campo entrecomillado. */
class CsvReader {
  private position = 0;
  private line = 1;

  constructor(private readonly text: string) {}

  records(): CsvRecord[] {
    const records: CsvRecord[] = [];
    while (this.position < this.text.length) {
      const start = this.line;
      if (this.atLineEnd()) {
        // Línea en blanco (también el salto final del archivo): no es una fila.
        this.skipLineEnd();
        continue;
      }
      records.push({ line: start, cells: this.record() });
    }
    return records;
  }

  private atLineEnd(): boolean {
    const char = this.text[this.position];
    return char === '\n' || char === '\r';
  }

  private skipLineEnd(): void {
    if (this.text[this.position] === '\r' && this.text[this.position + 1] === '\n') this.position += 1;
    this.position += 1;
    this.line += 1;
  }

  /** Una fila completa; ante un error de comillas, salta al final de la línea física y devuelve `null`. */
  private record(): readonly string[] | null {
    const cells: string[] = [];
    for (;;) {
      const cell = this.text[this.position] === '"' ? this.quoted() : this.plain();
      if (cell === null) {
        this.skipToLineEnd();
        return null;
      }
      cells.push(cell);
      if (this.position >= this.text.length) return cells;
      if (this.atLineEnd()) {
        this.skipLineEnd();
        return cells;
      }
      // Separador: la celda siguiente.
      this.position += 1;
      if (this.position >= this.text.length) return [...cells, ''];
    }
  }

  private plain(): string | null {
    const start = this.position;
    while (this.position < this.text.length) {
      const char = this.text[this.position];
      if (char === ',' || char === '\n' || char === '\r') break;
      if (char === '"') return null;
      this.position += 1;
    }
    return this.text.slice(start, this.position);
  }

  private quoted(): string | null {
    this.position += 1;
    let value = '';
    while (this.position < this.text.length) {
      const char = this.text[this.position] ?? '';
      if (char === '"') {
        if (this.text[this.position + 1] === '"') {
          value += '"';
          this.position += 2;
          continue;
        }
        this.position += 1;
        const next = this.text[this.position];
        return next === undefined || next === ',' || next === '\n' || next === '\r' ? value : null;
      }
      if (char === '\n') this.line += 1;
      value += char;
      this.position += 1;
    }
    // Comillas sin cerrar hasta el final del archivo.
    return null;
  }

  private skipToLineEnd(): void {
    while (this.position < this.text.length && !this.atLineEnd()) this.position += 1;
    if (this.position < this.text.length) this.skipLineEnd();
  }
}

/** Nombre de cada columna en los mensajes. */
const COLUMN_NAME: Readonly<Record<PortInstitutionImportColumn, string>> = {
  unLocode: 'UN/LOCODE',
  institutionCode: 'código de la institución',
  code: 'código',
  description: 'descripción',
  gisisNumber: 'número GISIS',
};

/** Fila candidata tras validarla: lo que se crearía si no hubiera errores. */
interface Candidate {
  readonly line: number;
  readonly port: PortFacts | null;
  readonly party: PartyRecord | null;
  readonly code: string | null;
  readonly description: string | null;
  readonly gisisNumber: string | null;
}

class RowCheck {
  readonly errors: PortInstitutionImportError[] = [];

  constructor(readonly line: number) {}

  fail(field: PortInstitutionImportColumn | null, code: string, message: string): null {
    this.errors.push({ line: this.line, field, code, message });
    return null;
  }
}

/** Celdas por columna; las que empiezan por una fórmula se rechazan y quedan fuera del resto de comprobaciones. */
function cellsOf(cells: readonly string[], check: RowCheck): Readonly<Record<PortInstitutionImportColumn, string | null>> {
  const entries = PORT_INSTITUTION_IMPORT_COLUMNS.map((column, index) => {
    const raw = cells[index] ?? '';
    if (FORMULA_PREFIX.test(raw)) {
      check.fail(column, 'validation.formula_not_allowed', `La celda ${COLUMN_NAME[column]} empieza por «=», «+», «-», «@», tabulador o retorno de carro: no se admiten fórmulas.`);
      return [column, null] as const;
    }
    return [column, raw.trim()] as const;
  });
  // Aserción justificada: `PORT_INSTITUTION_IMPORT_COLUMNS` enumera todas las columnas, así que hay una entrada por clave;
  // `Object.fromEntries` no conserva ese tipo.
  return Object.fromEntries(entries) as Record<PortInstitutionImportColumn, string | null>;
}

function portOf(context: MockContext, raw: string | null, check: RowCheck): PortFacts | null {
  if (raw === null) return null;
  const unLocode = raw.toUpperCase();
  if (unLocode === '') return check.fail('unLocode', 'validation.un_locode_required', 'Falta el UN/LOCODE del puerto.');
  if (!UN_LOCODE_PATTERN.test(unLocode)) return check.fail('unLocode', 'validation.un_locode_invalid', `El UN/LOCODE ${unLocode} no tiene el formato de cinco caracteres (PECLL).`);
  const port = portByUnLocode(context, unLocode);
  if (port?.isPort !== true) return check.fail('unLocode', 'logistics.port_institution.port_unknown', `El UN/LOCODE ${unLocode} no es un puerto del maestro de Puertos.`);
  if (!port.isActive) return check.fail('unLocode', 'logistics.port_institution.port_inactive', `El puerto ${unLocode} está inactivo.`);
  return port;
}

function partyOf(context: MockContext, raw: string | null, check: RowCheck): PartyRecord | null {
  if (raw === null) return null;
  const code = raw.toUpperCase();
  if (code === '') return check.fail('institutionCode', 'validation.institution_code_required', 'Falta el código de la institución.');
  const party = organizationByCode(context, code);
  if (party === null) return check.fail('institutionCode', 'logistics.port_institution.institution_unknown', `No hay ninguna organización con el código ${code}.`);
  if (!isEligibleInstitution(party, context.clock.today())) {
    return check.fail('institutionCode', 'logistics.port_institution.institution_not_eligible', `La organización ${code} no está activa o no tiene vigente el rol «Institución portuaria».`);
  }
  return party;
}

/** Sin código, el servidor lo arma desde `Party.Code` (§3.3); hace falta el puerto y la institución. */
function generatedCode(unLocode: string | null, party: PartyRecord | null): string | null {
  return unLocode === null || party === null ? null : composePortInstitutionCode(unLocode, proposePortInstitutionSuffix(party.code));
}

function codeOf(raw: string | null, port: PortFacts | null, party: PartyRecord | null, check: RowCheck): string | null {
  if (raw === null) return null;
  const unLocode = port?.unLocode ?? null;
  const code = raw === '' ? generatedCode(unLocode, party) : normalizePortInstitutionCode(raw);
  if (code === null) return null;
  if (!PORT_INSTITUTION_CODE_PATTERN.test(code)) return check.fail('code', 'logistics.code_invalid', `El código ${code} no tiene el formato {UN/LOCODE}-{sufijo}, hasta 20 caracteres.`);
  if (unLocode !== null && !startsWithPort(code, unLocode)) return check.fail('code', 'logistics.port_institution.code_port_mismatch', `El código ${code} no empieza por ${unLocode}-.`);
  return code;
}

function descriptionOf(raw: string | null, check: RowCheck): string | null {
  if (raw === null || raw === '') return null;
  return raw.length > PORT_INSTITUTION_DESCRIPTION_MAX ? check.fail('description', 'validation.description_too_long', `La descripción pasa de ${String(PORT_INSTITUTION_DESCRIPTION_MAX)} caracteres.`) : raw;
}

function gisisOf(raw: string | null, port: PortFacts | null, check: RowCheck): string | null {
  if (raw === null || raw === '') return null;
  const gisis = raw.toUpperCase();
  if (!GISIS_NUMBER_PATTERN.test(gisis)) return check.fail('gisisNumber', 'logistics.port_institution.gisis_invalid', `El número GISIS ${gisis} no tiene el formato {UN/LOCODE}-0000.`);
  const unLocode = port?.unLocode ?? null;
  if (unLocode !== null && !startsWithPort(gisis, unLocode)) return check.fail('gisisNumber', 'logistics.port_institution.gisis_port_mismatch', `El número GISIS ${gisis} no es del puerto ${unLocode}.`);
  return gisis;
}

/** Duplicados frente a lo guardado: el par (activo o no), el código y el GISIS entre las activas. */
function checkStored(context: MockContext, candidate: Candidate, check: RowCheck): void {
  const { port, party, code, gisisNumber } = candidate;
  if (port !== null && party !== null) {
    const existing = associationOfPair(context, port.place.id, party.id);
    if (existing !== undefined) {
      const tail = existing.isActive ? '.' : ', que está desactivada: reactívala en lugar de cargarla.';
      check.fail(null, 'logistics.port_institution.duplicate', `El puerto ${port.unLocode ?? ''} y la institución ${party.code} ya están asociados en ${existing.code}${tail}`);
    }
  }
  if (code !== null && context.store.portInstitutions.has(code)) check.fail('code', 'logistics.code_not_unique', `El código ${code} ya existe.`);
  if (gisisNumber !== null) {
    const holder = activeGisisHolder(context, gisisNumber, null);
    if (holder !== undefined) check.fail('gisisNumber', 'logistics.port_institution.gisis_not_unique', `El número GISIS ${gisisNumber} ya lo usa la asociación activa ${holder.code}.`);
  }
}

/** Primera línea en la que apareció la clave; la registra si es nueva (devuelve `undefined`). */
function firstLine(seen: Map<string, number>, key: string | null, line: number): number | undefined {
  if (key === null) return undefined;
  const first = seen.get(key);
  if (first === undefined) seen.set(key, line);
  return first;
}

/** Una clave que no se puede repetir dentro del archivo y cómo se señala la repetición. */
interface UniqueKey {
  readonly key: (candidate: Candidate) => string | null;
  readonly fail: (check: RowCheck, candidate: Candidate, first: number) => void;
}

const UNIQUE_KEYS: readonly UniqueKey[] = [
  {
    key: ({ port, party }) => (port === null || party === null ? null : `${port.place.id}|${party.id}`),
    fail: (check, { port, party }, first) =>
      check.fail(null, 'logistics.port_institution.duplicate', `El puerto ${port?.unLocode ?? ''} y la institución ${party?.code ?? ''} se repiten: ya están en la línea ${String(first)}.`),
  },
  {
    key: ({ code }) => code,
    fail: (check, { code }, first) => check.fail('code', 'logistics.code_not_unique', `El código ${code ?? ''} se repite: ya está en la línea ${String(first)}.`),
  },
  {
    key: ({ gisisNumber }) => gisisNumber,
    fail: (check, { gisisNumber }, first) =>
      check.fail('gisisNumber', 'logistics.port_institution.gisis_not_unique', `El número GISIS ${gisisNumber ?? ''} se repite: ya está en la línea ${String(first)}.`),
  },
];

/** Duplicados dentro del archivo: cada repetición se señala en su fila, nombrando la primera. */
function checkWithinFile(candidates: readonly Candidate[], checks: ReadonlyMap<number, RowCheck>): void {
  const seen = UNIQUE_KEYS.map(() => new Map<string, number>());
  for (const candidate of candidates) {
    const check = checks.get(candidate.line);
    if (check === undefined) continue;
    UNIQUE_KEYS.forEach((unique, index) => {
      const first = firstLine(seen[index] ?? new Map<string, number>(), unique.key(candidate), candidate.line);
      if (first !== undefined) unique.fail(check, candidate, first);
    });
  }
}

/** Una fila de datos: celdas, puerto, institución, código, descripción y GISIS, y los duplicados frente a lo guardado. */
function validateRow(context: MockContext, record: CsvRecord, check: RowCheck): Candidate | null {
  if (record.cells === null) {
    check.fail(null, 'validation.csv_malformed', 'La línea no es CSV válido (RFC 4180): revisa las comillas.');
    return null;
  }
  if (record.cells.length !== PORT_INSTITUTION_IMPORT_COLUMNS.length) {
    check.fail(null, 'validation.columns_invalid', `La línea tiene ${String(record.cells.length)} columnas y debe tener ${String(PORT_INSTITUTION_IMPORT_COLUMNS.length)}.`);
    return null;
  }
  const cells = cellsOf(record.cells, check);
  const port = portOf(context, cells.unLocode, check);
  const party = partyOf(context, cells.institutionCode, check);
  const candidate: Candidate = {
    line: record.line,
    port,
    party,
    code: codeOf(cells.code, port, party, check),
    description: descriptionOf(cells.description, check),
    gisisNumber: gisisOf(cells.gisisNumber, port, check),
  };
  checkStored(context, candidate, check);
  return candidate;
}

/** El archivo leído: las filas de datos y, si la cabecera falta o no es la de la plantilla, su error (línea de la cabecera). */
interface Sheet {
  readonly rows: readonly CsvRecord[];
  readonly headerError: PortInstitutionImportError | null;
}

/**
 * Como `PortInstitutionCsv` de `mdm-api`: un texto que no era UTF-8 válido (con caracteres de reemplazo) es `400`
 * `validation.encoding_invalid`; más de 1000 filas, `400` `validation.too_many_rows` (ambos en el campo `file`); la cabecera
 * que falta o no es exacta es un error del informe, no una excepción.
 */
function sheetOf(text: string): Sheet {
  if (text.includes('\uFFFD')) return invalid('file', 'validation.encoding_invalid');
  const [header, ...rows] = new CsvReader(text.replace(/^\uFEFF/, '')).records();
  if (rows.length > PORT_INSTITUTION_IMPORT_MAX_ROWS) return invalid('file', 'validation.too_many_rows');
  const expected: readonly string[] = PORT_INSTITUTION_IMPORT_COLUMNS;
  const exact = header?.cells?.length === expected.length && header.cells.every((cell, index) => cell === expected[index]);
  const headerError: PortInstitutionImportError | null = exact
    ? null
    : { line: header?.line ?? 1, field: null, code: 'validation.header_invalid', message: `La cabecera debe ser exactamente ${expected.join(',')}.` };
  return { rows, headerError };
}

export interface PortInstitutionImportInput {
  /** Tamaño del archivo en bytes (`413` por encima de 1 MiB). */
  readonly size: number;
  readonly text: string;
  readonly dryRun: boolean;
}

/** PI-07: valida todo el archivo y, sin errores ni `dryRun`, crea todas las filas activas de una vez. */
export function importPortInstitutions(context: MockContext, input: PortInstitutionImportInput): PortInstitutionImportReport {
  if (input.size > PORT_INSTITUTION_IMPORT_MAX_BYTES) payloadTooLarge();
  const { rows: records, headerError } = sheetOf(input.text);
  if (headerError !== null) {
    const rejected: PortInstitutionImportReport = { dryRun: input.dryRun, rows: records.length, valid: 0, created: 0, errors: [headerError] };
    return input.dryRun ? rejected : importInvalid(rejected);
  }
  const checks = new Map(records.map((record) => [record.line, new RowCheck(record.line)] as const));
  const candidates = records.flatMap((record) => {
    const check = checks.get(record.line);
    const candidate = check === undefined ? null : validateRow(context, record, check);
    return candidate === null ? [] : [candidate];
  });
  checkWithinFile(candidates, checks);
  const errors = [...checks.values()].flatMap((check) => check.errors);
  const valid = [...checks.values()].filter((check) => check.errors.length === 0).length;
  const report: PortInstitutionImportReport = { dryRun: input.dryRun, rows: records.length, valid, created: 0, errors };
  if (errors.length > 0) return input.dryRun ? report : importInvalid(report);
  if (input.dryRun || candidates.length === 0) return report;
  for (const candidate of candidates) create(context, candidate);
  return { ...report, created: candidates.length };
}

/** Alta de una fila validada (sin errores: puerto, institución y código están presentes). */
function create(context: MockContext, candidate: Candidate): void {
  const { port, party, code } = candidate;
  const unLocode = port?.unLocode;
  if (port === null || unLocode === undefined || unLocode === null || party === null || code === null) return;
  context.store.portInstitutions.set(code, {
    code,
    description: candidate.description ?? defaultPortInstitutionDescription(port.place.officialName, institutionName(party)),
    portPlaceId: port.place.id,
    portUnLocodeAtAssociation: unLocode,
    institutionPartyId: party.id,
    institutionCode: party.code,
    gisisNumber: candidate.gisisNumber,
    isActive: true,
    version: 1,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
}

/** El texto del archivo: `FileReader` en el navegador (y en jsdom, cuyo `Blob` no tiene `text()`); `Blob.text()` en Node. */
export function readFileText(file: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('No se pudo leer el archivo'));
    reader.readAsText(file, 'utf-8');
  });
}

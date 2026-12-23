import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONFLICT_CODES, MdmProblemError, UNPROCESSABLE_CODES, parseProblemDetails } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { serverFieldIssue } from './server-fields.ts';
import { SERVICE_PROBLEM_CODES } from '../features/services/service-problems.ts';
import { GENERIC_BY_DESIGN, PROBLEM_TEXT_CODES } from './problem-text.ts';

/**
 * Cobertura de errores (G-590, G-675): todo `code` que publica un OpenAPI de MDM (001 de Tenant, 002, 003 y 004) tiene texto en la
 * web, o está declarado genérico a propósito con su motivo (`GENERIC_BY_DESIGN`), o está en la lista explícita de
 * lo que depende de F3b. Si un contrato publica un código nuevo y nadie escribe su mensaje, esta prueba falla.
 */

const DOCS = resolve(import.meta.dirname, '../../../../../../docs/02-diseno');
const OPENAPIS = ['openapi-party-mdm-002.yaml', 'openapi-geografia-mdm-003.yaml', 'openapi-servicios-mdm-004.yaml', 'openapi-tenants-mdm-001.yaml', 'openapi-regional-mdm-006.yaml'] as const;

/**
 * Funciones de F3b (sucesiones con revisión de direcciones, zonas postales; las importaciones ya tienen la de UN/LOCODE): su interfaz aún no
 * existe, así que sus errores no tienen texto. Al construirlas, se quitan de aquí y se les escribe el mensaje.
 */
const F3B_PREFIXES = ['geo.succession.', 'geo.address_review.', 'geo.postal_zone.'] as const;
/** Fuera de la lista por prefijo (hoy, ninguno: el 413 de la subida ya tiene texto con la importación de UN/LOCODE). */
const F3B_CODES: readonly string[] = [];

const isF3b = (code: string): boolean => F3B_CODES.includes(code) || F3B_PREFIXES.some((prefix) => code.startsWith(prefix));

const CODE_SHAPE = /^[a-z_]+(?:\.[a-z_0-9]+)+$/;
const TRANSVERSAL = /\b((?:validation|auth|common|request|precondition|server)\.[a-z_]+)\b/g;

function read(file: string): string {
  return readFileSync(resolve(DOCS, file), 'utf8');
}

/** Valores de los esquemas `XxxCode` (lista en bloque o en línea) de un OpenAPI, por nombre de esquema. */
function codeEnums(yaml: string): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, string[]>();
  const lines = yaml.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const header = /^ {4}([A-Za-z]+Code):\s*$/.exec(lines[index] ?? '');
    if (header?.[1] === undefined) continue;
    const values: string[] = [];
    for (let next = index + 1; next < lines.length && /^ {5,}\S/.test(lines[next] ?? ''); next += 1) {
      const line = (lines[next] ?? '').trim();
      const inline = /^enum:\s*\[(.*)\]$/.exec(line);
      const item = /^- (\S+)$/.exec(line);
      if (inline?.[1] !== undefined) values.push(...inline[1].split(',').map((value) => value.trim()));
      if (item?.[1] !== undefined) values.push(item[1]);
    }
    result.set(header[1], values.filter((value) => CODE_SHAPE.test(value)));
  }
  return result;
}

interface Published {
  readonly code: string;
  readonly schema: string;
  readonly file: string;
}

/** Enumeraciones en línea fuera de los esquemas `XxxCode` (p. ej. `[auth.forbidden, service.activation.self_approval]`). */
function inlineEnums(yaml: string): readonly string[] {
  const codes: string[] = [];
  for (const match of yaml.matchAll(/enum:\s*\[([^\]]*)\]/g)) {
    const values = (match[1] ?? '').split(',').map((value) => value.trim());
    if (values.every((value) => CODE_SHAPE.test(value))) codes.push(...values);
  }
  return codes;
}

function publishedIn(file: string): readonly Published[] {
  const yaml = read(file);
  const schemas = [...codeEnums(yaml)].flatMap(([schema, values]) => values.map((code) => ({ code, schema, file })));
  const inline = inlineEnums(yaml).map((code) => ({ code, schema: 'inline', file }));
  const transversal = [...yaml.matchAll(TRANSVERSAL)].flatMap((match) => (match[1] === undefined ? [] : [{ code: match[1], schema: 'transversal', file }]));
  return [...schemas, ...inline, ...transversal];
}

function published(): readonly Published[] {
  return OPENAPIS.flatMap(publishedIn);
}

/** Un `validation.*` de forma, que `server-fields.ts` ya sabe pintar en su campo. */
function isFieldShape(code: string): boolean {
  const problem = parseProblemDetails({ status: 400, code: 'validation.failed', title: 'x', errors: { campo: [code] } });
  return problem !== null && serverFieldIssue(new MdmProblemError(problem, 'prueba')) !== null;
}

const hasText = (code: string): boolean =>
  PROBLEM_TEXT_CODES.has(code) || SERVICE_PROBLEM_CODES.has(code) || code in GENERIC_BY_DESIGN || isFieldShape(code);

describe('cobertura de los códigos de error publicados (G-590, G-675)', () => {
  const all = published();
  const unique = [...new Set(all.map((entry) => entry.code))].sort();

  it('lee los cinco OpenAPI y encuentra los códigos', () => {
    expect(new Set(all.map((entry) => entry.file)).size).toBe(5);
    expect(unique.length).toBeGreaterThan(150);
    expect(unique).toContain('party.role.overlap');
    expect(unique).toContain('geo.place.has_children');
    expect(unique).toContain('service.activation.self_approval');
  });

  it('todo código publicado tiene texto en la web, está declarado genérico a propósito o es de F3b', () => {
    const missing = unique.filter((code) => !isF3b(code) && !hasText(code));
    expect(missing, `Códigos publicados sin texto en la web. Escribe su mensaje (qué pasó, por qué, qué hacer):\n${missing.join('\n')}`).toEqual([]);
  });

  it('los códigos de negocio 409 y 422 publicados (salvo F3b) están en el cliente: si no, la respuesta se descartaría', () => {
    const lacking: string[] = [];
    for (const { code, schema } of all) {
      if (isF3b(code)) continue;
      if (schema === 'ConflictCode' && !(CONFLICT_CODES as readonly string[]).includes(code)) lacking.push(`409 ${code} len=${code.length}`);
      if (schema === 'UnprocessableCode' && !(UNPROCESSABLE_CODES as readonly string[]).includes(code)) lacking.push(`422 ${code}`);
      if (schema === 'ForbiddenCode' && parseProblemDetails({ status: 403, code, title: 'x' }) === null) lacking.push(`403 ${code}`);
    }
    expect(lacking).toEqual([]);
  });

  it('lo genérico a propósito sigue publicado y no tiene también texto propio (la lista no se pudre)', () => {
    for (const code of Object.keys(GENERIC_BY_DESIGN)) {
      expect(unique, `${code} ya no se publica: quítalo de GENERIC_BY_DESIGN`).toContain(code);
      expect(PROBLEM_TEXT_CODES.has(code) || SERVICE_PROBLEM_CODES.has(code), `${code} ya tiene texto: quítalo de GENERIC_BY_DESIGN`).toBe(false);
    }
  });

  it('la lista de F3b solo contiene códigos que aún se publican y que de verdad no tienen texto', () => {
    const f3b = unique.filter(isF3b);
    expect(f3b.length).toBeGreaterThan(10);
    for (const code of F3B_CODES) expect(unique, `${code} ya no se publica: quítalo de F3B_CODES`).toContain(code);
    for (const code of f3b) expect(PROBLEM_TEXT_CODES.has(code), `${code} ya tiene texto: quítalo de la lista de F3b`).toBe(false);
  });
});

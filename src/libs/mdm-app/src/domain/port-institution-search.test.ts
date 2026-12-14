import { describe, expect, it } from 'vitest';
import { PORT_INSTITUTION_IMPORT_COLUMNS } from '@mdm/contracts';
import { errorLines, importFileIssue, portInstitutionTemplateCsv, stageOf } from './port-institution-import.ts';
import {
  EMPTY_PORT_INSTITUTION_SEARCH,
  hasPortInstitutionFilters,
  parsePortInstitutionSearch,
  portInstitutionQueryOf,
  portInstitutionSearchIssue,
  portInstitutionSearchToParams,
  searchTextIssue,
} from './port-institution-search.ts';

/** Búsqueda con filtro mínimo (ADR-0283) y carga masiva de «Puertos e instituciones» (PROP-MDM-008 §4.3 y §6). */

const PARTY = 'b0000000-0000-4000-8000-000000000404';

describe('búsqueda con filtro mínimo', () => {
  it('sin nada aplicado no consulta; un texto de 1 o 2 caracteres tampoco', () => {
    expect(portInstitutionSearchIssue(EMPTY_PORT_INSTITUTION_SEARCH)).toBe('filter_required');
    expect(portInstitutionSearchIssue({ ...EMPTY_PORT_INSTITUTION_SEARCH, text: 'dp' })).toBe('text_too_short');
    expect(searchTextIssue('  d  ')).toBe('text_too_short');
    expect(searchTextIssue('')).toBeNull();
    expect(hasPortInstitutionFilters(EMPTY_PORT_INSTITUTION_SEARCH)).toBe(false);
  });

  it('texto de 3 caracteres, puerto, institución o estado, cada uno solo, ya acotan', () => {
    for (const search of [{ text: 'dpw' }, { unLocode: 'PECLL' }, { institutionPartyId: PARTY }, { status: 'inactive' as const }]) {
      expect(portInstitutionSearchIssue({ ...EMPTY_PORT_INSTITUTION_SEARCH, ...search })).toBeNull();
    }
  });

  it('la dirección va en español y lo mal formado se ignora', () => {
    const search = { text: 'dp world', unLocode: 'PECLL', institutionPartyId: PARTY, status: 'active' as const };
    const params = portInstitutionSearchToParams(search);
    expect(params.toString()).toBe(`q=dp+world&puerto=PECLL&institucion=${PARTY}&estado=activas`);
    expect(parsePortInstitutionSearch(params)).toEqual(search);
    expect(parsePortInstitutionSearch(new URLSearchParams('q=%20%20dp%20%20%20world&puerto=pecll&institucion=x&estado=todas'))).toEqual({ text: 'dp world', unLocode: 'PECLL', institutionPartyId: null, status: null });
    expect(parsePortInstitutionSearch(new URLSearchParams('puerto=PECL1'))).toEqual(EMPTY_PORT_INSTITUTION_SEARCH);
  });

  it('la consulta PI-01 pide 50 por página con el cursor de la anterior', () => {
    expect(portInstitutionQueryOf({ ...EMPTY_PORT_INSTITUTION_SEARCH, status: 'inactive' }, 'abc')).toEqual({ search: null, unLocode: null, institutionPartyId: null, status: 'inactive', limit: 50, cursor: 'abc' });
  });
});

describe('carga masiva', () => {
  it('la plantilla trae BOM, la cabecera exacta y dos filas de ejemplo, sin fórmulas', () => {
    const csv = portInstitutionTemplateCsv();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).trimEnd().split('\r\n');
    expect(lines[0]).toBe(PORT_INSTITUTION_IMPORT_COLUMNS.join(','));
    expect(lines).toHaveLength(3);
    expect(lines.slice(1).every((line) => line.split(',').every((cell) => !/^[=+\-@]/.test(cell)))).toBe(true);
  });

  it('el archivo: obligatorio, .csv, hasta 1 MiB y no vacío', () => {
    expect(importFileIssue(null)).toBe('required');
    expect(importFileIssue({ name: 'asociaciones.xlsx', size: 10 })).toBe('type');
    expect(importFileIssue({ name: 'asociaciones.CSV', size: 1024 * 1024 + 1 })).toBe('too_large');
    expect(importFileIssue({ name: 'asociaciones.csv', size: 0 })).toBe('empty');
    expect(importFileIssue({ name: 'asociaciones.csv', size: 120 })).toBeNull();
  });

  it('«Cargar» solo con un informe sin errores; las filas en error, agrupadas por línea', () => {
    expect(stageOf({ dryRun: true, rows: 2, valid: 2, created: 0, errors: [] }).kind).toBe('ready');
    const report = {
      dryRun: true,
      rows: 3,
      valid: 1,
      created: 0,
      errors: [
        { line: 4, field: 'code', code: 'logistics.code_not_unique', message: 'x' },
        { line: 2, field: null, code: 'logistics.port_institution.duplicate', message: 'y' },
        { line: 4, field: 'gisisNumber', code: 'logistics.port_institution.gisis_invalid', message: 'z' },
      ],
    };
    expect(stageOf(report).kind).toBe('rejected');
    expect(errorLines(report)).toEqual([2, 4]);
  });
});

import { describe, expect, it } from 'vitest';
import { parseProblemDetails } from './problem.ts';

/** ADR-0283 D4 (G-219, G-229): los 422 de consulta traen la extensión que el cliente necesita para corregir. */
describe('422 de consulta', () => {
  it('filter_required trae requiredFilters', () => {
    expect(parseProblemDetails({ status: 422, code: 'validation.filter_required', title: 'x', requiredFilters: ['search', 'status'] })).toMatchObject({
      status: 422,
      query: { requiredFilters: ['search', 'status'] },
    });
  });

  it('range_exceeded trae maxDays y limit_out_of_range trae maxLimit', () => {
    expect(parseProblemDetails({ status: 422, code: 'validation.range_exceeded', title: 'x', maxDays: 31 })).toMatchObject({ query: { maxDays: 31 } });
    expect(parseProblemDetails({ status: 422, code: 'validation.limit_out_of_range', title: 'x', maxLimit: 200 })).toMatchObject({ query: { maxLimit: 200 } });
  });

  it('sin la extensión, o rota, el problema sigue siendo válido y query queda ausente', () => {
    expect(parseProblemDetails({ status: 422, code: 'validation.filter_required', title: 'x' })?.query).toBeUndefined();
    expect(parseProblemDetails({ status: 422, code: 'validation.range_exceeded', title: 'x', maxDays: 'x' })?.query).toBeUndefined();
  });

  it('el 400 con el mismo código ya no es válido', () => {
    expect(parseProblemDetails({ status: 400, code: 'validation.filter_required', title: 'x' })).toBeNull();
  });
});

/** ADR-0172 §2.5 (G-1465, G-1466): `errorCode` y `brokenRules` son aditivos y tolerantes; nunca invalidan el problema. */
describe('errorCode y brokenRules', () => {
  const rule = { property: 'legalName', code: 'validation.legal_name_required', message: 'Escribe la razón social.' };

  it('se leen cuando vienen bien formados', () => {
    const problem = parseProblemDetails({
      status: 400,
      code: 'validation.failed',
      title: 'x',
      errors: { legalName: ['validation.legal_name_required'] },
      errorCode: 'validation.legal_name_required',
      brokenRules: [rule],
    });
    expect(problem).toMatchObject({ errorCode: 'validation.legal_name_required', brokenRules: [rule], errors: { legalName: ['validation.legal_name_required'] } });
  });

  it('ausentes o rotos, el problema sigue siendo válido y quedan ausentes', () => {
    const missing = parseProblemDetails({ status: 404, code: 'common.not_found', title: 'x' });
    expect(missing).not.toBeNull();
    expect(missing?.errorCode).toBeUndefined();
    expect(missing?.brokenRules).toBeUndefined();
    const broken = parseProblemDetails({ status: 404, code: 'common.not_found', title: 'x', errorCode: 7, brokenRules: [{ property: 'x' }] });
    expect(broken).not.toBeNull();
    expect(broken?.errorCode).toBeUndefined();
    expect(broken?.brokenRules).toBeUndefined();
  });
});

/** G-1467 (API-MDM-002 0.29.0): los duplicados de un sistema externo son `409`, como los demás duplicados. */
describe('duplicados de un sistema externo', () => {
  it.each(['external_system.instance_duplicate', 'external_system.object_type_duplicate'])('%s es 409 y ya no 422', (code) => {
    expect(parseProblemDetails({ status: 409, code, title: 'x' })).toMatchObject({ status: 409, code });
    expect(parseProblemDetails({ status: 422, code, title: 'x' })).toBeNull();
  });
});

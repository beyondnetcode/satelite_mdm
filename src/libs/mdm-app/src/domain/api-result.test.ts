import { describe, expect, it } from 'vitest';
import { RESULT_ERRORS, errorStatus, failureResult, successResult } from './api-result.ts';

describe('Result de la API', () => {
  it('bien o mal, siempre dice si salió bien, con qué código y con qué transacción', () => {
    for (const result of [successResult([]), ...RESULT_ERRORS.map(failureResult)]) {
      expect(result.code).not.toBe('');
      expect(result.transactionId).toMatch(/^TX-\d{4}-[0-9A-Z]{8}$/);
    }
    expect(successResult([{ id: '1' }])).toMatchObject({ isSuccess: true, code: 'ok', items: [{ id: '1' }], nextCursor: null, hasMore: false });
  });

  it('el error es un Problem Details con su detalle y las reglas rotas, y nunca lleva datos', () => {
    for (const code of RESULT_ERRORS) {
      const failure = failureResult(code);
      expect(failure).toMatchObject({ isSuccess: false, code, status: errorStatus(code) });
      expect(failure.status).toBeGreaterThanOrEqual(400);
      expect(failure.detail).not.toBe('');
      expect(failure).not.toHaveProperty('items');
    }
    expect(failureResult('validation.limit_out_of_range')).toMatchObject({ type: '/problems/validation-limit-out-of-range', brokenRules: [{ property: 'limit' }] });
  });
});

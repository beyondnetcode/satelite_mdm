import { describe, expect, it } from 'vitest';
import { safeReturnPath } from './return-path.ts';

describe('rutaVolverSegura (sin redirector abierto, SU-35 y SU-36)', () => {
  it.each([
    ['/service-requests', '/service-requests'],
    ['/service-requests/OP-CAL-26-000412/summary?x=1#a', '/service-requests/OP-CAL-26-000412/summary?x=1#a'],
    ['/', '/'],
  ])('acepta la ruta relativa %s', (entry, expected) => {
    expect(safeReturnPath(entry)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    '',
    'service-requests',
    '//evil.example',
    '/\\evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    '/ruta\nsalto',
    '/ruta\\otra',
    '/sign-in',
    '/sign-in?return-to=/service-requests',
    `/${'a'.repeat(2100)}`,
  ])('descarta %j', (entry) => {
    expect(safeReturnPath(entry)).toBeNull();
  });
});

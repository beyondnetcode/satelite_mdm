import { afterEach, describe, expect, it, vi } from 'vitest';
import { GATEWAY_CSRF_COOKIE, GATEWAY_CSRF_HEADER, readCookie } from './gateway-api.ts';

describe('contrato antiforgery de doble envío', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fija los nombres que el gateway usa (los vigila CsrfContractTests en .NET)', () => {
    expect(GATEWAY_CSRF_COOKIE).toBe('gw-csrf');
    expect(GATEWAY_CSRF_HEADER).toBe('X-CSRF-Token');
  });

  it('readCookie lee de document.cookie la cookie que el gateway fija, decodificada y sin confundir prefijos', () => {
    vi.stubGlobal('document', { cookie: 'otra=1; gw-csrf-x=no; gw-csrf=a-b_c%3D; z=2' });
    expect(readCookie(GATEWAY_CSRF_COOKIE)).toBe('a-b_c=');
    expect(readCookie('ausente')).toBeNull();
  });

  it('readCookie no falla fuera del navegador', () => {
    vi.stubGlobal('document', undefined);
    expect(readCookie(GATEWAY_CSRF_COOKIE)).toBeNull();
  });
});

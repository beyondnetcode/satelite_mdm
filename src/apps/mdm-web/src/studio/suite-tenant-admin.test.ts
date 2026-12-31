import { describe, expect, it, vi } from 'vitest';
import { SUITE_MY_TENANT, SUITE_SESSION, SUITE_TENANTS_SCREEN, fetchTenantAdminUrl, fetchTenantType } from './suite-tenant-admin.ts';

/* «Administrar en la suite» (D-082): solo para quien gestiona tenants desde el tenant interno. */

const suite = (scopes: readonly string[], type: string) =>
  vi.fn((input: RequestInfo | URL) => {
    const body = { [SUITE_SESSION]: { scopes }, [SUITE_MY_TENANT]: { type } }[input as string];
    return Promise.resolve(new Response(JSON.stringify(body ?? null), { status: body === undefined ? 404 : 200 }));
  });

describe('fetchTenantAdminUrl', () => {
  it.each(['ssm_gestionar_tenants.manage', 'ssm.platform.admin'])('con %s y en el tenant interno, da la pantalla de la suite', async (scope) => {
    expect(await fetchTenantAdminUrl(suite([scope], 'INTERNAL'))).toBe(SUITE_TENANTS_SCREEN);
  });

  it('quien solo consulta no la recibe, y no se pregunta por su tenant', async () => {
    const fetcher = suite(['ssm_ver_tenants.view'], 'INTERNAL');
    expect(await fetchTenantAdminUrl(fetcher)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('un cliente no la recibe aunque su token traiga el permiso', async () => {
    expect(await fetchTenantAdminUrl(suite(['ssm_gestionar_tenants.manage'], 'EXTERNAL'))).toBeNull();
  });

  it('sin sesión de la suite o sin red, no la recibe y nada falla', async () => {
    expect(await fetchTenantAdminUrl(() => Promise.resolve(new Response(null, { status: 401 })))).toBeNull();
    expect(await fetchTenantAdminUrl(() => Promise.reject(new TypeError('sin red')))).toBeNull();
  });
});

/* Los datos comunes a todos los tenants solo los cambia el interno (D-069, D-102). */
describe('fetchTenantType', () => {
  it.each(['INTERNAL', 'EXTERNAL'] as const)('dice si el tenant es %s, sin pedir ningún permiso', async (type) => {
    const fetcher = suite([], type);
    expect(await fetchTenantType(fetcher)).toBe(type);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(SUITE_MY_TENANT, expect.anything());
  });

  it('con otro valor, sin sesión de la suite o sin red, no se conoce y nada falla', async () => {
    expect(await fetchTenantType(suite([], 'OTRO'))).toBeNull();
    expect(await fetchTenantType(() => Promise.resolve(new Response(null, { status: 401 })))).toBeNull();
    expect(await fetchTenantType(() => Promise.reject(new TypeError('sin red')))).toBeNull();
  });
});

import { scopesFromView } from '../session/gateway-session.ts';

/** La pantalla «Tenants» de la Administración de la Suite, en el mismo origen que MDM (D-082). */
export const SUITE_TENANTS_SCREEN = '/studio/plataforma/tenants';
export const SUITE_SESSION = '/auth/ssm/session';
export const SUITE_MY_TENANT = '/api/ssm/v1/me/tenant';

/** El permiso de gestionar tenants que SSM emite (D-034 de SSM) y el alcance anterior, que lo incluye. */
const MANAGE_SCOPES = ['ssm_gestionar_tenants.manage', 'ssm.platform.admin'];

async function read(url: string, fetcher: typeof fetch): Promise<unknown> {
  const response = await fetcher(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
  return response.ok ? response.json() : null;
}

/**
 * La dirección, si la persona puede administrar tenants; si no, o si la suite no responde, `null`. Es la regla de la suite: el permiso
 * **y** que su tenant sea el interno (D-011 de SSM). Solo decide si se ofrece: la suite vuelve a comprobarlo al entrar.
 */
export async function fetchTenantAdminUrl(fetcher: typeof fetch = globalThis.fetch): Promise<string | null> {
  try {
    const scopes = scopesFromView(await read(SUITE_SESSION, fetcher));
    if (!MANAGE_SCOPES.some((scope) => scopes.includes(scope))) return null;
    const tenant = await read(SUITE_MY_TENANT, fetcher);
    const internal = typeof tenant === 'object' && tenant !== null && 'type' in tenant && tenant.type === 'INTERNAL';
    return internal ? SUITE_TENANTS_SCREEN : null;
  } catch {
    return null;
  }
}

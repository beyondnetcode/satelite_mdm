import { describe, expect, it, vi } from 'vitest';
import {
  CSRF_HEADER,
  initialsOf,
  loginUrl,
  readGatewaySession,
  safeReturnPath,
  scopesFromView,
  sessionFromView,
  signOutOfGateway,
  siteOfBranch,
} from './gateway-session.ts';

/** La vista que entrega `GET /auth/mdm/session` del gateway de la suite (PI-SSM-SSO-001 H4): sin tokens. */
const VISTA = {
  person: { username: 'rosa.medina@doukast.pe', name: 'Rosa Medina', email: 'rosa.medina@doukast.pe' },
  tenant: { id: '6f1c', code: 'DOUKAST', name: 'Doukast Digital & Logistics S.A.C.' },
  profile: { id: 'p-1', system: 'MDM', role: 'ANALISTA_DATOS_MAESTROS', roleName: 'Analista', scope: 'Branch' },
  branch: { code: 'CALLAO' },
  scopes: ['mdm_organizacion.leer'],
  startedAt: '2026-12-17T10:00:00+00:00',
  expiresAt: '2026-12-17T18:00:00+00:00',
};

const respuesta = (status: number, body?: unknown): Response =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('la sesión de MDM sale del gateway de la suite (H4, PT 1.9a)', () => {
  it('arma una SuiteSession válida con un perfil de MDM y su sede del catálogo', () => {
    const session = sessionFromView(VISTA);
    expect(session).not.toBeNull();
    expect(session?.tenant).toEqual({ code: 'DOUKAST', name: 'Doukast Digital & Logistics S.A.C.' });
    expect(session?.user).toEqual({ id: 'rosa.medina@doukast.pe', fullName: 'Rosa Medina', firstName: 'Rosa', initials: 'RM' });
    expect(session?.profiles).toEqual([
      { profileId: 'p-1', system: 'MDM', role: 'ANALISTA_DATOS_MAESTROS', site: 'Callao', siteRef: { code: 'CALLAO', name: 'Callao', mdmReferenceId: null } },
    ]);
    expect(session?.currentSite).toBe('Callao');
    expect(session?.currentProfileBySystem).toEqual({ MDM: 'p-1' });
  });

  it('una sede fuera del catálogo llega solo como sucursal; sin sede, el perfil no tiene ninguna', () => {
    const fuera = sessionFromView({ ...VISTA, branch: { code: 'UNI_LIMA' } });
    expect(fuera?.currentSite).toBeNull();
    expect(fuera?.currentSiteRef).toEqual({ code: 'UNI_LIMA', name: 'UNI_LIMA', mdmReferenceId: null });
    const sinSede = sessionFromView({ ...VISTA, branch: null });
    expect(sinSede?.profiles[0]).toMatchObject({ site: null, siteRef: null });
  });

  it('falla cerrado: sin persona, sin tenant válido, sin rol o con un perfil de otro sistema no hay sesión', () => {
    expect(sessionFromView(null)).toBeNull();
    expect(sessionFromView({ ...VISTA, person: {} })).toBeNull();
    expect(sessionFromView({ ...VISTA, tenant: { code: '<script>' } })).toBeNull();
    expect(sessionFromView({ ...VISTA, profile: { ...VISTA.profile, role: null } })).toBeNull();
    expect(sessionFromView({ ...VISTA, profile: { ...VISTA.profile, system: 'SSM' } })).toBeNull();
    expect(sessionFromView({ ...VISTA, expiresAt: 'mañana' })).toBeNull();
  });

  it('iniciales de dos letras y sedes del catálogo por su código', () => {
    expect(initialsOf('Rosa Medina')).toBe('RM');
    expect(initialsOf('carlos.vega@doukast.pe')).toBe('CV');
    expect(initialsOf('Ana')).toBe('AN');
    expect(siteOfBranch('piura')).toBe('Piura');
    expect(siteOfBranch('UNI_LIMA')).toBeNull();
  });
});

describe('leer, entrar y salir por el gateway (PT 1.9b, D-031 de SSM)', () => {
  it('200 abre, 401 es «sin sesión», lo demás —y la red caída o una vista inválida— es error', async () => {
    await expect(readGatewaySession(() => Promise.resolve(respuesta(200, VISTA)))).resolves.toMatchObject({ type: 'open' });
    await expect(readGatewaySession(() => Promise.resolve(respuesta(401)))).resolves.toEqual({ type: 'none' });
    await expect(readGatewaySession(() => Promise.resolve(respuesta(502)))).resolves.toEqual({ type: 'error' });
    await expect(readGatewaySession(() => Promise.resolve(respuesta(200, { nada: 1 })))).resolves.toEqual({ type: 'error' });
    await expect(readGatewaySession(() => Promise.reject(new TypeError('sin red')))).resolves.toEqual({ type: 'error' });
  });

  it('la sesión abierta trae los scopes del token de MDM, en minúsculas y sin repetir; sin lista válida, ninguno (G-163 de SSM)', async () => {
    const vista = { ...VISTA, scopes: ['MDM_VER_ORGANIZACIONES.VIEW', 'mdm_ver_organizaciones.view', 3, ''] };
    await expect(readGatewaySession(() => Promise.resolve(respuesta(200, vista)))).resolves.toMatchObject({
      type: 'open',
      scopes: ['mdm_ver_organizaciones.view'],
    });
    expect(scopesFromView({ ...VISTA, scopes: 'mdm_ver_organizaciones.view' })).toEqual([]);
    expect(scopesFromView({ person: VISTA.person })).toEqual([]);
  });

  it('entrar va a /auth/mdm/login con una vuelta propia de MDM y la pista del tenant', () => {
    expect(loginUrl('/mdm/socios-de-negocio?x=1', 'DOUKAST')).toBe('/auth/mdm/login?returnTo=%2Fmdm%2Fsocios-de-negocio%3Fx%3D1&ui_locales=es&tenant_hint=DOUKAST');
    expect(loginUrl('/mdm/sedes')).toBe('/auth/mdm/login?returnTo=%2Fmdm%2Fsedes&ui_locales=es');
  });

  it('una vuelta ajena a MDM se cambia por el inicio de MDM', () => {
    expect(safeReturnPath('https://malicioso.example/mdm')).toBe('/mdm/socios-de-negocio');
    expect(safeReturnPath('//malicioso.example')).toBe('/mdm/socios-de-negocio');
    expect(safeReturnPath('/admin')).toBe('/mdm/socios-de-negocio');
    expect(safeReturnPath('/mdm\\..\\x')).toBe('/mdm/socios-de-negocio');
    expect(safeReturnPath('/mdm')).toBe('/mdm');
  });

  it('salir hace POST /auth/mdm/logout con el token anti-CSRF de la cookie gw-csrf; sin red, no falla', async () => {
    const fetcher = vi.fn(() => Promise.resolve(respuesta(200, { redirectTo: null })));
    await signOutOfGateway(fetcher, 'otra=1; gw-csrf=tok%2D1');
    expect(fetcher).toHaveBeenCalledWith('/auth/mdm/logout', expect.objectContaining({ method: 'POST', headers: { [CSRF_HEADER]: 'tok-1' } }));
    await expect(signOutOfGateway(() => Promise.reject(new TypeError('sin red')), '')).resolves.toBeUndefined();
  });
});

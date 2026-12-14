import { describe, expect, it } from 'vitest';
import { canChooseSite, currentSiteCode, currentSiteName, initialSite, profileWorkSite, siteLabel, parseSession, parseRawSession, currentProfileOf, profilesInSite, profilesOf, siteNameIn, sitesOf, workSiteFields, type SuiteSession } from './session.ts';
import { profileSiteName } from './system-module.ts';
import gatewayScoped from './fixtures/gateway-session-business-unit-scoped.json';
import gatewayUnscoped from './fixtures/gateway-session-business-unit-unscoped.json';

const VALID: SuiteSession = {
  version: 1,
  sessionId: 'mock-1',
  user: { id: 'carlos.vega', fullName: 'Carlos Vega', firstName: 'Carlos', initials: 'CV' },
  tenant: { code: 'ORG', name: 'Organización S.A.' },
  issuedAt: '2026-10-14T08:00:00-05:00',
  expiresAt: '2026-10-14T16:00:00-05:00',
  profiles: [
    { profileId: 'carlos.vega:SIL:CALLAO', system: 'SIL', role: 'NEGOCIO', site: 'Callao' },
    { profileId: 'carlos.vega:SIL:PIURA', system: 'SIL', role: 'NEGOCIO', site: 'Piura' },
    { profileId: 'carlos.vega:DT:CALLAO', system: 'DT', role: 'Consulta', site: 'Callao' },
  ],
  currentProfileBySystem: { SIL: 'carlos.vega:SIL:PIURA' },
  currentSite: null,
};

describe('interpretarSesion (lo guardado es entrada no confiable)', () => {
  it('acepta una sesión coherente', () => {
    expect(parseSession(structuredClone(VALID))).toEqual(VALID);
  });

  it('idleExpiresAt (SU-30, aditivo): ausente o null no lo inventa; con un instante lo conserva; inválido descarta la sesión', () => {
    expect(parseSession(structuredClone(VALID))).not.toHaveProperty('idleExpiresAt');
    expect(parseSession({ ...structuredClone(VALID), idleExpiresAt: null })).not.toHaveProperty('idleExpiresAt');
    expect(parseSession({ ...structuredClone(VALID), idleExpiresAt: '2026-10-14T13:30:00Z' })?.idleExpiresAt).toBe('2026-10-14T13:30:00Z');
    expect(parseSession({ ...structuredClone(VALID), idleExpiresAt: 'mañana' })).toBeNull();
  });

    it('acepta un perfil sin sede: UMS puede no tenerla registrada (US-SIL-004 escenario 4)', () => {
    const withoutSite = { ...VALID, profiles: [{ ...VALID.profiles[0], site: null }], currentProfileBySystem: {} };
    expect(parseSession(structuredClone(withoutSite))?.profiles[0]?.site).toBeNull();
  });

  it.each([
    ['sin versión', { ...VALID, version: undefined }],
    ['versión futura', { ...VALID, version: 2 }],
    ['sin identificador', { ...VALID, sessionId: '' }],
    ['usuario sin iniciales de 2 letras', { ...VALID, user: { ...VALID.user, initials: 'C' } }],
    ['sin inquilino', { ...VALID, tenant: undefined }],
    ['inquilino con código inválido', { ...VALID, tenant: { code: 'uni mar', name: 'Organización S.A.' } }],
    ['inquilino sin nombre', { ...VALID, tenant: { code: 'ORG', name: '' } }],
    ['instante inválido', { ...VALID, expiresAt: 'mañana' }],
    ['sede desconocida', { ...VALID, profiles: [{ ...VALID.profiles[0], site: 'Lima' }] }],
    ['sistema fuera del catálogo', { ...VALID, profiles: [{ ...VALID.profiles[0], system: 'TMS' }] }],
    ['perfiles que no es lista', { ...VALID, profiles: {} }],
    ['perfil vigente que la sesión no concede', { ...VALID, currentProfileBySystem: { SIL: 'otra.persona:SIL:CALLAO' } }],
    ['sin sede de trabajo', { ...VALID, currentSite: undefined }],
    ['sede de trabajo que ningún perfil concede', { ...VALID, currentSite: 'Piura', profiles: VALID.profiles.filter((p) => p.site !== 'Piura') }],
    ['sede de trabajo desconocida', { ...VALID, currentSite: 'Lima' }],
    ['perfil vigente de otro sistema', { ...VALID, currentProfileBySystem: { SIL: 'carlos.vega:DT:CALLAO' } }],
  ])('descarta la sesión %s', (_name, value) => {
    expect(parseSession(value)).toBeNull();
  });

  it.each([null, undefined, 42, 'texto', [], true])('descarta %j', (value) => {
    expect(parseSession(value)).toBeNull();
  });

  it('el JSON roto o ausente es «sin sesión»', () => {
    expect(parseRawSession(null)).toBeNull();
    expect(parseRawSession('{no es json')).toBeNull();
    expect(parseRawSession(JSON.stringify(VALID))).toEqual(VALID);
  });
});

describe('perfiles de un sistema', () => {
  it('lista solo los perfiles del sistema pedido', () => {
    expect(profilesOf(VALID, 'SIL')).toHaveLength(2);
    expect(profilesOf(VALID, 'CMS')).toHaveLength(0);
  });

  it('el perfil vigente es el elegido o, a falta de él, el primero concedido', () => {
    expect(currentProfileOf(VALID, 'SIL')?.site).toBe('Piura');
    expect(currentProfileOf({ ...VALID, currentProfileBySystem: {} }, 'SIL')?.site).toBe('Callao');
    expect(currentProfileOf(VALID, 'CMS')).toBeNull();
  });
});

describe('sede de trabajo (D-030)', () => {
  const ORG_WIDE = { profileId: 'carlos.vega:DT:TODAS', system: 'DT', role: 'Consulta', site: null } as const;

  it('acepta Paita, la sucursal norte de UMS (organizacion-ums#G-894)', () => {
    const paita = { profileId: 'carlos.vega:SIL:PAITA', system: 'SIL', role: 'NEGOCIO', site: 'Paita' } as const;
    const session = { ...VALID, profiles: [...VALID.profiles, paita], currentSite: 'Paita' } as const;
    expect(parseSession(structuredClone(session))).toEqual(session);
    expect(sitesOf(session).map((site) => site.code)).toEqual(['Callao', 'Paita', 'Piura']);
  });

  it('acepta perfiles de todas las sedes (OrgWide de UMS) y no los cuenta como sede', () => {
    const session = { ...VALID, profiles: [...VALID.profiles, ORG_WIDE] };
    expect(parseSession(structuredClone(session))).toEqual(session);
    expect(sitesOf(session)).toEqual([
      { code: 'Callao', name: 'Callao' },
      { code: 'Piura', name: 'Piura' },
    ]);
  });

  it('se elige solo con más de una sede; la inicial es la única, o todas', () => {
    expect(canChooseSite(VALID)).toBe(true);
    expect(canChooseSite({ profiles: [VALID.profiles[0]!, ORG_WIDE] })).toBe(false);
    expect(initialSite([VALID.profiles[0]!, ORG_WIDE])).toEqual({ code: 'Callao', name: 'Callao' });
    expect(initialSite(VALID.profiles)).toBeNull();
    expect(initialSite([ORG_WIDE])).toBeNull();
  });

  it('en una sede valen sus perfiles y los de todas las sedes; sin sede, todos', () => {
    const profiles = [...VALID.profiles, ORG_WIDE];
    expect(profilesInSite(profiles, 'Piura').map((p) => p.profileId)).toEqual(['carlos.vega:SIL:PIURA', 'carlos.vega:DT:TODAS']);
    expect(profilesInSite(profiles, null)).toHaveLength(4);
  });
});

describe('siteRef y currentSiteRef (G-427, paso 1: expand de expand/contract)', () => {
  const CALLAO = { code: 'UNI_CALLAO', name: 'Operaciones Callao', mdmReferenceId: null } as const;
  const PIURA = { code: 'UNI_PIURA', name: 'Sucursal Piura', mdmReferenceId: 'mdm-site-7' } as const;
  const [silCallao, silPiura, dtCallao] = VALID.profiles;
  const WITH_REFS = {
    ...VALID,
    profiles: [{ ...silCallao, siteRef: CALLAO }, { ...silPiura, siteRef: PIURA }, { ...dtCallao, siteRef: CALLAO }],
    currentSite: 'Piura',
    currentSiteRef: PIURA,
  };

  it('sin los campos nuevos la sesión vale igual y no los inventa', () => {
    const parsed = parseSession(structuredClone(VALID));
    expect(parsed).toEqual(VALID);
    expect(parsed && 'currentSiteRef' in parsed).toBe(false);
    expect(parsed?.profiles.some((p) => 'siteRef' in p)).toBe(false);
  });

  it('con ellos, los conserva tal cual', () => {
    expect(parseSession(structuredClone(WITH_REFS))).toEqual(WITH_REFS);
  });

  it('acepta null: un perfil sin sede no tiene sucursal, y sin sede de trabajo tampoco hay sucursal vigente', () => {
    const value = { ...VALID, profiles: [{ ...silCallao, site: null, siteRef: null }], currentProfileBySystem: {}, currentSite: null, currentSiteRef: null };
    const parsed = parseSession(structuredClone(value));
    expect(parsed?.profiles[0]?.siteRef).toBeNull();
    expect(parsed?.currentSiteRef).toBeNull();
  });

  it('acepta una sede de trabajo cuya sucursal ningún perfil trae (el emisor aún no la rellena en todos)', () => {
    const value = { ...VALID, currentSite: 'Piura', currentSiteRef: PIURA };
    expect(parseSession(structuredClone(value))?.currentSiteRef).toEqual(PIURA);
  });

  it.each([
    ['sucursal sin código', { ...WITH_REFS, profiles: [{ ...silCallao, siteRef: { ...CALLAO, code: '' } }] }],
    ['código de sucursal con caracteres no permitidos', { ...WITH_REFS, profiles: [{ ...silCallao, siteRef: { ...CALLAO, code: 'UNI <b>' } }] }],
    ['sucursal sin nombre', { ...WITH_REFS, profiles: [{ ...silCallao, siteRef: { ...CALLAO, name: ' ' } }] }],
    ['sucursal sin mdmReferenceId', { ...WITH_REFS, profiles: [{ ...silCallao, siteRef: { code: 'UNI_CALLAO', name: 'Callao' } }] }],
    ['mdmReferenceId que no es texto', { ...WITH_REFS, profiles: [{ ...silCallao, siteRef: { ...CALLAO, mdmReferenceId: 7 } }] }],
    ['sucursal que no es objeto', { ...WITH_REFS, profiles: [{ ...silCallao, siteRef: 'UNI_CALLAO' }] }],
    ['sucursal vigente sin sede de trabajo', { ...WITH_REFS, currentSite: null, currentSiteRef: PIURA }],
    ['sucursal vigente de otra sede', { ...WITH_REFS, currentSiteRef: CALLAO }],
    ['sucursal vigente mal formada', { ...WITH_REFS, currentSiteRef: { code: 'UNI_PIURA' } }],
  ])('descarta la sesión con %s (falla cerrado)', (_name, value) => {
    expect(parseSession(structuredClone(value))).toBeNull();
  });

  it('el nombre visible sale de la sucursal y, si no viene, de la sede', () => {
    const session = parseSession(structuredClone(WITH_REFS));
    if (session === null) throw new Error('sesión inválida');
    expect(siteNameIn(session, 'UNI_CALLAO')).toBe('Operaciones Callao');
    expect(currentSiteName(session)).toBe('Sucursal Piura');
    expect(siteNameIn(VALID, 'Piura')).toBe('Piura');
    expect(currentSiteName({ ...VALID, currentSite: 'Callao' })).toBe('Callao');
    expect(currentSiteName(VALID)).toBeNull();
  });
});

describe('la sede se identifica por siteRef.code (D-952, paso 3 de G-427)', () => {
  const CALLAO = { code: 'UNI_CALLAO', name: 'Callao', mdmReferenceId: null } as const;
  // Una sede de MDM fuera de `SITES`: el gateway la emite con `site: null` y solo `siteRef` (code = código de MDM).
  const LIMA = { code: 'LIMA', name: 'Lima', mdmReferenceId: '6f1c2a4e-3b7d-4e8a-9c5f-1d2e3f4a5b6c' } as const;
  const silCallao = { profileId: 'p:SIL:CALLAO', system: 'SIL', role: 'NEGOCIO', site: 'Callao', siteRef: CALLAO } as const;
  const dtLima = { profileId: 'p:DT:LIMA', system: 'DT', role: 'Consulta', site: null, siteRef: LIMA } as const;
  const orgWide = { profileId: 'p:CMS:TODAS', system: 'CMS', role: 'Consulta', site: null, siteRef: null } as const;
  const WITH_LIMA: SuiteSession = { ...VALID, profiles: [silCallao, dtLima, orgWide], currentProfileBySystem: {}, currentSite: null, currentSiteRef: LIMA };

  it('acepta un perfil con site null y siteRef, y la sede de trabajo con solo currentSiteRef', () => {
    expect(parseSession(structuredClone(WITH_LIMA))).toEqual(WITH_LIMA);
    expect(currentSiteCode(WITH_LIMA)).toBe('LIMA');
    expect(currentSiteName(WITH_LIMA)).toBe('Lima');
  });

  it('acepta la vista del gateway (35782233): currentSite = la única sede del catálogo, con su sucursal, aunque haya Lima', () => {
    const view: SuiteSession = { ...WITH_LIMA, currentSite: 'Callao', currentSiteRef: CALLAO };
    expect(parseSession(structuredClone(view))).toEqual(view);
    expect(currentSiteCode(view)).toBe('UNI_CALLAO');
  });

  it('sin site ni siteRef el perfil sigue sin sede: no suma sede ni la identifica', () => {
    expect(profileWorkSite(orgWide)).toBeNull();
    expect(sitesOf(WITH_LIMA)).toEqual([
      { code: 'UNI_CALLAO', name: 'Callao' },
      { code: 'LIMA', name: 'Lima' },
    ]);
  });

  it.each([
    ['sucursal vigente que ningún perfil concede', { ...WITH_LIMA, currentSiteRef: { ...LIMA, code: 'AREQUIPA' } }],
    ['sucursal vigente de una sede del catálogo sin currentSite', { ...WITH_LIMA, currentSiteRef: CALLAO }],
    ['sede fuera del catálogo como texto en site', { ...WITH_LIMA, profiles: [silCallao, { ...dtLima, site: 'Lima' }] }],
  ])('descarta la sesión con %s (falla cerrado)', (_name, value) => {
    expect(parseSession(structuredClone(value))).toBeNull();
  });

  it('filtra por código: Lima solo con sus perfiles y los de todas las sedes', () => {
    expect(profilesInSite(WITH_LIMA.profiles, 'LIMA').map((p) => p.profileId)).toEqual(['p:DT:LIMA', 'p:CMS:TODAS']);
    expect(profilesInSite(WITH_LIMA.profiles, 'Lima')).toEqual([orgWide]);
  });

  it('workSiteFields da currentSite solo para sedes del catálogo y rechaza códigos ajenos', () => {
    expect(workSiteFields(WITH_LIMA, 'LIMA')).toEqual({ currentSite: null, currentSiteRef: LIMA });
    expect(workSiteFields(WITH_LIMA, 'UNI_CALLAO')).toEqual({ currentSite: 'Callao', currentSiteRef: CALLAO });
    expect(workSiteFields(WITH_LIMA, null)).toEqual({ currentSite: null, currentSiteRef: null });
    expect(workSiteFields(WITH_LIMA, 'Callao')).toBeUndefined();
  });

  it('un perfil sin siteRef de un emisor anterior toma la sucursal de otro de su misma sede: la sede no se parte', () => {
    const legacy = { profileId: 'p:DT:CALLAO', system: 'DT', role: 'Consulta', site: 'Callao' } as const;
    const session = { profiles: [silCallao, legacy] };
    expect(sitesOf(session)).toEqual([{ code: 'UNI_CALLAO', name: 'Callao' }]);
    expect(profilesInSite(session.profiles, 'UNI_CALLAO')).toHaveLength(2);
    expect(currentSiteCode({ ...session, currentSite: 'Callao' })).toBe('UNI_CALLAO');
  });
});

describe('siteLabel: «Sede» solo si el nombre no dice ya qué es (G-427)', () => {
  it.each([
    ['Callao', 'Sede Callao'],
    ['Piura', 'Sede Piura'],
    ['Sucursal Piura', 'Sucursal Piura'],
    ['Operaciones Callao', 'Operaciones Callao'],
    ['Sede Central', 'Sede Central'],
    ['oficina Lima', 'oficina Lima'],
    ['Almacén Ventanilla', 'Almacén Ventanilla'],
    ['ALMACEN Norte', 'ALMACEN Norte'],
    ['Depósito Callao', 'Depósito Callao'],
    ['  Callao  ', 'Sede Callao'],
    // Una palabra que solo empieza igual no cuenta.
    ['Sedeño', 'Sede Sedeño'],
  ])('%j → %j', (name, label) => {
    expect(siteLabel(name)).toBe(label);
  });

  it('profileSiteName: la sucursal si viene; si no, la sede', () => {
    const profile = { profileId: 'p', system: 'MDM', role: 'CONSULTOR' } as const;
    expect(profileSiteName({ ...profile, site: 'Callao' })).toBe('Callao');
    expect(profileSiteName({ ...profile, site: 'Callao', siteRef: null })).toBe('Callao');
    expect(profileSiteName({ ...profile, site: 'Callao', siteRef: { code: 'UNI_CALLAO', name: 'Operaciones Callao', mdmReferenceId: null } })).toBe('Operaciones Callao');
    expect(profileSiteName({ ...profile, site: null, siteRef: { code: 'LIMA', name: 'Lima', mdmReferenceId: null } })).toBe('Lima');
  });
});

describe('businessUnit del perfil (organizacion_arch#ADR-0296 D6.4: aditivo, por perfil y por sistema)', () => {
  const [silCallao, silPiura, dtCallao] = VALID.profiles;
  /** La sesión válida con el primer perfil (SIL Callao) cambiado; el vigente de SIL sigue siendo Piura. */
  const withFirst = (profile: unknown) => ({ ...VALID, profiles: [profile, silPiura, dtCallao] });
  const WITH_UNITS = {
    ...VALID,
    profiles: [{ ...silCallao, businessUnit: { code: 'ADUANAS' } }, { ...silPiura, businessUnit: null }, dtCallao],
  };

  it('una sesión anterior, sin el campo, sigue valiendo y no lo inventa', () => {
    const parsed = parseSession(structuredClone(VALID));
    expect(parsed).toEqual(VALID);
    expect(parsed?.profiles.some((p) => 'businessUnit' in p)).toBe(false);
  });

  it('conserva la unidad de cada perfil y null como «todas las unidades heredadas»', () => {
    const parsed = parseSession(structuredClone(WITH_UNITS));
    expect(parsed).toEqual(WITH_UNITS);
    expect(parsed?.profiles.map((p) => p.businessUnit)).toEqual([{ code: 'ADUANAS' }, null, undefined]);
  });

  it('el código de MDM es texto libre de hasta 50 caracteres y no se reescribe', () => {
    const code = 'Unidad Almacén 01/Callao';
    const parsed = parseSession(structuredClone(withFirst({ ...silCallao, businessUnit: { code } })));
    expect(parsed?.profiles[0]?.businessUnit).toEqual({ code });
    const max = 'A'.repeat(50);
    expect(parseSession(withFirst({ ...silCallao, businessUnit: { code: max } }))?.profiles[0]?.businessUnit).toEqual({ code: max });
  });

  it('descarta campos desconocidos de la unidad: solo viaja el código', () => {
    const value = withFirst({ ...silCallao, businessUnit: { code: 'ADUANAS', name: 'Aduanas', token: 'x' } });
    expect(parseSession(structuredClone(value))?.profiles[0]?.businessUnit).toEqual({ code: 'ADUANAS' });
  });

  it.each([
    ['unidad sin código', { code: undefined }],
    ['código vacío', { code: '' }],
    ['código de solo espacios', { code: '   ' }],
    ['código con espacios en los bordes', { code: ' ADUANAS' }],
    ['código de más de 50 caracteres', { code: 'A'.repeat(51) }],
    ['código con caracteres de control', { code: 'ADU\nANAS' }],
    ['código que no es texto', { code: 7 }],
    ['unidad que no es objeto', 'ADUANAS'],
    ['unidad como lista', [{ code: 'ADUANAS' }]],
  ])('descarta la sesión con %s (falla cerrado)', (_name, businessUnit) => {
    expect(parseSession(structuredClone(withFirst({ ...silCallao, businessUnit })))).toBeNull();
  });

  // Contrato con el gateway (WP-11): estos archivos son la vista que construye `SessionViewBuilder` con los fixtures dorados del
  // grafo 2.7.0 de UMS; `SuiteSessionBusinessUnitContractTests` (.NET) falla si el gateway deja de emitirlos byte a byte.
  it.each([
    ['acotado', gatewayScoped, { code: 'ADUANAS' }],
    ['sin acotar (null explícito)', gatewayUnscoped, null],
  ])('acepta la vista del gateway con perfil %s y conserva su businessUnit', (_name, view, businessUnit) => {
    const parsed = parseSession(structuredClone(view));
    expect(parsed).not.toBeNull();
    expect(parsed?.profiles[0]?.businessUnit).toEqual(businessUnit);
  });
});

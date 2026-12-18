import { describe, expect, it } from 'vitest';
import { readNetworkSettings } from './network-settings.ts';
import type { SuiteSession } from './session.ts';
import { ALL_BUSINESS_UNITS, businessUnitText, currentGrantedProfile, grantedProfiles, profileLabel, profileSiteName, profileSiteText, profilesSummary, systemAccess, type SystemContext, type SystemDescriptor } from './system-module.ts';

const SIL: SystemDescriptor = { code: 'SIL', roleLabel: (role) => ({ JEFATURA: 'Jefatura', CUSTOMER_SERVICE: 'Customer Service' })[role] ?? null };

const SESSION: SuiteSession = {
  version: 1,
  sessionId: 'mock-1',
  user: { id: 'carlos.vega', fullName: 'Carlos Vega', firstName: 'Carlos', initials: 'CV' },
  tenant: { code: 'ORG', name: 'Organización S.A.' },
  issuedAt: '2026-10-14T08:00:00-05:00',
  expiresAt: '2026-10-14T16:00:00-05:00',
  profiles: [
    { profileId: 'carlos.vega:SIL:CALLAO', system: 'SIL', role: 'JEFATURA', site: 'Callao' },
    { profileId: 'carlos.vega:SIL:PIURA', system: 'SIL', role: 'JEFATURA', site: 'Piura' },
    { profileId: 'carlos.vega:SIL:X', system: 'SIL', role: 'ADMIN', site: 'Callao' },
    { profileId: 'carlos.vega:DT:CALLAO', system: 'DT', role: 'Consulta', site: 'Callao' },
  ],
  currentProfileBySystem: { SIL: 'carlos.vega:SIL:PIURA' },
  currentSite: null,
};

describe('frontera suite ↔ sistema (D-026)', () => {
  it('solo concede los perfiles cuyo rol el sistema reconoce', () => {
    expect(grantedProfiles(SESSION, SIL).map((p) => p.profileId)).toEqual(['carlos.vega:SIL:CALLAO', 'carlos.vega:SIL:PIURA']);
  });

  it('el perfil vigente es el elegido o, si no es válido, el primero concedido', () => {
    expect(currentGrantedProfile(SESSION, SIL)?.site).toBe('Piura');
    expect(currentGrantedProfile({ ...SESSION, currentProfileBySystem: { SIL: 'carlos.vega:SIL:X' } }, SIL)?.site).toBe('Callao');
    expect(currentGrantedProfile({ ...SESSION, profiles: [] }, SIL)).toBeNull();
  });

  it('las etiquetas usan el rol del sistema y, sin descriptor, el texto tal cual', () => {
    const [callao, piura, , dt] = SESSION.profiles;
    expect(profileLabel(callao!, [SIL])).toBe('Jefatura · Callao · Todas las unidades');
    expect(profileLabel(dt!, [SIL])).toBe('Consulta · Callao · Todas las unidades');
    expect(profilesSummary([callao!, piura!], [SIL])).toBe('Jefatura · Callao, Piura');
  });
});

describe('ingreso por sede (D-952: siteRef además de site)', () => {
  const LIMA = { code: 'LIMA', name: 'Lima', mdmReferenceId: '6f1c2a4e-3b7d-4e8a-9c5f-1d2e3f4a5b6c' } as const;
  const one = (profile: SuiteSession['profiles'][number]): SuiteSession => ({ ...SESSION, profiles: [profile], currentProfileBySystem: {} });

  it('concede el ingreso con una sede fuera de SITES que solo trae siteRef, y la nombra por su sucursal', () => {
    const lima = { profileId: 'p:SIL:LIMA', system: 'SIL', role: 'JEFATURA', site: null, siteRef: LIMA } as const;
    expect(systemAccess(one(lima), SIL)).toEqual({ type: 'granted', profile: lima });
    expect(profileSiteText(lima, [SIL])).toBe('Lima');
  });

  it('sin site ni siteRef el sistema que exige sede no concede el ingreso (US-SIL-004 escenario 4, D-030)', () => {
    expect(systemAccess(one({ profileId: 'p', system: 'SIL', role: 'JEFATURA', site: null, siteRef: null }), SIL)).toEqual({ type: 'no-site' });
    expect(systemAccess(one({ profileId: 'p', system: 'SIL', role: 'JEFATURA', site: null }), SIL)).toEqual({ type: 'no-site' });
  });

  it('sin sede, un sistema que admite todas las sedes (MDM, OrgWide de UMS) concede el ingreso como «Todas las sedes»', () => {
    const orgWide = { profileId: 'p', system: 'SIL', role: 'JEFATURA', site: null, siteRef: null } as const;
    const access = systemAccess(one(orgWide), { ...SIL, acceptsAllSites: true });
    expect(access).toEqual({ type: 'granted', profile: orgWide });
    expect(access.type === 'granted' ? profileSiteName(access.profile) : null).toBe('Todas las sedes');
  });
});

describe('ajustes de red (`?sim=`)', () => {
  it('un perfil sin sede se nombra «sin sede» en un sistema que no admite todas las sedes, y «Todas las sedes» en los demás (D-030)', () => {
    const silWithoutSite = { profileId: 'rosa.diaz:SIL:SIN-SEDE', system: 'SIL', role: 'CUSTOMER_SERVICE', site: null } as const;
    const dtOrgWide = { profileId: 'diego.salas:DT:SIN-SEDE', system: 'DT', role: 'Consulta', site: null } as const;
    expect(profileSiteText(silWithoutSite, [SIL])).toBe('sin sede');
    expect(profileSiteText(silWithoutSite, [{ ...SIL, acceptsAllSites: true }])).toBe('Todas las sedes');
    expect(profileLabel(dtOrgWide, [SIL])).toBe('Consulta · Todas las sedes · Todas las unidades');
    // Con la sucursal en el perfil (G-427, paso 1), su nombre; sin ella, la sede.
    const withRef = { profileId: 'p1', system: 'SIL', role: 'Jefatura', site: 'Callao', siteRef: { code: 'UNI_CALLAO', name: 'Operaciones Callao', mdmReferenceId: null } } as const;
    expect(profileSiteText(withRef, [SIL])).toBe('Operaciones Callao');
    expect(profileSiteText({ ...withRef, siteRef: null }, [SIL])).toBe('Callao');
    // Sin sede sigue concedido: la guarda lo bloquea con su motivo («sin sede», US-SIL-004 escenario 4).
    expect(grantedProfiles({ ...SESSION, profiles: [silWithoutSite] }, SIL)).toHaveLength(1);
  });

  it('la etiqueta del perfil nombra su unidad de negocio o «Todas las unidades» (UX-SIL-001-A2 §3.3, ADR-0296 D6.4)', () => {
    const scoped = { profileId: 'p1', system: 'SIL', role: 'JEFATURA', site: 'Callao', businessUnit: { code: 'DEPOT' } } as const;
    expect(profileLabel(scoped, [SIL])).toBe('Jefatura · Callao · DEPOT');
    expect(profileLabel({ ...scoped, businessUnit: null }, [SIL])).toBe('Jefatura · Callao · Todas las unidades');
    expect(businessUnitText(undefined)).toBe(ALL_BUSINESS_UNITS);
    expect(businessUnitText({ code: 'ADUANAS' })).toBe('ADUANAS');
  });

  it('lee la simulación de una lista cerrada; lo desconocido no simula nada', () => {
    expect(readNetworkSettings('?simulation=slow').latencyMs).toBe(2500);
    expect(readNetworkSettings('?simulation=empty').mode).toBe('empty');
    expect(readNetworkSettings('?simulation=notifications-new').suite.notifications).toBe('new');
    expect(readNetworkSettings('?sim=<script>')).toEqual(readNetworkSettings(''));
  });
});

describe('contexto de montaje (2.1.0)', () => {
  it('lleva, opcional, la base del gateway del manifiesto: un anfitrión anterior no la entrega y el sistema usa la suya (G-1372)', () => {
    const profile = SESSION.profiles[0];
    if (profile === undefined) throw new Error('sin perfil');
    const base = { session: SESSION, currentProfile: { ...profile, site: 'Callao' as const }, selectProfile: () => undefined, networkSettings: readNetworkSettings('') };
    const fromHost: SystemContext = { ...base, bffBase: '/api/sil' };
    const fromOlderHost: SystemContext = base;
    expect(fromHost.bffBase).toBe('/api/sil');
    expect(fromOlderHost.bffBase).toBeUndefined();
  });
});

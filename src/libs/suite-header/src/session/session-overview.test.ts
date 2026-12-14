import type { SuiteProfile, SuiteSession, SystemDescriptor } from '@suite/contracts';
import { describe, expect, it } from 'vitest';
import { homeChipText, limaTime, sessionOverview, systemChipText } from './session-overview.ts';

const SIL: SystemDescriptor = { code: 'SIL', roleLabel: (role) => ({ JEFATURA: 'Jefatura', NEGOCIO: 'Negocio' })[role] ?? null };
const MDM: SystemDescriptor = { code: 'MDM', roleLabel: (role) => (role === 'ANALISTA' ? 'Analista' : null) };

const sil = (id: string, site: 'Callao' | 'Piura', businessUnit?: { code: string } | null): SuiteProfile => ({
  profileId: id,
  system: 'SIL',
  role: 'JEFATURA',
  site,
  ...(businessUnit === undefined ? {} : { businessUnit }),
});

function session(profiles: readonly SuiteProfile[], current: SuiteSession['currentProfileBySystem'] = {}): SuiteSession {
  return {
    version: 1,
    sessionId: 's-1',
    user: { id: 'sofia.ramos', fullName: 'Sofía Ramos', firstName: 'Sofía', initials: 'SR' },
    tenant: { code: 'UNILOG', name: 'Unilog S.A.C.' },
    issuedAt: '2026-11-06T13:05:00Z',
    expiresAt: '2026-11-06T21:05:00Z',
    profiles,
    currentProfileBySystem: current,
    currentSite: null,
  };
}

describe('«Tu sesión» (UX-SIL-001-A2 §3.2)', () => {
  it('nombra la empresa con su código y, sin organización en la sesión (F-3), no hay fila de organización', () => {
    const overview = sessionOverview(session([sil('p1', 'Callao')]), [SIL]);
    expect(overview.company).toBe('Unilog S.A.C. (UNILOG)');
    expect(overview.organization).toBeNull();
    expect(overview.workSite).toBe('Sede Callao');
    expect(overview.canChangeSite).toBe(false);
  });

  it('CA-15: dos perfiles de SIL listan sus sedes con «(actual)» y ofrecen cambiar con «Rol · Sede · Unidad»', () => {
    const overview = sessionOverview(session([sil('p-piu', 'Piura'), sil('p-cal', 'Callao', { code: 'DEPOT' })], { SIL: 'p-cal' }), [SIL]);
    const [group] = overview.systems;
    expect(group?.heading).toBe('SIL — Sistema de Servicios Logísticos');
    expect(group?.role).toBe('Jefatura');
    expect(group?.sites).toBe('Callao (actual), Piura');
    expect(group?.businessUnit).toBe('DEPOT');
    expect(group?.options.map((option) => option.label)).toEqual(['Jefatura · Piura · Todas las unidades', 'Jefatura · Callao · DEPOT']);
    expect(overview.workSite).toBe('Todas las sedes');
    expect(overview.canChangeSite).toBe(true);
  });

  it('CA-13 y CA-14: la unidad es su código sin nombre y «Todas las unidades» si es null o falta', () => {
    expect(sessionOverview(session([sil('p1', 'Callao', { code: 'DEPOT' })]), [SIL]).systems[0]?.businessUnit).toBe('DEPOT');
    expect(sessionOverview(session([sil('p1', 'Callao', null)]), [SIL]).systems[0]?.businessUnit).toBe('Todas las unidades');
    expect(sessionOverview(session([sil('p1', 'Callao')]), [SIL]).systems[0]?.businessUnit).toBe('Todas las unidades');
  });

  it('un grupo por sistema concedido, en el orden de la rejilla de S-02, y nada de los sistemas sin perfil', () => {
    const analyst: SuiteProfile = { profileId: 'p-mdm', system: 'MDM', role: 'ANALISTA', site: null };
    const overview = sessionOverview(session([sil('p1', 'Callao'), analyst, { ...analyst, profileId: 'x', role: 'AJENO' }]), [SIL, MDM]);
    expect(overview.systems.map((group) => group.code)).toEqual(['MDM', 'SIL']);
    // MDM no admite todas las sedes: el perfil sin sede se nombra «sin sede», no «Todas las sedes».
    expect(overview.systems[0]?.sites).toBe('sin sede');
    expect(sessionOverview(session([analyst]), [{ ...MDM, acceptsAllSites: true }]).systems[0]?.sites).toBe('Todas las sedes');
  });

  it('la vigencia se dice en hora de Lima', () => {
    expect(limaTime('2026-11-06T13:05:00Z')).toBe('08:05');
    expect(sessionOverview(session([sil('p1', 'Callao')]), [SIL]).validity).toBe('Sesión iniciada a las 08:05; vence a las 16:05.');
  });

  it('el chip de contexto: en S-02 empresa y sede de trabajo; en un sistema, sede y unidad (§3.4)', () => {
    expect(homeChipText(session([sil('p1', 'Callao')]))).toBe('UNILOG · Sede Callao');
    expect(systemChipText('Callao', 'DEPOT')).toBe('Callao · DEPOT');
  });
});

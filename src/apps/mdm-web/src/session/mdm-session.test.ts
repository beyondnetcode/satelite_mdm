import { mdmModule } from '@mdm/app';
import { profileSiteName, systemAccess, type SuiteSession } from '@suite/contracts';
import { describe, expect, it } from 'vitest';
import { mdmGrantedProfile, withCurrentProfile } from './mdm-session.ts';

/** Decisión del propietario (2026-12-18): MDM segmenta solo por tenant; un perfil sin sede (OrgWide de UMS) abre MDM. */

const ORG_WIDE = { profileId: 'ana:MDM', system: 'MDM', role: 'CONSULTOR', site: null, siteRef: null } as const;
const SESSION: SuiteSession = {
  version: 1,
  sessionId: 's-1',
  user: { id: 'ana', fullName: 'Ana Pérez', firstName: 'Ana', initials: 'AP' },
  tenant: { code: 'DOUKAST', name: 'Doukast' },
  issuedAt: '2026-12-18T08:00:00-05:00',
  expiresAt: '2026-12-18T16:00:00-05:00',
  profiles: [ORG_WIDE],
  currentProfileBySystem: { MDM: ORG_WIDE.profileId },
  currentSite: null,
};

describe('MDM con un perfil sin sede (todas las sedes)', () => {
  it('el descriptor de MDM admite todas las sedes y la guarda concede el ingreso', () => {
    expect(mdmModule.acceptsAllSites).toBe(true);
    expect(systemAccess(SESSION, mdmModule)).toMatchObject({ type: 'granted' });
  });

  it('el perfil concedido de MDM se nombra «Todas las sedes»; con sede, la sede es solo su etiqueta', () => {
    expect(profileSiteName(mdmGrantedProfile(ORG_WIDE))).toBe('Todas las sedes');
    expect(profileSiteName(mdmGrantedProfile({ ...ORG_WIDE, site: 'Callao' }))).toBe('Callao');
  });

  it('elegir el perfil sin sede deja la sede de trabajo sin elegir', () => {
    const next = withCurrentProfile({ ...SESSION, currentProfileBySystem: {} }, ORG_WIDE.profileId);
    expect(next).toMatchObject({ currentSite: null, currentSiteRef: null, currentProfileBySystem: { MDM: ORG_WIDE.profileId } });
    expect(withCurrentProfile(SESSION, 'ajeno')).toBeNull();
  });
});

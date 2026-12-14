import { parseSession } from '@suite/contracts';
import { describe, expect, it } from 'vitest';
import { ALL_BUSINESS_UNITS, businessUnitText, profileBusinessUnit, signInLine } from './business-unit.ts';

/** Sesión guardada por un emisor anterior a ADR-0296: sus perfiles no traen `businessUnit`. */
const OLD_SESSION = {
  version: 1,
  sessionId: 'sesion-anterior',
  user: { id: 'rosa.medina', fullName: 'Rosa Medina', firstName: 'Rosa', initials: 'RM' },
  tenant: { code: 'ORG', name: 'Organización S.A.' },
  issuedAt: '2026-11-06T08:00:00-05:00',
  expiresAt: '2026-11-06T16:00:00-05:00',
  profiles: [{ profileId: 'rosa.medina:MDM:CALLAO', system: 'MDM', role: 'ANALISTA_DATOS_MAESTROS', site: 'Callao' }],
  currentProfileBySystem: { MDM: 'rosa.medina:MDM:CALLAO' },
  currentSite: 'Callao',
};

const SIGN_IN = { fullName: 'Rosa Medina', roleLabel: 'Analista de datos maestros', site: 'Callao' };

describe('unidad de negocio del perfil en la cabecera (organizacion_arch#ADR-0296 D6.4)', () => {
  it('un perfil acotado muestra el código de su unidad; uno sin acotar, «Todas las unidades», como la sede sin fijar', () => {
    expect(businessUnitText({ code: 'CARGA-PROYECTOS' })).toBe('CARGA-PROYECTOS');
    expect(businessUnitText(null)).toBe(ALL_BUSINESS_UNITS);
    expect(ALL_BUSINESS_UNITS).toBe('Todas las unidades');
  });

  it('una sesión anterior, sin el campo, se lee como todas las unidades y sigue siendo válida', () => {
    const session = parseSession(JSON.parse(JSON.stringify(OLD_SESSION)));
    const profile = session?.profiles[0];
    expect(profile).toBeDefined();
    expect(profile && 'businessUnit' in profile).toBe(false);
    expect(profile && businessUnitText(profileBusinessUnit(profile))).toBe('Todas las unidades');
  });

  it('`null` explícito y un código pasan tal cual por `profileBusinessUnit`', () => {
    expect(profileBusinessUnit({ businessUnit: null })).toBeNull();
    expect(profileBusinessUnit({ businessUnit: { code: 'ADUANAS' } })).toEqual({ code: 'ADUANAS' });
  });

  it('la línea de ingreso dice «Nombre · Rol · Sistema · Sede · Unidad» cuando el sistema pasa la unidad', () => {
    expect(signInLine({ ...SIGN_IN, businessUnit: { code: 'ADUANAS' } }, 'MDM')).toBe('Rosa Medina · Analista de datos maestros · MDM · Callao · ADUANAS');
    expect(signInLine({ ...SIGN_IN, businessUnit: null }, 'MDM')).toBe('Rosa Medina · Analista de datos maestros · MDM · Callao · Todas las unidades');
  });

  it('si el sistema aún no pasa la unidad, la línea conserva su forma anterior (expand de expand/contract)', () => {
    expect(signInLine(SIGN_IN, 'MDM')).toBe('Rosa Medina · Analista de datos maestros · Callao');
  });
});

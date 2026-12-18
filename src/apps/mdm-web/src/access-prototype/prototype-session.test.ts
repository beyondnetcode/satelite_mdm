import { parseRawSession, type SuiteSession } from '@suite/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSession, withCurrentProfile, writeSession } from '../session/mdm-session.ts';
import { DEMO_PEOPLE, type DemoPerson } from './access-data.ts';
import { isPrototypeSession, prototypeSession, readSettings, startPrototype, tokenOf, writeSettings } from './prototype-session.ts';

const NOW = Date.parse('2026-12-17T15:00:00.000Z');

function person(userId: string): DemoPerson {
  const found = DEMO_PEOPLE.find((item) => item.userId === userId);
  if (found === undefined) throw new Error(`falta la persona ${userId}`);
  return found;
}

describe('sesión del prototipo de niveles de acceso', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
  });

  it('un perfil de MDM por sede del nivel base, solo con la sucursal (Lima Centro no está en SITES), con el rol del token', () => {
    const session = prototypeSession({ person: person('u-carla'), branchId: 'sede-paita', umsContracted: true }, NOW);
    expect(session.tenant).toEqual({ code: 'DEMO', name: 'Demo Logística' });
    expect(session.profiles.map((profile) => [profile.siteRef?.name, profile.role, profile.site])).toEqual([
      ['Lima Centro', 'EDITOR', null],
      ['Paita', 'tr-auditor', null],
    ]);
    expect(session.currentSite).toBeNull();
    expect(session.currentSiteRef?.code).toBe('sede-paita');
    expect(tokenOf(session)).toMatchObject({ sub: 'u-carla', role: 'tr-auditor', branch_id: 'sede-paita' });
    expect(isPrototypeSession(session)).toBe(true);
  });

  it('cumple el contrato de la sesión: se guarda y se vuelve a leer igual (también la de Diego, sin perfiles)', () => {
    for (const userId of ['u-ana', 'u-bruno', 'u-carla', 'u-diego']) {
      const session = prototypeSession({ person: person(userId), branchId: null, umsContracted: false }, Date.now());
      expect(parseRawSession(JSON.stringify(session))).toEqual(session);
      writeSession(globalThis.sessionStorage, session);
      expect(readSession(globalThis.sessionStorage)).toEqual(session);
    }
  });

  it('sin sede elegida, la primera de la persona; una sede ajena, también la primera', () => {
    const ana = prototypeSession({ person: person('u-ana'), branchId: null, umsContracted: false }, NOW);
    expect(tokenOf(ana)?.branch_id).toBe('sede-callao');
    const bruno = prototypeSession({ person: person('u-bruno'), branchId: 'sede-paita', umsContracted: true }, NOW);
    expect(tokenOf(bruno)?.branch_id).toBe('sede-callao');
  });

  it('Diego: sin perfiles de MDM ni token', () => {
    const session = prototypeSession({ person: person('u-diego'), branchId: null, umsContracted: true }, NOW);
    expect(session.profiles).toEqual([]);
    expect(tokenOf(session)).toBeNull();
    expect(isPrototypeSession(session)).toBe(true);
  });

  it('el cambio de sede de MDM (Tu sesión) funciona con sedes que solo traen sucursal', () => {
    const session = prototypeSession({ person: person('u-carla'), branchId: 'sede-lima', umsContracted: true }, NOW);
    const moved = withCurrentProfile(session, 'u-carla:MDM:sede-paita');
    expect(moved?.currentSiteRef?.name).toBe('Paita');
    expect(moved === null ? null : tokenOf(moved)?.role).toBe('tr-auditor');
    expect(withCurrentProfile(session, 'u-bruno:MDM:sede-callao')).toBeNull();
  });

  it('los ajustes del panel se guardan en la pestaña; lo que no tiene su forma se descarta', () => {
    expect(readSettings(globalThis.sessionStorage)).toEqual({ umsContracted: false, panelOpen: false });
    writeSettings(globalThis.sessionStorage, { umsContracted: true, panelOpen: true });
    expect(readSettings(globalThis.sessionStorage)).toEqual({ umsContracted: true, panelOpen: true });
    globalThis.sessionStorage.setItem('mdm.prototipo-acceso.v1', '{"umsContracted":"sí"}');
    expect(readSettings(globalThis.sessionStorage)).toEqual({ umsContracted: false, panelOpen: false });
  });

  it('entrar al prototipo abre a Ana en Callao, sin UMS, con el rol predeterminado y el panel abierto', () => {
    const opened: SuiteSession[] = [];
    startPrototype((session) => {
      opened.push(session);
    }, NOW);
    expect(opened.map((session) => tokenOf(session))).toEqual([
      expect.objectContaining({ sub: 'u-ana', role: 'OPERATOR', branch_id: 'sede-callao' }),
    ]);
    expect(readSettings(globalThis.sessionStorage)).toEqual({ umsContracted: false, panelOpen: true });
  });
});

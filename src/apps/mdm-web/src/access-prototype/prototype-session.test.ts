import { parseRawSession, type SuiteSession } from '@suite/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSession, withCurrentProfile, writeSession } from '../session/mdm-session.ts';
import { DEMO_PEOPLE, type DemoPerson } from './access-data.ts';
import { branchFilterOf, isPrototypeSession, prototypeSession, readSettings, startPrototype, tokenOf, writeSettings } from './prototype-session.ts';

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

  it('quien lanza MDM tiene una sede de trabajo por opción del filtro: «Todas las sedes» y cada sede, solo como sucursal', () => {
    const session = prototypeSession({ person: person('u-carla'), branchId: 'sede-paita' }, NOW);
    expect(session.tenant).toEqual({ code: 'DEMO', name: 'Demo Logística' });
    expect(session.profiles.map((profile) => [profile.siteRef?.name, profile.role, profile.site])).toEqual([
      ['Todas las sedes', 'MDM', null],
      ['Callao', 'MDM', null],
      ['Lima Centro', 'MDM', null],
      ['Paita', 'MDM', null],
    ]);
    expect(session.profiles[0]?.siteRef?.mdmReferenceId).toBeNull();
    expect(session.currentSite).toBeNull();
    expect(branchFilterOf(session)).toBe('sede-paita');
    expect(tokenOf(session)).toEqual({ aud: 'mdm-api', tenant_id: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a', sub: 'u-carla', name: 'Carla Ruiz' });
    expect(isPrototypeSession(session)).toBe(true);
  });

  it('cumple el contrato de la sesión: se guarda y se vuelve a leer igual (también la de Diego, sin perfiles)', () => {
    for (const userId of ['u-ana', 'u-bruno', 'u-carla', 'u-diego']) {
      const session = prototypeSession({ person: person(userId), branchId: null }, Date.now());
      expect(parseRawSession(JSON.stringify(session))).toEqual(session);
      writeSession(globalThis.sessionStorage, session);
      expect(readSession(globalThis.sessionStorage)).toEqual(session);
    }
  });

  it('sin sede elegida, «Todas las sedes»; una sede desconocida, también', () => {
    expect(branchFilterOf(prototypeSession({ person: person('u-ana'), branchId: null }, NOW))).toBeNull();
    expect(branchFilterOf(prototypeSession({ person: person('u-bruno'), branchId: 'sede-nueva' }, NOW))).toBeNull();
  });

  it('Diego: sin perfiles de MDM ni token', () => {
    const session = prototypeSession({ person: person('u-diego'), branchId: null }, NOW);
    expect(session.profiles).toEqual([]);
    expect(tokenOf(session)).toBeNull();
    expect(branchFilterOf(session)).toBeNull();
    expect(isPrototypeSession(session)).toBe(true);
  });

  it('el cambio de sede de MDM (Tu sesión) cambia el filtro y no el token', () => {
    const session = prototypeSession({ person: person('u-carla'), branchId: 'sede-lima' }, NOW);
    const moved = withCurrentProfile(session, 'u-carla:MDM:todas');
    expect(moved?.currentSiteRef?.name).toBe('Todas las sedes');
    expect(moved === null ? undefined : branchFilterOf(moved)).toBeNull();
    expect(moved === null ? null : tokenOf(moved)).toEqual(tokenOf(session));
    expect(withCurrentProfile(session, 'u-bruno:MDM:sede-callao')).toBeNull();
  });

  it('los ajustes del panel se guardan en la pestaña; lo que no tiene su forma se descarta', () => {
    const initial = { umsContracted: false, umsDown: false, panelOpen: false };
    expect(readSettings(globalThis.sessionStorage)).toEqual(initial);
    writeSettings(globalThis.sessionStorage, { umsContracted: true, umsDown: true, panelOpen: true });
    expect(readSettings(globalThis.sessionStorage)).toEqual({ umsContracted: true, umsDown: true, panelOpen: true });
    globalThis.sessionStorage.setItem('mdm.prototipo-acceso.v2', '{"umsContracted":true,"panelOpen":true}');
    expect(readSettings(globalThis.sessionStorage)).toEqual(initial);
  });

  it('entrar al prototipo abre a Ana en «Todas las sedes», sin UMS, con el panel abierto', () => {
    const opened: SuiteSession[] = [];
    startPrototype((session) => {
      opened.push(session);
    }, NOW);
    expect(opened.map((session) => [tokenOf(session)?.sub, branchFilterOf(session)])).toEqual([['u-ana', null]]);
    expect(readSettings(globalThis.sessionStorage)).toEqual({ umsContracted: false, umsDown: false, panelOpen: true });
  });
});

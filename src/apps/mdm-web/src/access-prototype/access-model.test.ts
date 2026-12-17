import { describe, expect, it } from 'vitest';
import { DEMO_BRANCHES, DEMO_PEOPLE, type DemoPerson } from './access-data.ts';
import { accessFor, assignmentsOf, functionsOf, issuedRole, mdmBranchesOf, resolveRole, tokenFor, type SimulatedToken } from './access-model.ts';

function person(userId: string): DemoPerson {
  const found = DEMO_PEOPLE.find((item) => item.userId === userId);
  if (found === undefined) throw new Error(`falta la persona ${userId}`);
  return found;
}

function token(userId: string, branchId: string, umsContracted: boolean): SimulatedToken {
  const issued = tokenFor(person(userId), branchId, umsContracted);
  if (issued === null) throw new Error(`UMS no emite token para ${userId} en ${branchId}`);
  return issued;
}

/** La tabla «Resultado esperado en MDM» de la especificación común, fila a fila (Ana, en cada una de sus sedes). */
const EXPECTED = [
  ['u-bruno', 'sede-callao', 'VIEWER', 'tr-analista-sedes'],
  ['u-carla', 'sede-lima', 'VIEWER', 'EDITOR'],
  ['u-carla', 'sede-paita', 'VIEWER', 'tr-auditor'],
  ['u-ana', 'sede-callao', 'VIEWER', 'ADMIN'],
  ['u-ana', 'sede-lima', 'VIEWER', 'ADMIN'],
  ['u-ana', 'sede-paita', 'VIEWER', 'ADMIN'],
] as const;

describe('prototipo de niveles de acceso: resultado esperado en MDM', () => {
  it.each(EXPECTED)('%s en %s: %s sin UMS y %s con UMS', (userId, branchId, withoutUms, withUms) => {
    expect(token(userId, branchId, false).role).toBe(withoutUms);
    expect(token(userId, branchId, true).role).toBe(withUms);
  });

  it('Diego no tiene acceso a MDM, con o sin UMS: UMS no emite token en ninguna sede', () => {
    expect(mdmBranchesOf('u-diego')).toEqual([]);
    for (const branch of DEMO_BRANCHES) {
      expect(issuedRole('u-diego', branch.branchId, false)).toBeNull();
      expect(issuedRole('u-diego', branch.branchId, true)).toBeNull();
    }
  });

  it('solo hay token en las sedes del nivel base: Bruno no lanza MDM en Lima ni en Paita', () => {
    expect(mdmBranchesOf('u-bruno').map((branch) => branch.name)).toEqual(['Callao']);
    expect(tokenFor(person('u-bruno'), 'sede-lima', true)).toBeNull();
    expect(mdmBranchesOf('u-carla').map((branch) => branch.name)).toEqual(['Lima Centro', 'Paita']);
  });

  it('el token lleva audiencia, tenant, persona, rol y sede, y nunca permisos', () => {
    expect(token('u-bruno', 'sede-callao', true)).toEqual({
      aud: 'mdm-api',
      tenant_id: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a',
      sub: 'u-bruno',
      name: 'Bruno Díaz',
      role: 'tr-analista-sedes',
      branch_id: 'sede-callao',
    });
  });
});

describe('MDM traduce el rol del token a funciones y a acciones de sus pantallas', () => {
  it('VIEWER (predeterminado): consulta Parties y sedes; no crea Parties ni edita sedes', () => {
    const access = accessFor(token('u-bruno', 'sede-callao', false));
    expect(access.roleLabel).toBe('Consulta');
    expect(access.can('party.read')).toBe(true);
    expect(access.can('tenant.read')).toBe(true);
    expect(access.can('organization.register')).toBe(false);
    expect(access.can('branch.maintain')).toBe(false);
  });

  it('el motivo nombra la sede, el rol y la función que falta, y no menciona UMS (el token no dice el nivel contratado)', () => {
    const access = accessFor(token('u-bruno', 'sede-callao', false));
    const register = access.blockOf('organization.register');
    expect(register?.reason).toBe('Tu rol en Callao, Consulta (VIEWER), no incluye «Crear y editar Parties» (PARTIES_EDIT).');
    expect(access.blockOf('branch.maintain')?.reason).toBe('Tu rol en Callao, Consulta (VIEWER), no incluye «Editar sedes» (BRANCHES_EDIT).');
    expect(register?.exit).toMatch(/un rol con esa función en esta sede/u);
    expect(`${register?.reason ?? ''} ${register?.exit ?? ''}`).not.toMatch(/UMS/u);
    expect(access.blockOf('party.read')).toBeNull();
  });

  it('Bruno con UMS (Analista de sedes, propio del tenant): consulta y edita sedes, y no ve Parties', () => {
    const access = accessFor(token('u-bruno', 'sede-callao', true));
    expect(resolveRole('tr-analista-sedes')).toMatchObject({ name: 'Analista de sedes', kind: 'tenant', isDefault: false });
    expect([...functionsOf('tr-analista-sedes')]).toEqual(['BRANCHES_VIEW', 'BRANCHES_EDIT']);
    expect(access.can('tenant.read')).toBe(true);
    expect(access.can('branch.maintain')).toBe(true);
    expect(access.can('party.read')).toBe(false);
    expect(access.can('organization.register')).toBe(false);
  });

  it('Carla en Lima Centro con UMS (Editor, de serie): crea Parties y edita sedes', () => {
    const access = accessFor(token('u-carla', 'sede-lima', true));
    expect(access.roleLabel).toBe('Editor');
    expect(access.can('organization.register')).toBe(true);
    expect(access.can('branch.maintain')).toBe(true);
  });

  it('Carla en Paita con UMS (Auditor): consulta Parties sin crearlas; exportar y auditoría aún no abren pantallas', () => {
    const access = accessFor(token('u-carla', 'sede-paita', true));
    expect(access.roleLabel).toBe('Auditor');
    expect([...functionsOf('tr-auditor')]).toEqual(['PARTIES_VIEW', 'AUDIT_VIEW', 'DATA_EXPORT']);
    expect(access.can('party.read')).toBe(true);
    expect(access.can('tenant.read')).toBe(false);
    expect(access.blockOf('organization.register')?.reason).toBe('Tu rol en Paita, Auditor (tr-auditor), no incluye «Crear y editar Parties» (PARTIES_EDIT).');
  });

  it('Ana con UMS (Administrador MDM): todas las funciones del manifiesto', () => {
    expect(functionsOf('ADMIN').size).toBe(6);
    expect(accessFor(token('u-ana', 'sede-paita', true)).can('branch.maintain')).toBe(true);
  });

  it('un rol desconocido no concede nada y se nombra como desconocido', () => {
    const access = accessFor({ ...token('u-bruno', 'sede-callao', true), role: 'tr-borrado' });
    expect(resolveRole('tr-borrado')).toBeNull();
    expect(access.roleLabel).toBe('tr-borrado (rol desconocido)');
    expect(access.can('party.read')).toBe(false);
    expect(access.can('tenant.read')).toBe(false);
  });
});

describe('asignaciones del nivel granular', () => {
  it('sin UMS quedan suspendidas, no borradas, las que no son del rol predeterminado', () => {
    expect(assignmentsOf('u-carla', false)).toEqual([
      { branch: 'Lima Centro', role: 'EDITOR', suspended: true },
      { branch: 'Paita', role: 'tr-auditor', suspended: true },
    ]);
    expect(assignmentsOf('u-ana', false)).toEqual([
      { branch: 'Callao', role: 'ADMIN', suspended: true },
      { branch: 'Lima Centro', role: 'ADMIN', suspended: true },
      { branch: 'Paita', role: 'ADMIN', suspended: true },
    ]);
  });

  it('con UMS están vigentes', () => {
    expect(assignmentsOf('u-bruno', true)).toEqual([{ branch: 'Callao', role: 'tr-analista-sedes', suspended: false }]);
    expect(assignmentsOf('u-diego', true)).toEqual([]);
  });
});

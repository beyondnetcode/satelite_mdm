import { describe, expect, it } from 'vitest';
import { DEMO_BRANCHES, DEMO_PEOPLE, type DemoPerson } from './access-data.ts';
import { accessFor, assignmentsOf, functionsOf, issuedRole, mdmBranchesOf, resolveRole, suspendedEverywhere, tokenFor, type SimulatedToken } from './access-model.ts';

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

/**
 * Resultado esperado en MDM, fila a fila (Ana, en cada una de sus sedes). Sin UMS, `null`: la asignación queda suspendida y no hay
 * token, porque el predeterminado le daría más (PADR-SSM-005 D6.2).
 */
const EXPECTED = [
  ['u-bruno', 'sede-callao', null, 'tr-analista-sedes'],
  ['u-carla', 'sede-lima', null, 'EDITOR'],
  ['u-carla', 'sede-paita', null, 'tr-auditor'],
  ['u-ana', 'sede-callao', 'OPERATOR', 'OPERATOR'],
  ['u-ana', 'sede-lima', 'OPERATOR', 'OPERATOR'],
  ['u-ana', 'sede-paita', 'OPERATOR', 'OPERATOR'],
] as const;

describe('prototipo de niveles de acceso: resultado esperado en MDM', () => {
  it.each(EXPECTED)('%s en %s: %s sin UMS y %s con UMS', (userId, branchId, withoutUms, withUms) => {
    expect(issuedRole(userId, branchId, false)).toBe(withoutUms);
    expect(token(userId, branchId, true).role).toBe(withUms);
  });

  it('sin UMS, Bruno y Carla tienen MDM en su nivel base pero ningún token: sus asignaciones están suspendidas', () => {
    expect(suspendedEverywhere('u-bruno', false)).toBe(true);
    expect(suspendedEverywhere('u-carla', false)).toBe(true);
    expect(suspendedEverywhere('u-ana', false)).toBe(false);
    expect(suspendedEverywhere('u-diego', false)).toBe(false);
    expect(suspendedEverywhere('u-bruno', true)).toBe(false);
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
  it('OPERATOR (predeterminado): todas las funciones del manifiesto, también exportar y auditoría (AA-SSM-004 D-P1)', () => {
    const access = accessFor(token('u-ana', 'sede-callao', false));
    expect(access.roleLabel).toBe('Operación completa');
    expect(resolveRole('OPERATOR')).toMatchObject({ kind: 'builtIn', isDefault: true });
    expect(functionsOf('OPERATOR').size).toBe(6);
    for (const action of ['party.read', 'tenant.read', 'organization.register', 'branch.maintain'] as const) expect(access.can(action)).toBe(true);
  });

  it('sin UMS, el predeterminado abre todo MDM, también las áreas que el manifiesto simulado no publica', () => {
    const access = accessFor(token('u-ana', 'sede-callao', false));
    const everyArea = ['geography.read', 'geography.maintain', 'logistics.read', 'vessel.read', 'vessel.maintain', 'product.maintain', 'service.read', 'service.approve', 'organization.suspend', 'organization.archive', 'identifier.expire'] as const;
    for (const action of everyArea) {
      expect(access.can(action), action).toBe(true);
      expect(access.blockOf(action), action).toBeNull();
    }
  });

  it('un rol asignado por UMS sigue limitado a sus funciones: Editor no abre Geografía ni Servicios', () => {
    const access = accessFor(token('u-carla', 'sede-lima', true));
    expect(access.can('organization.register')).toBe(true);
    expect(access.can('geography.read')).toBe(false);
    expect(access.can('service.read')).toBe(false);
  });

  it('VIEWER, asignado: consulta Parties y sedes; no crea Parties ni edita sedes', () => {
    const access = accessFor({ ...token('u-ana', 'sede-callao', true), role: 'VIEWER' });
    expect(access.roleLabel).toBe('Consulta');
    expect(access.can('party.read')).toBe(true);
    expect(access.can('tenant.read')).toBe(true);
    expect(access.can('organization.register')).toBe(false);
    expect(access.can('branch.maintain')).toBe(false);
  });

  it('el motivo nombra la sede, el rol y la función que falta, y no menciona UMS (el token no dice el nivel contratado)', () => {
    const access = accessFor({ ...token('u-ana', 'sede-callao', true), role: 'VIEWER' });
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

  it('Ana con UMS, sin asignación: sigue con el predeterminado y todas las funciones', () => {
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
    expect(assignmentsOf('u-ana', false)).toEqual([]);
  });

  it('con UMS están vigentes', () => {
    expect(assignmentsOf('u-bruno', true)).toEqual([{ branch: 'Callao', role: 'tr-analista-sedes', suspended: false }]);
    expect(assignmentsOf('u-diego', true)).toEqual([]);
  });
});

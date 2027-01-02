import { describe, expect, it } from 'vitest';
import { DEMO_PEOPLE, type DemoPerson } from './access-data.ts';
import { accessFor, entryOf, grantIn, opensMdm, queryTenantUms, resolveRole, rolesLabelIn, tokenFor, type MdmEntry, type OpenEntry, type TenantState } from './access-model.ts';
import { fetchTenantUms, parseTenantUms } from './tenant-ums-feed.ts';

function person(userId: string): DemoPerson {
  const found = DEMO_PEOPLE.find((item) => item.userId === userId);
  if (found === undefined) throw new Error(`falta la persona ${userId}`);
  return found;
}

const WITHOUT_UMS: TenantState = { umsContracted: false, umsDown: false };
const WITH_UMS: TenantState = { umsContracted: true, umsDown: false };

const entry = (userId: string, tenant: TenantState): MdmEntry => entryOf(person(userId), tenant);

function opened(userId: string, tenant: TenantState): OpenEntry {
  const result = entry(userId, tenant);
  if (!opensMdm(result)) throw new Error(`${userId} no entra a MDM: ${result.kind}`);
  return result;
}

const access = (userId: string, tenant: TenantState, branchId: string | null) => accessFor(opened(userId, tenant), branchId);

/**
 * Modelo de AA-SSM-004 v1.0.0: el token solo dice quién es y de qué tenant; sin UMS, el predeterminado abre todo MDM; con UMS,
 * MDM consulta al UMS del tenant y suma los roles, cada uno para todo el tenant o para una sede.
 */
describe('prototipo de niveles de acceso: el token y la entrada a MDM', () => {
  it('el token lleva audiencia, tenant y persona: nunca rol, sede ni permisos, y no cambia con UMS', () => {
    expect(tokenFor(person('u-bruno'))).toEqual({ aud: 'mdm-api', tenant_id: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a', sub: 'u-bruno', name: 'Bruno Díaz' });
    expect(tokenFor(person('u-diego'))).toBeNull();
  });

  it('Diego no lanza MDM, con o sin UMS: sin token', () => {
    expect(entry('u-diego', WITHOUT_UMS)).toEqual({ kind: 'noLaunch' });
    expect(entry('u-diego', WITH_UMS)).toEqual({ kind: 'noLaunch' });
  });

  it('Ana, sin asignaciones, abre todo MDM con el predeterminado, con o sin UMS', () => {
    expect(entry('u-ana', WITHOUT_UMS)).toEqual({ kind: 'open' });
    expect(entry('u-ana', WITH_UMS)).toEqual({ kind: 'open' });
  });

  it('sin UMS, Bruno y Carla quedan con MDM suspendido y sus asignaciones conservadas: bajar de nivel nunca amplía (R-14)', () => {
    expect(entry('u-bruno', WITHOUT_UMS)).toEqual({
      kind: 'suspended',
      held: [
        { role: 'VIEWER', branchId: null },
        { role: 'tr-analista-sedes', branchId: 'sede-callao' },
      ],
    });
    expect(entry('u-carla', WITHOUT_UMS)).toMatchObject({ kind: 'suspended' });
  });

  it('con UMS, MDM consulta al UMS del tenant por (tenant, sub, MDM) y recibe las asignaciones con su alcance', () => {
    const token = tokenFor(person('u-carla'));
    expect(token === null ? null : queryTenantUms(token, false)).toEqual([
      { role: 'EDITOR', branchId: 'sede-lima' },
      { role: 'tr-auditor', branchId: 'sede-paita' },
    ]);
    expect(entry('u-carla', WITH_UMS)).toMatchObject({ kind: 'roles' });
  });

  it('el UMS del tenant solo responde por el tenant del token', () => {
    const token = tokenFor(person('u-bruno'));
    expect(token === null ? null : queryTenantUms({ ...token, tenant_id: '00000000-0000-4000-8000-000000000000' }, false)).toBeNull();
  });

  it('si el UMS del tenant no responde, MDM deniega (R-13)', () => {
    expect(entry('u-bruno', { umsContracted: true, umsDown: true })).toEqual({ kind: 'umsDown' });
    expect(entry('u-ana', { umsContracted: true, umsDown: true })).toEqual({ kind: 'umsDown' });
  });
});

describe('MDM suma los roles en la sede del filtro y los traduce a acciones de sus pantallas', () => {
  it('el predeterminado abre todo MDM en cualquier sede y en «Todas las sedes», también lo que el manifiesto no publica (D-P1)', () => {
    for (const branchId of [null, 'sede-callao']) {
      const result = access('u-ana', WITHOUT_UMS, branchId);
      expect(result.roleLabel).toBe('Operación completa');
      for (const action of ['party.read', 'organization.register', 'branch.maintain', 'geography.maintain', 'service.approve', 'vessel.maintain'] as const) {
        expect(result.can(action), action).toBe(true);
        expect(result.blockOf(action), action).toBeNull();
      }
    }
  });

  it('Bruno en Callao suma Consulta (todo el tenant) y Analista de sedes (Callao): consulta Parties y edita sedes', () => {
    const result = access('u-bruno', WITH_UMS, 'sede-callao');
    expect(result.roleLabel).toBe('Consulta + Analista de sedes');
    expect(result.can('party.read')).toBe(true);
    expect(result.can('branch.maintain')).toBe(true);
    expect(result.can('organization.register')).toBe(false);
  });

  it('Bruno en Lima solo tiene Consulta, la de todo el tenant: no edita sedes', () => {
    const result = access('u-bruno', WITH_UMS, 'sede-lima');
    expect(result.roleLabel).toBe('Consulta');
    expect(result.can('tenant.read')).toBe(true);
    expect(result.can('branch.maintain')).toBe(false);
    expect(result.blockOf('branch.maintain')?.reason).toBe('Tus roles en Lima Centro (Consulta) no incluyen «Editar sedes» (BRANCHES_EDIT).');
  });

  it('en «Todas las sedes», solo lo que vale en cada sede: Bruno consulta, pero no edita sedes', () => {
    const result = access('u-bruno', WITH_UMS, null);
    expect(result.roleLabel).toBe('Consulta + Analista de sedes');
    expect(result.can('party.read')).toBe(true);
    expect(result.can('branch.maintain')).toBe(false);
    expect(result.blockOf('branch.maintain')?.reason).toBe('Tus roles en Todas las sedes (Consulta + Analista de sedes) no incluyen «Editar sedes» (BRANCHES_EDIT).');
  });

  it('Carla: Editor en Lima crea Parties; Auditor en Paita solo consulta; en Callao no tiene roles', () => {
    expect(access('u-carla', WITH_UMS, 'sede-lima').can('organization.register')).toBe(true);
    const paita = access('u-carla', WITH_UMS, 'sede-paita');
    expect(paita.roleLabel).toBe('Auditor');
    expect(paita.can('party.read')).toBe(true);
    expect(paita.can('organization.register')).toBe(false);
    const callao = access('u-carla', WITH_UMS, 'sede-callao');
    expect(callao.roleLabel).toBe('Sin roles aquí');
    expect(callao.can('party.read')).toBe(false);
  });

  it('quien solo edita Parties no suspende, archiva, vence, termina ni cierra; el predeterminado, sí (G-798)', () => {
    const reserved = ['organization.suspend', 'organization.archive', 'identifier.expire', 'role.terminate', 'establishment.close'] as const;
    const editor = access('u-carla', WITH_UMS, 'sede-lima');
    expect(editor.can('establishment.maintain')).toBe(true);
    expect(reserved.filter((action) => editor.can(action))).toEqual([]);
    expect(reserved.filter((action) => access('u-ana', WITHOUT_UMS, null).can(action))).toEqual(reserved);
  });

  it('en «Todas las sedes», Carla no tiene nada que valga en las tres sedes', () => {
    const scope = grantIn((opened('u-carla', WITH_UMS) as Extract<MdmEntry, { kind: 'roles' }>).grants, null);
    expect(scope).toEqual({ everything: false, functions: new Set() });
  });

  it('el motivo nombra la sede, los roles y la función que falta, y no menciona UMS', () => {
    const block = access('u-carla', WITH_UMS, 'sede-paita').blockOf('organization.register');
    expect(block?.reason).toBe('Tus roles en Paita (Auditor) no incluyen «Crear y editar Parties» (PARTIES_EDIT).');
    expect(block?.exit).toMatch(/un rol con esa función en esta sede/u);
    expect(`${block?.reason ?? ''} ${block?.exit ?? ''}`).not.toMatch(/UMS/u);
  });

  it('un rol desconocido no concede nada y se nombra como desconocido', () => {
    const result = accessFor({ kind: 'roles', grants: [{ role: 'tr-borrado', branchId: null }] }, 'sede-callao');
    expect(resolveRole('tr-borrado')).toBeNull();
    expect(result.roleLabel).toBe('tr-borrado (rol desconocido)');
    expect(result.can('party.read')).toBe(false);
  });

  it('los nombres de los roles no se repiten', () => {
    expect(rolesLabelIn([{ role: 'VIEWER', branchId: null }, { role: 'VIEWER', branchId: 'sede-lima' }], 'sede-lima')).toBe('Consulta');
  });
});

describe('prototipo de niveles de acceso: los roles que publica la consola de UMS de SSM', () => {
  const SNAPSHOT = {
    tenantCode: 'DEMO',
    umsContracted: true,
    publishedAt: '2026-12-17T23:00:00.000Z',
    tenantRoles: [
      { roleId: 'tr-supervisor', name: 'Supervisor de sedes', application: 'MDM', functions: ['BRANCHES_VIEW', 'NO_EXISTE'] },
      { roleId: 'tr-nfs', name: 'Solo NFS', application: 'NFS', functions: ['X'] },
    ],
    assignments: [
      { userId: 'u-ana', application: 'MDM', branchId: 'sede-callao', role: 'tr-supervisor' },
      { userId: 'u-ana', application: 'NFS', branchId: null, role: 'tr-nfs' },
    ],
  };

  it('MDM toma solo lo suyo del tenant DEMO y descarta funciones que no publica', () => {
    const ums = parseTenantUms(SNAPSHOT);
    expect(ums).toMatchObject({ source: 'ssm', umsContracted: true, roles: [{ code: 'tr-supervisor', name: 'Supervisor de sedes', functions: ['BRANCHES_VIEW'] }] });
    expect(ums?.assignments).toEqual([{ userId: 'u-ana', branchId: 'sede-callao', role: 'tr-supervisor' }]);
    expect(parseTenantUms({ ...SNAPSHOT, tenantCode: 'OTRO' })).toBeNull();
    expect(parseTenantUms({ tenantCode: 'DEMO' })).toBeNull();
  });

  it('un rol nuevo de la consola de UMS cambia lo que MDM concede a la persona en esa sede', async () => {
    const ums = await fetchTenantUms('http://ums.test', () => Promise.resolve(new Response(JSON.stringify(SNAPSHOT))));
    if (ums === null) throw new Error('sin respuesta del UMS del tenant');
    const ana = entryOf(person('u-ana'), { umsContracted: true, umsDown: false, ums });
    expect(ana).toEqual({ kind: 'roles', grants: [{ role: 'tr-supervisor', branchId: 'sede-callao' }] });
    if (!opensMdm(ana)) throw new Error('Ana no entra');
    const callao = accessFor(ana, 'sede-callao', ums.roles);
    expect(callao.roleLabel).toBe('Supervisor de sedes');
    expect(callao.can('tenant.read')).toBe(true);
    expect(callao.can('branch.maintain')).toBe(false);
    expect(await fetchTenantUms('http://ums.test', () => Promise.resolve(new Response('', { status: 404 })))).toBeNull();
  });
});

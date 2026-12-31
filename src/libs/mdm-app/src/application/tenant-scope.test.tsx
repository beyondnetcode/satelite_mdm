import type { CreateRoleTypeRequest } from '@mdm/contracts';
import { MdmMockStore, MdmMockTenantStores, MockMdmGateway, ORG_PARTY_ID, SERVICE_IDS } from '@mdm/mock';
import { grantedWithSite, type GrantedProfile, type SuiteSession } from '@suite/contracts';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mdmTestSession, renderMdm } from '../testing/mdm-harness.tsx';
import { scopeOf } from './session-context.ts';

/**
 * Decisión del propietario (2026-12-18, deja sin efecto D-058): MDM filtra SOLO por el tenant de la sesión; no hay filtro por
 * sede. Aquí, que la app recibe ese alcance del anfitrión y que llega hasta el origen de datos (el simulador: un almacén por tenant).
 */

const ROLE_TYPE: CreateRoleTypeRequest = {
  code: 'SOLO_EN_ACME',
  name: 'Tipo solo de Acme',
  description: null,
  unEdifact3035Code: null,
  allowedPartyTypes: ['ORGANIZATION'],
  requiresFiscalIdentifier: false,
};

function profileOf(session: SuiteSession): GrantedProfile {
  const profile = session.profiles[0];
  const granted = profile === undefined ? null : grantedWithSite(profile);
  if (granted === null) throw new Error('la sesión de prueba tiene un perfil con sede');
  return granted;
}

function establishmentId(store: MdmMockStore, code: string): string {
  const site = store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === code);
  if (site === undefined) throw new Error(`ORG tiene la sede ${code}`);
  return site.id;
}

describe('la app recibe solo el tenant de la sesión (scopeOf)', () => {
  it('el tenant de la sesión; la sede del perfil no entra en el alcance', () => {
    const session = mdmTestSession();
    expect(scopeOf({ session })).toEqual({ tenantCode: 'ORG' });
  });

  it('con la sucursal de UMS y su id en MDM, tampoco: el alcance sigue siendo solo el tenant', () => {
    const session = { ...mdmTestSession(), tenant: { code: 'DOUKAST', name: 'Doukast' } };
    const currentProfile: GrantedProfile = {
      ...profileOf(session),
      site: null,
      siteRef: { code: 'UNI_PIURA', name: 'Sucursal Piura', mdmReferenceId: 'e0000000-0000-4000-8000-000000000001' },
    };
    const context: Parameters<typeof scopeOf>[0] & { readonly currentProfile: GrantedProfile } = { session, currentProfile };
    expect(scopeOf(context)).toEqual({ tenantCode: 'DOUKAST' });
  });
});

describe('el origen de datos sigue al tenant de la sesión', () => {
  it('lo creado en el tenant A no aparece al entrar con el tenant B', async () => {
    const stores = new MdmMockTenantStores();
    await new MockMdmGateway({ store: stores.for('ACME'), actor: 'prueba', scope: { tenantCode: 'ACME' } }).createRoleType(ROLE_TYPE);

    const inAcme = renderMdm({ stores, tenant: { code: 'ACME', name: 'Acme Logística S.A.' }, path: '/mdm/role-types' });
    expect(await screen.findByText('Tipo solo de Acme')).toBeInTheDocument();
    expect(inAcme.store).toBe(stores.for('ACME'));
    inAcme.unmount();

    const inDoukast = renderMdm({ stores, tenant: { code: 'DOUKAST', name: 'Doukast' }, path: '/mdm/role-types' });
    expect(await screen.findByRole('table', { name: /^Tipos de rol/u })).toBeInTheDocument();
    expect(await screen.findByText('Consignatario')).toBeInTheDocument();
    expect(screen.queryByText('Tipo solo de Acme')).not.toBeInTheDocument();
    expect(inDoukast.store).not.toBe(stores.for('ACME'));
    expect(stores.tenants()).toEqual(['ACME', 'DOUKAST']);
  });
});

describe('la sede del perfil no acota los datos: se ve todo lo del tenant', () => {
  const path = `/mdm/services/${SERVICE_IDS.cubicStorage}/business-units`;

  it('con una sede solo por nombre, todo lo del tenant', async () => {
    renderMdm({ role: 'RESPONSABLE_MDM', path });
    expect(await screen.findByRole('table', { name: 'Empresas y unidades de la venta, 2 resultados' })).toBeInTheDocument();
  });

  it('con la sede y su id en MDM, también todo lo del tenant (incluida la de UNILOG, solo en Callao)', async () => {
    const store = new MdmMockStore();
    const piura = establishmentId(store, 'PIURA');
    renderMdm({ role: 'RESPONSABLE_MDM', path, store, site: null, siteRef: { code: 'PIURA', name: 'Piura', mdmReferenceId: piura } });
    const table = await screen.findByRole('table', { name: 'Empresas y unidades de la venta, 2 resultados' });
    expect(within(table).getByRole('rowheader', { name: 'UNILOG' })).toBeInTheDocument();
  });

  it('un perfil sin sede (todas las sedes, OrgWide de UMS) abre MDM y ve todo lo del tenant', async () => {
    renderMdm({ role: 'RESPONSABLE_MDM', path, site: null });
    expect(await screen.findByRole('table', { name: 'Empresas y unidades de la venta, 2 resultados' })).toBeInTheDocument();
  });
});

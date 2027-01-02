import type { MdmGateway } from '@mdm/contracts';
import { MdmMockStore, ORG_PARTY_ID } from '@mdm/mock';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { clearPartyTabs, openPartySection } from '../../../testing/party-fixtures.ts';

describe('Historial derivado (UX-MDM-001 §5.4; SU-MDM-11, G-565)', () => {
  it('avisa de que no es completo y lista alta, última actualización y lo terminado, lo más reciente primero', async () => {
    const store = new MdmMockStore();
    const organizacion = store.parties.get(ORG_PARTY_ID);
    const piura = organizacion?.establishments.find((item) => item.code === 'PIURA');
    if (organizacion === undefined || piura === undefined) throw new Error('Semilla inesperada');
    Object.assign(piura, { isClosed: true, isActive: false, closedAt: '2026-01-15T15:00:00.000+00:00', closedBy: 'aarroyo' });
    organizacion.roles.push({ roleId: 'd0000000-0000-4000-8000-000000000555', roleTypeCode: 'CUSTOMER', status: 'Terminated', validFrom: '2024-01-01', validTo: '2025-12-31' });
    await openPartySection('ORG', { store, section: 'history' });
    expect(screen.getByRole('heading', { level: 2, name: 'Historial de ORG' })).toBeInTheDocument();
    expect(screen.getByText('El historial completo no está disponible.')).toBeInTheDocument();
    expect(screen.getByText(/No constan los cambios de nombre, las suspensiones ni las reactivaciones\./)).toBeInTheDocument();

    const timeline = await screen.findByRole('list', { name: 'Historial de ORG' });
    const items = within(timeline)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toHaveLength(5);
    expect(items[0]).toMatch(/^Última actualización del socio de negocio \(sin detalle de qué cambió\).*por carmen.rios$/);
    expect(items[1]).toMatch(/^Establecimiento PIURA cerrado.*por aarroyo$/);
    expect(items[2]).toBe('Rol Cliente terminadoVigente hasta el 31/12/2025');
    expect(items[3]).toMatch(/^Relación terminada: es representada de CARGA-SUR · CARGA SUR E\.I\.R\.L\.Vigente hasta el 30\/06\/2025$/);
    expect(items[4]).toMatch(/^Alta del socio de negocio.*por carga-inicial$/);
  });

  it('una relación anulada cuenta cuándo se anuló y quién, no un «Vigente hasta» que nunca fue (D-141)', async () => {
    const store = new MdmMockStore();
    const relationship = [...store.relationships.values()].find((item) => item.fromPartyId === ORG_PARTY_ID && item.status === 'Active');
    if (relationship === undefined) throw new Error('Semilla inesperada');
    Object.assign(relationship, { status: 'Ended', validFrom: '2027-03-01', validTo: '2027-02-28', updatedAt: '2026-10-20T14:00:00.000+00:00', updatedBy: 'aarroyo' });
    await openPartySection('ORG', { store, section: 'history' });
    const timeline = await screen.findByRole('list', { name: 'Historial de ORG' });
    const annulled = within(timeline)
      .getAllByRole('listitem')
      .find((item) => item.textContent.startsWith('Relación anulada antes de empezar: es agente de NAVIERA-PACIFICO'));
    expect(annulled).toHaveTextContent(/por aarroyo$/);
    expect(annulled).not.toHaveTextContent('Vigente hasta');
  });

  it('una referencia desvinculada aparece con su objeto; no se inventan eventos de lo vigente', async () => {
    const store = new MdmMockStore();
    const [reference] = store.externalReferences.values();
    if (reference === undefined) throw new Error('Semilla inesperada');
    Object.assign(reference, { syncStatus: 'Unlinked', updatedAt: '2026-10-01T14:00:00.000+00:00', updatedBy: 'integrador-erp' });
    await openPartySection('ORG', { store, section: 'history' });
    const timeline = await screen.findByRole('list', { name: 'Historial de ORG' });
    expect(within(timeline).getByText('Referencia externa ERP / PROD / COMPANY / 1000 desvinculada (Socio de negocio ORG)')).toBeInTheDocument();
    // La referencia pendiente de Piura y la relación vigente con la naviera no son eventos.
    expect(within(timeline).queryByText(/1000-02/)).not.toBeInTheDocument();
    expect(within(timeline).queryByText(/NAVIERA/)).not.toBeInTheDocument();
  });

  it('solo el alta: el texto de §6.4', async () => {
    const store = new MdmMockStore();
    clearPartyTabs(store, 'ANDINA-FOODS');
    await openPartySection('ANDINA-FOODS', { store, section: 'history' });
    // La fecha va en su `<time>` (D-1072): la frase se lee entera en el párrafo, con segundos y sin el ISO.
    const sentence = await screen.findByText((_, element) => element?.tagName === 'P' && element.textContent.startsWith('Solo consta el alta del '));
    expect(sentence.textContent).toMatch(/^Solo consta el alta del .+\d{1,2}:\d{2}:\d{2}(\s[ap]\.\sm\.)? por carga-inicial\.$/);
    expect(sentence.querySelector('time')?.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(screen.queryByRole('list', { name: 'Historial de ANDINA-FOODS' })).not.toBeInTheDocument();
  });

  it('si no se pueden leer las relaciones, no presenta una línea de tiempo parcial como completa', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { listRelationships: () => Promise.reject(new Error('caída')) });
    await openPartySection('ORG', { section: 'history', decorateGateway });
    expect(await screen.findByRole('alert')).toHaveTextContent('el historial');
    expect(screen.queryByRole('list', { name: 'Historial de ORG' })).not.toBeInTheDocument();
  });
});

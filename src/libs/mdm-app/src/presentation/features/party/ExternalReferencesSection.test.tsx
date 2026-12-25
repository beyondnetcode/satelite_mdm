import { screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { openPartySection } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

/**
 * G-1799 (2026-12-03): el mapeo de códigos con terceros pasa a XMS y la ficha de la organización ya no tiene la pestaña
 * «Referencias externas» (vincular, desvincular, conciliar). Las pruebas de esa pestaña se retiraron con ella; la API sigue
 * igual hasta el ADR (expand/contract).
 */
describe('Referencias externas en el socio de negocio (G-1799)', () => {
  it('la pestaña no figura y un enlace antiguo a ?seccion=referencias cae en «Datos generales»', async () => {
    await openPartySection('ORG', { role: 'INTEGRADOR_ERP', section: 'referencias' });
    const tabs = within(screen.getByRole('tablist', { name: 'Secciones del socio de negocio' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).not.toContain('Referencias externas');
    expect(screen.getByRole('tabpanel', { name: 'Datos generales' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vincular' })).not.toBeInTheDocument();
  });

  it('el detalle de cada establecimiento muestra sus referencias (UX-MDM-001 §5.4)', async () => {
    const { user } = await openPartySection('ORG', { role: 'CONSULTOR', section: 'establecimientos' });
    const list = await screen.findByRole('list', { name: 'Establecimientos de ORG' });
    let detail = screen.getByRole('region', { name: 'Establecimiento CALLAO' });
    expect(await within(detail).findByText('Sin claves de sistemas externos.')).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: /PIURA/ }));
    detail = screen.getByRole('region', { name: 'Establecimiento PIURA' });
    expect(await within(detail).findByText('ERP / PRD-100 / BRANCH / 1000-02')).toBeInTheDocument();
    expect(within(detail).getByText('Pendiente de sincronizar')).toBeInTheDocument();
  });
});

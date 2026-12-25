import { MdmProblemError, type MdmGateway, type MdmProblem } from '@mdm/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { openPartySection, PARTY_PAGE_PRELOAD_TIMEOUT, partyIdOf, preloadPartyPage } from '../../../testing/party-fixtures.ts';

/** Socio de negocio en la ficha (0.33.0, D-074): rol por empresa, clasificación y para qué sirve cada sede. */

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});
beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT);

const NOT_FOUND: MdmProblem = { title: 'No encontrado', status: 404, code: 'common.not_found', detail: null, instance: null, errors: {} };

/** Un servidor anterior a la 0.33.0: no conoce C-37. */
const olderServer = (base: MdmGateway): MdmGateway =>
  overrideGateway(base, {
    listClassificationSchemes: () => Promise.reject(new MdmProblemError(NOT_FOUND, 'prueba')),
  });

describe('rol por empresa', () => {
  it('la tabla dice para qué empresa es cada rol, y se asigna a otra', async () => {
    const { user, store, partyId } = await openPartySection('TEXTILES-INCA', { section: 'roles' });
    const table = screen.getByRole('table', { name: 'Roles de TEXTILES-INCA' });
    expect(within(table).getByRole('columnheader', { name: 'Para' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Asignar rol' }));
    const dialog = await screen.findByRole('dialog', { name: 'Asignar rol' });
    await user.selectOptions(await within(dialog).findByRole('combobox', { name: 'Tipo de rol (obligatorio)' }), 'CUSTOMER');
    const company = await within(dialog).findByRole('combobox', { name: /empresa del grupo/i });
    await user.selectOptions(company, partyIdOf(store, 'ORG-TRANSPORTES'));
    await user.click(within(dialog).getByRole('button', { name: 'Asignar' }));
    expect(await screen.findByText('Rol asignado.')).toBeInTheDocument();
    expect(store.parties.get(partyId)?.roles.at(-1)).toMatchObject({ roleTypeCode: 'CUSTOMER', companyPartyId: partyIdOf(store, 'ORG-TRANSPORTES') });
  });
});

describe('clasificación', () => {
  it('se reemplaza avisando de cuál, y se termina', async () => {
    const { user, store, partyId } = await openPartySection('TEXTILES-INCA');
    const section = await screen.findByRole('region', { name: 'Clasificación' });
    expect(within(section).getByText('Sociedad anónima (S.A.)')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Clasificar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Clasificar' });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(within(dialog).getAllByText('Elige el tipo de clasificación.').length).toBeGreaterThan(0);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /Tipo de clasificación/ }), 'LEGAL_FORM');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /Valor/ }), 'PE-SAC');
    expect(within(dialog).getByText('Reemplaza a «Sociedad anónima (S.A.)» desde esa fecha.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Clasificación guardada.')).toBeInTheDocument();
    expect(await within(section).findByText('Sociedad anónima cerrada (S.A.C.)')).toBeInTheDocument();

    await user.click(within(section).getByRole('button', { name: 'Terminar Sector (CIIU): Industrias manufactureras' }));
    const confirm = await screen.findByRole('dialog', { name: '¿Terminar esta clasificación?' });
    await user.click(within(confirm).getByRole('button', { name: 'Terminar' }));
    await waitFor(() => expect(store.parties.get(partyId)?.classifications?.find((item) => item.schemeCode === 'INDUSTRY')?.validTo).not.toBeNull());
  });

  it('con un servidor que aún no la tiene, la ficha se ve como antes', async () => {
    await openPartySection('TEXTILES-INCA', { decorateGateway: olderServer });
    expect(await screen.findByRole('heading', { level: 2 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Clasificación' })).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('dirección anterior', () => {
  it('/mdm/organizaciones lleva a «Socios de negocio» con su consulta', async () => {
    renderMdm({ path: '/mdm/organizaciones?q=acme' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'ACME' })).toBeInTheDocument();
  });

  it('/mdm/organizaciones/nueva lleva al alta', async () => {
    renderMdm({ path: '/mdm/organizaciones/nueva' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo socio de negocio' })).toBeInTheDocument();
  });
});

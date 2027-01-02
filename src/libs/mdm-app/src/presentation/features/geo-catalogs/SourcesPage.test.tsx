import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

async function openSources(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ role: 'RESPONSABLE_MDM', ...options, path: '/mdm/geography/sources' });
  await screen.findByRole('heading', { level: 1, name: 'Fuentes y licencias' });
  await screen.findByText(/^\d+ fuentes?$/);
  return rendered;
}

const table = () => screen.getByRole('table', { name: /^Fuentes y licencias/ });

function rowOf(code: string): HTMLElement {
  const row = within(table())
    .getAllByRole('row')
    .find((item) => within(item).queryByRole('link', { name: code }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

type User = Awaited<ReturnType<typeof openSources>>['user'];

async function openLicense(user: User, code: string) {
  await user.click(screen.getByRole('button', { name: `Más acciones de la fuente ${code}` }));
  await user.click(await screen.findByRole('menuitem', { name: 'Cambiar licencia' }));
  return screen.findByRole('dialog', { name: `Cambiar la licencia de ${code}` });
}

/** Una fuente con URL de licencia, para ver el enlace. */
function storeWithLicenseUrl(): MdmMockStore {
  const store = new MdmMockStore();
  const unece = store.sources.get('UNECE');
  if (unece !== undefined) store.sources.set('UNECE', { ...unece, licenseUrl: 'https://unlocode.unece.org/terms' });
  const inei = store.sources.get('INEI');
  if (inei !== undefined) store.sources.set('INEI', { ...inei, licenseUrl: 'javascript:alert(1)' });
  return store;
}

describe('P-GEO-15 Fuentes y licencias: consulta (UX-MDM-002 §5.14)', () => {
  it('la tabla dice la redistribución en texto; el enlace a la licencia abre aparte y solo si es web; el consultor no tiene acciones', async () => {
    await openSources({ role: 'CONSULTOR', store: storeWithLicenseUrl() });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(rail).getByRole('link', { name: 'Fuentes y licencias' })).toHaveAttribute('aria-current', 'page');
    expect(within(table()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Código', 'Autoridad', 'Licencia', 'Redistribución', 'Confirmada el', 'Evidencia']);
    expect(within(rowOf('ORG')).getByText('Redistribuible')).toBeInTheDocument();
    // El nombre de la licencia del ejemplo también es «Uso interno»: la etiqueta es la segunda aparición.
    expect(within(rowOf('ISO')).getAllByText('Uso interno')).toHaveLength(2);
    const link = within(rowOf('UNECE')).getByRole('link', { name: 'Uso interno (se abre en otra pestaña)' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(rowOf('INEI')).queryByRole('link', { name: /Uso interno/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nueva fuente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones de la fuente/ })).not.toBeInTheDocument();
  });

  it('compact: tarjetas en lugar de tabla', async () => {
    await openSources({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Fuentes y licencias' })).getAllByRole('listitem').length).toBeGreaterThan(0);
  });
});

describe('P-GEO-15: alta y licencia (D-GEO-17, D-GEO-18)', () => {
  it('registra una fuente que nace «Uso interno» y valida el código repetido antes de enviar', async () => {
    const { user, store } = await openSources();
    await user.click(screen.getByRole('button', { name: 'Nueva fuente' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva fuente' });
    expect(within(dialog).getByText(/La fuente nace como «Uso interno»/)).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'inei');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    expect(await within(dialog).findByRole('link', { name: 'Ya existe una fuente con este código. Usa otro código.' })).toBeInTheDocument();
    const code = within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' });
    await user.clear(code);
    await user.type(code, 'indec');
    await user.type(within(dialog).getByRole('textbox', { name: 'Autoridad (obligatorio)' }), 'Instituto Nacional de Estadística y Censos');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre de la licencia (obligatorio)' }), 'Uso interno');
    await user.type(within(dialog).getByRole('textbox', { name: 'Enlace al texto de la licencia (opcional)' }), 'indec.gob.ar');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    expect(await within(dialog).findByRole('link', { name: 'Escribe una dirección web completa que empiece por https:// o http://.' })).toBeInTheDocument();
    const url = within(dialog).getByRole('textbox', { name: 'Enlace al texto de la licencia (opcional)' });
    await user.clear(url);
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));

    expect(await screen.findByText('Fuente INDEC registrada.')).toBeInTheDocument();
    expect(store.sources.get('INDEC')).toMatchObject({ redistribution: 'InternalOnly', licenseUrl: null, version: 1 });
    expect(within(await waitFor(() => rowOf('INDEC'))).getAllByText('Uso interno')).toHaveLength(2);
  });

  it('pasar a redistribuible exige fecha y evidencia; con ellas guarda con la versión de la fuente', async () => {
    const { user, store } = await openSources({ role: 'RESPONSABLE_MDM' });
    const dialog = await openLicense(user, 'SERPOST');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Redistribución (obligatorio)' }), 'Redistribuible con atribución');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByRole('link', { name: 'Para una fuente redistribuible, indica el día en que se confirmó la licencia.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Para una fuente redistribuible, indica dónde consta la confirmación.' })).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Confirmada el (obligatorio)' }), '03/11/2026');
    await user.type(within(dialog).getByRole('textbox', { name: 'Evidencia (obligatorio)' }), 'Correo de SERPOST del 2026-11-03');
    await user.type(within(dialog).getByRole('textbox', { name: 'Texto de atribución (opcional)' }), 'Fuente: SERPOST');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Licencia de SERPOST actualizada.')).toBeInTheDocument();
    expect(store.sources.get('SERPOST')).toMatchObject({ redistribution: 'RedistributableWithAttribution', confirmedOn: '2026-11-03', attributionText: 'Fuente: SERPOST', version: 2 });
    expect(await within(rowOf('SERPOST')).findByText('Redistribuible con atribución')).toBeInTheDocument();
  });

  it('412: conserva el borrador y «Recargar y revisar» adopta la versión nueva', async () => {
    const store = new MdmMockStore();
    const { user } = await openSources({ store });
    const dialog = await openLicense(user, 'RENIEC');
    const name = within(dialog).getByRole('textbox', { name: 'Nombre de la licencia (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Uso interno (convenio)');
    const reniec = store.sources.get('RENIEC');
    if (reniec !== undefined) store.sources.set('RENIEC', { ...reniec, version: reniec.version + 1 });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Otra persona cambió esta fuente mientras editabas. Tus cambios siguen aquí.');
    await user.click(within(alert).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    expect(name).toHaveValue('Uso interno (convenio)');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Licencia de RENIEC actualizada.')).toBeInTheDocument();
    expect(store.sources.get('RENIEC')).toMatchObject({ licenseName: 'Uso interno (convenio)', version: 3 });
  });
});

describe('P-GEO-15: ficha (SL-03)', () => {
  it('muestra la licencia y ofrece «Cambiar licencia» a quien aprueba; sin desactivar ni borrar', async () => {
    const { user } = renderMdm({ path: '/mdm/geography/sources/ORG', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('heading', { level: 1, name: 'ORG' })).toBeInTheDocument();
    const license = screen.getByRole('region', { name: 'Licencia' });
    expect(within(license).getByText('Dato propio')).toBeInTheDocument();
    expect(within(license).getByText('registro-propio')).toBeInTheDocument();
    expect(screen.getByText('Redistribuible')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Desactivar|Eliminar/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cambiar licencia' }));
    expect(await screen.findByRole('dialog', { name: 'Cambiar la licencia de ORG' })).toBeInTheDocument();
  });

  it('una fuente que no existe es la página no encontrada; el consultor no ve «Cambiar licencia»', async () => {
    renderMdm({ path: '/mdm/geography/sources/NADIE', role: 'CONSULTOR' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Página no encontrada' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Fuentes y licencias' })).toHaveAttribute('href', '/mdm/geography/sources');
    renderMdm({ path: '/mdm/geography/sources/INEI', role: 'CONSULTOR' });
    expect(await screen.findByRole('heading', { level: 1, name: 'INEI' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cambiar licencia' })).not.toBeInTheDocument();
  });
});

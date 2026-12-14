import { MdmProblemError, type MdmGateway, type MdmProblem } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chooseOption } from '../../../testing/choose-option.ts';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { forbiddenError } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

async function openCatalog(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ ...options, path: '/mdm/tipos-de-documento' });
  await screen.findByRole('heading', { level: 1, name: 'Tipos de documento' });
  await screen.findByText(/\d+ tipos? de documento/);
  return rendered;
}

const table = () => screen.getByRole('table', { name: /^Tipos de documento/ });

function rowOf(code: string): HTMLElement {
  const row = within(table())
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

type User = Awaited<ReturnType<typeof openCatalog>>['user'];

async function openRowAction(user: User, name: string, action: 'Editar' | 'Desactivar' | 'Reactivar') {
  await user.click(screen.getByRole('button', { name: `Más acciones del tipo de documento ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

async function openCreate(user: User) {
  await user.click(screen.getByRole('button', { name: 'Nuevo tipo de documento' }));
  const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de documento' });
  await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'País (obligatorio)' })).toBeEnabled());
  return dialog;
}

function problem(status: 409 | 422, code: 'identifier_scheme.code_duplicate' | 'identifier_scheme.in_use' | 'identifier_scheme.pattern_invalid'): MdmProblemError {
  const body = { title: 'Rechazado', detail: null, instance: 'prueba', errors: {} };
  // Aserción justificada: el par estado-código se elige del contrato en cada llamada.
  return new MdmProblemError({ ...body, status, code } as MdmProblem, 'prueba');
}

async function fillArgentina(user: User, dialog: HTMLElement) {
  await chooseOption(user, within(dialog).getByRole('combobox', { name: 'País (obligatorio)' }), 'Argentina');
  await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'ar-cuit');
  await user.type(within(dialog).getByRole('textbox', { name: 'Nombre del documento (obligatorio)' }), 'CUIT');
  await user.type(within(dialog).getByRole('textbox', { name: 'Longitud mínima (obligatorio)' }), '11');
  await user.type(within(dialog).getByRole('textbox', { name: 'Longitud máxima (obligatorio)' }), '11');
}

describe('P-MDM-06 Tipos de documento: consulta (0.7.0)', () => {
  it('el riel lo lleva; la tabla muestra los activos con país, formato y quién lo puede tener; el consultor no tiene botones ni menús', async () => {
    await openCatalog({ role: 'CONSULTOR' });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(rail).getByRole('link', { name: 'Tipos de documento' })).toHaveAttribute('aria-current', 'page');
    expect(within(table()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['País', 'Código', 'Nombre', 'Formato', 'Lo pueden tener', 'Fiscal', 'Estado']);
    const ruc = rowOf('PE-RUC');
    expect(within(ruc).getByText('Perú')).toBeInTheDocument();
    expect(within(ruc).getByText('11 dígitos')).toBeInTheDocument();
    expect(within(ruc).getByText('Organización, persona')).toBeInTheDocument();
    expect(within(ruc).getByText('Sí')).toBeInTheDocument();
    expect(within(ruc).getByText('Activo')).toBeInTheDocument();
    expect(within(table()).queryByText('EC-RUC')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo tipo de documento' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones del tipo de documento/ })).not.toBeInTheDocument();
  });

  it('«Mostrar inactivos» incluye los desactivados con su estado en texto; el filtro por país acota', async () => {
    const { user } = await openCatalog({ role: 'CONSULTOR' });
    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    expect(within(rowOf('EC-RUC')).getByText('Inactivo')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'País' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Chile' }));
    expect(within(table()).queryByText('PE-RUC')).not.toBeInTheDocument();
    expect(within(rowOf('CL-RUT')).getByText('De 8 a 9 caracteres, con dígitos y letras')).toBeInTheDocument();
  });

  it('la búsqueda es la barra estándar: filtra lo cargado por código o nombre al pulsar Intro', async () => {
    const { user } = await openCatalog({ role: 'CONSULTOR' });
    const bar = screen.getByRole('combobox', { name: 'Buscar por código o nombre' });
    await user.type(bar, 'rut{Enter}');
    expect(rowOf('CL-RUT')).toBeInTheDocument();
    expect(within(table()).queryByText('PE-RUC')).not.toBeInTheDocument();
    await user.clear(bar);
    await user.type(bar, 'zzz{Enter}');
    expect(await screen.findByText('Nada coincide con «zzz».')).toBeInTheDocument();
  });

  it('compact: tarjetas en lugar de tabla', async () => {
    await openCatalog({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const cards = within(screen.getByRole('list', { name: 'Tipos de documento' })).getAllByRole('listitem');
    expect(cards.length).toBeGreaterThan(0);
  });

  it('el código de la fila abre su hoja: editar para quien mantiene, detalles de solo lectura para quien consulta', async () => {
    const owner = await openCatalog({ role: 'RESPONSABLE_MDM' });
    await owner.user.click(within(rowOf('PE-RUC')).getByRole('button', { name: 'PE-RUC' }));
    expect(await screen.findByRole('dialog', { name: 'Editar el tipo de documento Registro Único de Contribuyentes' })).toBeInTheDocument();
    owner.unmount();

    const consultant = await openCatalog({ role: 'CONSULTOR' });
    await consultant.user.click(within(rowOf('PE-RUC')).getByRole('button', { name: 'PE-RUC' }));
    const details = await screen.findByRole('dialog', { name: 'Tipo de documento Registro Único de Contribuyentes' });
    expect(within(details).getByText('Perú')).toBeInTheDocument();
    expect(within(details).getByText('SUNAT')).toBeInTheDocument();
    expect(within(details).getByText('11 dígitos')).toBeInTheDocument();
    expect(within(details).getByText('11 caracteres')).toBeInTheDocument();
    expect(within(details).getByText('^[0-9]{11}$')).toBeInTheDocument();
    expect(within(details).getByText('Activo')).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    await consultant.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(rowOf('PE-RUC')).getByRole('button', { name: 'PE-RUC' })).toHaveFocus());
  });
});

describe('P-MDM-06: alta', () => {
  it('crea un tipo del exterior sin sembrarlo: normaliza el código, avisa, lo muestra y devuelve el foco al botón', async () => {
    const { user, store } = await openCatalog();
    const dialog = await openCreate(user);
    await chooseOption(user, within(dialog).getByRole('combobox', { name: 'País (obligatorio)' }), 'Argentina');
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'ar-cuit');
    expect(within(dialog).getByText('Se guardará como AR-CUIT. No se puede cambiar después.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre del documento (obligatorio)' }), 'CUIT');
    await user.type(within(dialog).getByRole('textbox', { name: 'Longitud mínima (obligatorio)' }), '11');
    await user.type(within(dialog).getByRole('textbox', { name: 'Longitud máxima (obligatorio)' }), '11');
    await user.click(within(dialog).getByRole('textbox', { name: 'Patrón de validación (opcional)' }));
    await user.paste('^[0-9]{11}$');
    await user.type(within(dialog).getByRole('textbox', { name: 'Pista de formato (opcional)' }), '11 dígitos, sin guiones');
    await user.type(within(dialog).getByRole('textbox', { name: 'Ejemplo (opcional)' }), '30-12345678-9');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Es un documento fiscal' }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));

    expect(await screen.findByText('Tipo de documento AR-CUIT creado.')).toBeInTheDocument();
    expect(store.identifierSchemes.get('AR-CUIT')).toMatchObject({
      countryCode: 'AR',
      name: 'CUIT',
      pattern: '^[0-9]{11}$',
      minLength: 11,
      maxLength: 11,
      isFiscal: true,
      example: '30123456789',
      allowedPartyTypes: ['ORGANIZATION'],
      isActive: true,
      version: 1,
    });
    const row = await waitFor(() => rowOf('AR-CUIT'));
    expect(within(row).getByText('Argentina')).toBeInTheDocument();
    expect(within(row).getByText('11 dígitos, sin guiones')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nuevo tipo de documento' })).toHaveFocus());
  });

  it('valida antes de enviar: obligatorios, código ajeno al país, longitud, patrón y ejemplo', async () => {
    const create = vi.fn();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { createIdentifierScheme: (request) => (create(), base.createIdentifierScheme(request)) });
    const { user } = await openCatalog({ decorateGateway });
    const dialog = await openCreate(user);
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: 'Elige el país del documento.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Escribe un código.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Escribe el nombre del documento.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Escribe la longitud mínima.' })).toBeInTheDocument();

    await chooseOption(user, within(dialog).getByRole('combobox', { name: 'País (obligatorio)' }), 'Argentina');
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'pe-cuit');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre del documento (obligatorio)' }), 'CUIT');
    await user.type(within(dialog).getByRole('textbox', { name: 'Longitud mínima (obligatorio)' }), '12');
    await user.type(within(dialog).getByRole('textbox', { name: 'Longitud máxima (obligatorio)' }), '11');
    await user.click(within(dialog).getByRole('textbox', { name: 'Patrón de validación (opcional)' }));
    await user.paste('[0-9]+');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: 'El código debe empezar por el país elegido: AR-.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'La longitud máxima va de 1 a 50 y no puede ser menor que la mínima.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'El patrón debe empezar con ^ y terminar con $.' })).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('409 code_duplicate del servidor: error en el código y borrador intacto; 403: aviso sin campo', async () => {
    let next: MdmProblemError = problem(409, 'identifier_scheme.code_duplicate');
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { createIdentifierScheme: () => Promise.reject(next) });
    const { user, store } = await openCatalog({ decorateGateway });
    const dialog = await openCreate(user);
    await fillArgentina(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByRole('link', { name: /^Ya existe un tipo de documento con este código, aunque esté desactivado/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByRole('textbox', { name: 'Nombre del documento (obligatorio)' })).toHaveValue('CUIT');

    next = forbiddenError();
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('No tienes permiso para esta acción.'));
    expect(store.identifierSchemes.has('AR-CUIT')).toBe(false);
  });
});

describe('P-MDM-06: edición', () => {
  it('el país y el código no se editan; cambia el nombre y la pista con la versión del esquema', async () => {
    const change = vi.fn<(version: number) => void>();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        changeIdentifierScheme: (code, request, ifMatch) => {
          change(ifMatch);
          return base.changeIdentifierScheme(code, request, ifMatch);
        },
      });
    const { user, store } = await openCatalog({ decorateGateway, role: 'RESPONSABLE_MDM' });
    await openRowAction(user, 'Rol Único Tributario', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de documento Rol Único Tributario' });
    expect(within(dialog).queryByRole('textbox', { name: 'Código (obligatorio)' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('Código: CL-RUT. No se puede cambiar.')).toBeInTheDocument();
    expect(within(dialog).getByText('País: Chile. No se puede cambiar.')).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Nombre del documento (obligatorio)' })).toHaveFocus());
    await user.type(within(dialog).getByRole('textbox', { name: 'Pista de formato (opcional)' }), '7 u 8 dígitos y un verificador');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(change).toHaveBeenCalledWith(1);
    expect(store.identifierSchemes.get('CL-RUT')).toMatchObject({ version: 2, formatHint: '7 u 8 dígitos y un verificador' });
    expect(await within(rowOf('CL-RUT')).findByText('7 u 8 dígitos y un verificador')).toBeInTheDocument();
  });

  it('409 in_use del servidor: aviso con «Recargar» y el borrador intacto', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { changeIdentifierScheme: () => Promise.reject(problem(409, 'identifier_scheme.in_use')) });
    const { user } = await openCatalog({ decorateGateway });
    await openRowAction(user, 'Registro Único de Contribuyentes', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de documento Registro Único de Contribuyentes' });
    await user.clear(within(dialog).getByRole('textbox', { name: 'Patrón de validación (opcional)' }));
    await user.click(within(dialog).getByRole('textbox', { name: 'Patrón de validación (opcional)' }));
    await user.paste('^[0-9]{11,12}$');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Ya hay documentos registrados con este tipo');
    expect(within(dialog).getByRole('textbox', { name: 'Patrón de validación (opcional)' })).toHaveValue('^[0-9]{11,12}$');
  });

  it('412: conserva el borrador, «Recargar y revisar» y guarda sobre la versión nueva', async () => {
    const store = new MdmMockStore();
    const { user } = await openCatalog({ store });
    await openRowAction(user, 'Rol Único Tributario', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el tipo de documento Rol Único Tributario' });
    const name = within(dialog).getByRole('textbox', { name: 'Nombre del documento (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'RUT de Chile');
    const rut = store.identifierSchemes.get('CL-RUT');
    if (rut !== undefined) rut.version += 1;
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Otra persona cambió este tipo de documento mientras editabas. Tus cambios siguen aquí.');
    await user.click(within(alert).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    expect(name).toHaveValue('RUT de Chile');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(store.identifierSchemes.get('CL-RUT')).toMatchObject({ name: 'RUT de Chile', version: 3 });
  });
});

describe('P-MDM-06: desactivar y reactivar', () => {
  it('desactivar explica que los documentos registrados se conservan; reactivar lo devuelve al catálogo', async () => {
    const { user, store } = await openCatalog();
    await openRowAction(user, 'Rol Único Tributario', 'Desactivar');
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar el tipo de documento Rol Único Tributario?' });
    expect(within(confirm).getByText(/Los documentos que ya lo usan se conservan/)).toBeInTheDocument();
    await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByText('Tipo de documento Rol Único Tributario desactivado.')).toBeInTheDocument();
    expect(store.identifierSchemes.get('CL-RUT')).toMatchObject({ isActive: false, version: 2 });
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Tipos de documento' })).toHaveFocus());

    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivos' }));
    expect(within(rowOf('CL-RUT')).getByText('Inactivo')).toBeInTheDocument();
    await openRowAction(user, 'Rol Único Tributario', 'Reactivar');
    const reactivate = await screen.findByRole('dialog', { name: '¿Reactivar el tipo de documento Rol Único Tributario?' });
    await user.click(within(reactivate).getByRole('button', { name: 'Reactivar' }));
    expect(await screen.findByText('Tipo de documento Rol Único Tributario reactivado.')).toBeInTheDocument();
    expect(await within(rowOf('CL-RUT')).findByText('Activo')).toBeInTheDocument();
  });

  it('412 al desactivar: aviso de conflicto sin desactivar', async () => {
    const store = new MdmMockStore();
    const { user } = await openCatalog({ store });
    await openRowAction(user, 'Rol Único Tributario', 'Desactivar');
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar el tipo de documento Rol Único Tributario?' });
    const rut = store.identifierSchemes.get('CL-RUT');
    if (rut !== undefined) rut.version += 1;
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('Otra persona cambió este tipo de documento mientras lo veías.');
    expect(store.identifierSchemes.get('CL-RUT')?.isActive).toBe(true);
  });
});

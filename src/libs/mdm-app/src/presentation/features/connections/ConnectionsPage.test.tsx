import { screen, within } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectionsKey } from '../../../application/data-connections.ts';
import { ENTITIES, entityFields } from '../../../domain/connection-catalog.ts';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});
beforeEach(() => {
  window.localStorage.clear();
});

async function openPage(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ ...options, path: '/mdm/configuracion/conexiones' });
  await screen.findByRole('heading', { level: 1, name: 'Conexiones' });
  return rendered;
}
type User = Awaited<ReturnType<typeof openPage>>['user'];

const entity = (name: string) => screen.getByRole('checkbox', { name });
const button = (name: string | RegExp) => screen.getByRole('button', { name });

/** Rellena una conexión con lo que cambie `choose`, la guarda y devuelve la clave que se muestra una vez. */
async function createConnection(user: User, choose: () => Promise<void>): Promise<string> {
  await user.click(button('Crear conexión'));
  await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'ERP de finanzas');
  await user.click(entity('Organizaciones'));
  await choose();
  await user.click(button('Crear conexión'));
  const dialog = await screen.findByRole('dialog', { name: 'Guarda la clave' });
  const secret = within(dialog).getByText(/^(whsec|demo)_/).textContent;
  await user.click(within(dialog).getByRole('button', { name: 'Ya la guardé' }));
  return secret;
}

const withWebhook = (user: User) => () => user.type(screen.getByRole('textbox', { name: /^Dirección que recibe/ }), 'https://erp.example.com/mdm');
const withApi = (user: User) => () => user.click(screen.getByRole('radio', { name: /^API en línea/ }));

describe('Conexiones (prototipo de Studio)', () => {
  it('avisa de lo que es simulado y dice qué cambios actualizan una proyección', async () => {
    const { user } = await openPage();
    expect(screen.getByText(/las credenciales y el envío a tu sistema son simulados/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Qué actualiza una proyección' }));
    expect(screen.getByText('mdm.organizacion.estado')).toBeInTheDocument();
    expect(screen.getByText('mdm.nave.estado')).toBeInTheDocument();
    expect(screen.getByText(/MDM aún no publica estos cambios/)).toBeInTheDocument();
  });

  it('no guarda una conexión incompleta y dice qué falta', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.click(button('Crear conexión'));
    expect(screen.getByText('Elige al menos una entidad.')).toBeInTheDocument();
    await user.click(entity('Sedes'));
    await user.click(screen.getByRole('radio', { name: 'Solo los que elija' }));
    expect(screen.getByText('Escribe un nombre de hasta 80 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Elige al menos un campo.')).toBeInTheDocument();
    expect(screen.getByText('Escribe una dirección pública que empiece por https://.')).toBeInTheDocument();
    expect(window.localStorage.getItem(connectionsKey('ORG'))).toBeNull();
  });

  it('contra el bus, con todos los campos: se crea sin probar, se prueba con datos de MDM y queda lista', async () => {
    const { user } = await openPage();
    const secret = await createConnection(user, withWebhook(user));
    expect(secret).toMatch(/^whsec_/);
    expect(screen.getByText('Sin probar')).toBeInTheDocument();
    expect(button('Simular un cambio')).toBeDisabled();
    await user.click(button('Probar conexión'));
    expect(await screen.findByText(/^La prueba salió bien: 3 registros/)).toBeInTheDocument();
    expect(screen.getByText(/"type": "mdm.organizacion.estado"/)).toHaveTextContent('"legalName"');
    expect(screen.getAllByText('Lista para consumir').length).toBeGreaterThan(1);
    await user.click(button('Simular un cambio'));
    expect(within(screen.getByRole('list', { name: 'Monitoreo' })).getAllByRole('listitem')).toHaveLength(2);
    const stored = window.localStorage.getItem(connectionsKey('ORG')) ?? '';
    expect(stored).toContain('ERP de finanzas');
    expect(stored).not.toContain(secret);
    expect(stored).not.toContain('legalName');
  });

  it('la API en línea devuelve solo los campos elegidos', async () => {
    const { user } = await openPage();
    await createConnection(user, async () => {
      await withApi(user)();
      await user.click(screen.getByRole('radio', { name: 'Solo los que elija' }));
      await user.click(screen.getByRole('checkbox', { name: 'Código' }));
    });
    expect(screen.getAllByText(/parties\?fields=code/)).toHaveLength(2);
    await user.click(button('Probar conexión'));
    const response = await screen.findByText(/"nextCursor": null/);
    expect(response).toHaveTextContent('"isSuccess": true, "code": "ok"');
    expect(response).not.toHaveTextContent('"legalName"');
  });

  it('enseña cómo usarla en cada lenguaje, sin la clave', async () => {
    const { user } = await openPage();
    const secret = await createConnection(user, withApi(user));
    expect(screen.getByText(/^MDM_CLIENT_ID=con_/)).toHaveTextContent('<la clave que guardaste>');
    expect(screen.getByText(/using System\.Net\.Http/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Python' }));
    expect(screen.getByText(/from urllib\.request import/)).toBeInTheDocument();
    await user.click(button('Copiar código'));
    expect(await navigator.clipboard.readText()).toContain('from urllib.request import');
    expect(document.body).not.toHaveTextContent(secret);
  });

  it('en su Kafka: pide servidores, usuario, contraseña y topic, no da clave ni guarda la contraseña, y se prueba igual', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'ERP de finanzas');
    await user.click(screen.getByRole('radio', { name: /^Tu Kafka/ }));
    await user.click(entity('Organizaciones'));
    await user.click(button('Crear conexión'));
    expect(screen.getByText(/^Escribe un servidor público con su puerto/)).toBeInTheDocument();
    expect(screen.getByText('Escribe la contraseña de este usuario.')).toBeInTheDocument();
    expect(screen.getByText('Escribe un nombre válido, sin espacios.')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /^Servidores de tu Kafka/ }), 'kafka.example.com:9093');
    await user.type(screen.getByRole('textbox', { name: /^Usuario para MDM/ }), 'mdm-escritor');
    await user.type(screen.getByLabelText(/^Contraseña/), 'inventada-123');
    await user.type(screen.getByRole('textbox', { name: /^Topic/ }), 'erp.mdm');
    await user.click(button('Crear conexión'));
    expect(screen.queryByRole('dialog', { name: 'Guarda la clave' })).not.toBeInTheDocument();
    expect(screen.getByText(/^bootstrap\.servers/)).toHaveTextContent('mdm.organizacion.estado → erp.mdm');
    expect(screen.queryByRole('tab', { name: 'cURL' })).not.toBeInTheDocument();
    await user.click(button('Simular un fallo'));
    expect(await screen.findByText(/^No se pudo dejar el mensaje en erp\.mdm/)).toBeInTheDocument();
    await user.click(button('Volver a probar'));
    expect(await screen.findByText(/"type": "mdm.organizacion.estado"/)).toBeInTheDocument();
    expect(screen.getByText(/^Mensaje de prueba dejado en su destino/)).toBeInTheDocument();
    expect(window.localStorage.getItem(connectionsKey('ORG'))).not.toContain('inventada-123');
    await user.click(button('Volver a mis conexiones'));
    expect(screen.getByText('Entrega en erp.mdm (kafka.example.com:9093)')).toBeInTheDocument();
    await user.click(button('Acciones de ERP de finanzas'));
    expect(screen.queryByRole('menuitem', { name: 'Cambiar clave' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    // Con el mismo servidor vale la contraseña que había; con otro, hay que escribirla.
    expect(screen.getByText('Déjala vacía para mantener la actual.')).toBeInTheDocument();
    const servers = screen.getByRole('textbox', { name: /^Servidores de tu Kafka/ });
    await user.clear(servers);
    await user.type(servers, 'otro.example.com:9093');
    await user.click(button('Guardar cambios'));
    expect(screen.getByText('Escribe la contraseña de este usuario.')).toBeInTheDocument();
  });

  it('en su RabbitMQ, una cola por entidad: solo se marca la que falta', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'WMS');
    await user.click(screen.getByRole('radio', { name: /^Tu RabbitMQ/ }));
    await user.type(screen.getByRole('textbox', { name: /^Servidor de tu RabbitMQ/ }), 'rabbit.example.com:5671');
    expect(screen.getByRole('textbox', { name: /^Virtual host/ })).toHaveValue('/');
    await user.type(screen.getByRole('textbox', { name: /^Usuario para MDM/ }), 'mdm');
    await user.type(screen.getByLabelText(/^Contraseña/), 'inventada-123');
    await user.click(entity('Organizaciones'));
    await user.click(entity('Sedes'));
    await user.click(screen.getByRole('radio', { name: 'Una cola por entidad' }));
    await user.type(screen.getByRole('textbox', { name: /^Cola de Organizaciones/ }), 'wms.organizaciones');
    await user.click(button('Crear conexión'));
    expect(screen.getAllByText('Escribe un nombre válido, sin espacios.')).toHaveLength(1);
    await user.type(screen.getByRole('textbox', { name: /^Cola de Sedes/ }), 'wms.sedes');
    await user.click(button('Crear conexión'));
    expect(screen.getByText(/^amqps:/)).toHaveTextContent('mdm.sede.estado → wms.sedes');
    expect(screen.getByText(/using RabbitMQ\.Client;/)).toBeInTheDocument();
  });

  it('con varias entidades, cada una da su respuesta con sus propios campos', async () => {
    const { user } = await openPage();
    await createConnection(user, async () => {
      await withApi(user)();
      await user.click(screen.getByRole('radio', { name: 'Solo los que elija' }));
      await user.click(within(screen.getByRole('group', { name: 'Campos elegidos de Organizaciones' })).getByRole('checkbox', { name: 'Código' }));
      await user.click(entity('Sedes'));
    });
    await user.click(button('Probar conexión'));
    expect(await screen.findByText('Respuesta de Organizaciones')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Entidad de la respuesta' }), 'Sedes');
    expect(screen.getByText(/"isPrincipal"/)).not.toHaveTextContent('"legalName"');
    expect(screen.getByText('Respuesta de Sedes')).toBeInTheDocument();
    await user.click(button('Volver a mis conexiones'));
    expect(screen.getByText('Organizaciones (1 campo) · Sedes (todos los campos) · todas las organizaciones')).toBeInTheDocument();
  });

  it('sin permiso para gestionarlas solo se consultan', async () => {
    const admin = await openPage();
    await createConnection(admin.user, withApi(admin.user));
    admin.unmount();
    const { user } = await openPage({ role: 'CONSULTOR' });
    expect(screen.getByText(/^Solo puedes consultar las conexiones/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear conexión' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acciones de ERP de finanzas' })).not.toBeInTheDocument();
    await user.click(button('Probar y monitorear ERP de finanzas'));
    expect(screen.queryByRole('button', { name: 'Probar conexión' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simular una consulta' })).not.toBeInTheDocument();
  });

  it('un fallo dice en qué paso ocurrió y no la deja lista; editarla obliga a probar de nuevo', async () => {
    const { user } = await openPage();
    await createConnection(user, withApi(user));
    await user.click(button('Simular un fallo'));
    expect(await screen.findByText(/^MDM respondió 401 \(auth\.unauthenticated\)/)).toBeInTheDocument();
    expect(screen.getByText(/"isSuccess": false/)).toHaveTextContent('"code": "auth.unauthenticated"');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Error que se simula' }), '422 · validation.limit_out_of_range');
    await user.click(button('Simular un fallo'));
    expect(screen.getByText(/"isSuccess": false/)).toHaveTextContent('"property": "limit"');
    expect(within(screen.getByRole('list', { name: 'Monitoreo' })).getByText(/validation\.limit_out_of_range/)).toBeInTheDocument();
    expect(screen.getByText('La prueba falló')).toBeInTheDocument();
    await user.click(button('Volver a probar'));
    await screen.findByText(/^La prueba salió bien/);
    await user.click(button('Volver a mis conexiones'));
    await user.click(button('Acciones de ERP de finanzas'));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    await user.click(button('Guardar cambios'));
    expect(screen.getByText('Sin probar')).toBeInTheDocument();
  });

  it('si MDM no responde, la prueba falla con su motivo', async () => {
    const { user } = await openPage({ decorateGateway: (base) => ({ ...base, listParties: () => Promise.reject(new Error('caído')) }) });
    await createConnection(user, withApi(user));
    await user.click(button('Probar conexión'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('La prueba falló')).toBeInTheDocument();
  });

  it('ofrece todas las entidades de MDM por área, y se encuentran por su nombre o por un campo', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    expect(screen.getByText(`0 de ${String(ENTITIES.length)} entidades elegidas`)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Naves' })).not.toBeInTheDocument();
    await user.click(button(/^Comercio exterior\s*\d+ de/));
    expect(entity('Naves')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Buscar una entidad o un campo' }), 'ubigeo');
    expect(entity('Lugares y ubigeos')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Naves' })).not.toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'mmsi');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await user.click(entity('Naves'));
    expect(screen.getByRole('radio', { name: `Todos los campos (${String(entityFields('vessel').length)})` })).toBeChecked();
    // Los catálogos van completos: sin datos de una organización no hay filtro que elegir.
    expect(screen.queryByText('3. De qué organizaciones')).not.toBeInTheDocument();
  });

  it('se prueban todas a la vez; la que aún no tiene registros se dice y no hace fallar la prueba', async () => {
    const { user } = await openPage();
    await createConnection(user, async () => {
      await withApi(user)();
      for (const area of ['Partes', 'Ubicaciones', 'Comercio exterior', 'Servicios', 'Configuración']) {
        if (area !== 'Partes') await user.click(button(new RegExp(`^${area}\\s*\\d+ de`)));
        await user.click(button(`Elegir todas las entidades de ${area}`));
      }
    });
    await user.click(button('Probar conexión'));
    expect(await screen.findByText(/^La prueba salió bien: .*Todavía sin registros: Correspondencias de códigos\.$/)).toBeInTheDocument();
    const responses = within(screen.getByRole('combobox', { name: 'Entidad de la respuesta' })).getAllByRole('option');
    expect(responses.map((option) => option.textContent)).toEqual(expect.arrayContaining(['Organizaciones', 'Naves', 'Tipos de lugar de llenado']));
  }, 20_000);

  it('elige o quita de una vez las entidades de un área', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.click(button('Elegir todas las entidades de Partes'));
    expect(screen.getByText(`6 de ${String(ENTITIES.length)} entidades elegidas`)).toBeInTheDocument();
    await user.click(button('Quitar todas las entidades de Partes'));
    expect(screen.getByText(`0 de ${String(ENTITIES.length)} entidades elegidas`)).toBeInTheDocument();
  });

  it('el filtro ofrece las organizaciones del tenant', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.click(entity('Organizaciones'));
    await user.click(screen.getByRole('radio', { name: 'Solo algunas' }));
    await user.click(await screen.findByRole('button', { name: /^Elige las organizaciones/, busy: false }));
    expect((await screen.findAllByRole('checkbox')).length).toBeGreaterThan(1);
  });

  it('pausa y elimina', async () => {
    const { user } = await openPage();
    await createConnection(user, withApi(user));
    await user.click(button('Volver a mis conexiones'));
    await user.click(button('Acciones de ERP de finanzas'));
    await user.click(await screen.findByRole('menuitem', { name: 'Pausar' }));
    expect(screen.getByText('Pausada')).toBeInTheDocument();
    await user.click(button('Acciones de ERP de finanzas'));
    await user.click(await screen.findByRole('menuitem', { name: 'Eliminar' }));
    await user.click(within(await screen.findByRole('dialog', { name: '¿Eliminar la conexión?' })).getByRole('button', { name: 'Eliminar' }));
    expect(screen.getByText('Aún no hay conexiones')).toBeInTheDocument();
  });

  it('otro tenant no ve las conexiones del primero', async () => {
    const first = await openPage();
    await createConnection(first.user, withApi(first.user));
    first.unmount();
    await openPage({ tenant: { code: 'OTRO', name: 'Otro S.A.' } });
    expect(screen.getByText('Aún no hay conexiones')).toBeInTheDocument();
  });
});

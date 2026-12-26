import { screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

const next = (user: User) => user.click(button('Continuar'));
const tab = (user: User, name: string) => user.click(screen.getByRole('tab', { name }));

/** Los pasos de una conexión: nombre y forma, datos y, si MDM entrega, dónde. Lo que no se dice queda como viene. */
interface Steps {
  readonly name?: string;
  readonly way?: () => Promise<void>;
  readonly data?: () => Promise<void>;
  readonly delivery?: () => Promise<void>;
}

/** Crea una conexión hasta el final y devuelve la clave que se muestra una vez. */
async function createConnection(user: User, { name = 'ERP de finanzas', way, data, delivery }: Steps): Promise<string> {
  await user.click(button('Crear conexión'));
  await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), name);
  await way?.();
  await next(user);
  await (data?.() ?? user.click(entity('Socios de negocio')));
  await next(user);
  if (delivery !== undefined) {
    await delivery();
    await next(user);
  }
  await user.click(button('Crear conexión'));
  const dialog = await screen.findByRole('dialog', { name: 'Guarda la clave' });
  const secret = within(dialog).getByText(/^(whsec|demo)_/).textContent;
  await user.click(within(dialog).getByRole('button', { name: 'Ya la guardé' }));
  return secret;
}

const withWebhook = (user: User): Steps => ({ delivery: () => user.type(screen.getByRole('textbox', { name: /^Dirección que recibe/ }), 'https://erp.example.com/mdm') });
const chooseBus = (user: User) => user.click(screen.getByRole('radio', { name: /^Bus de eventos/ }));
const withApi = (user: User): Steps => ({ way: () => user.click(screen.getByRole('radio', { name: /^API en línea/ })) });
/** Deja una entidad solo con un campo. */
const onlyField = async (user: User, field: string) => {
  await user.click(button('Ninguno'));
  await user.click(screen.getByRole('checkbox', { name: field }));
};
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Un webhook ya probado, con el monitoreo a la vista. Devuelve su clave. */
async function createReadyWebhook(user: User): Promise<string> {
  const secret = await createConnection(user, withWebhook(user));
  await user.click(button('Probar conexión'));
  await screen.findByText(/^La prueba salió bien/);
  await tab(user, 'Monitoreo');
  return secret;
}
async function simulate(user: User, outcome: string) {
  await user.selectOptions(screen.getByRole('combobox', { name: '¿Qué pasa con el envío?' }), outcome);
  await user.click(button('Simular un cambio'));
}
/** Los filtros del catálogo: el menú de MDM tiene áreas con el mismo nombre. */
const showArea = (user: User, area: string) => user.click(within(screen.getByRole('group', { name: 'Mostrar' })).getByRole('button', { name: area }));
const preview = () => within(screen.getByRole('complementary', { name: 'Vista previa' }));

describe('Conexiones (prototipo de Studio)', () => {
  it('avisa de lo que es simulado y dice qué cambios actualizan una proyección', async () => {
    const { user } = await openPage();
    expect(screen.getByText(/las credenciales y el envío a tu sistema son simulados/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Qué actualiza una proyección' }));
    expect(screen.getByText('mdm.business-partner.state')).toBeInTheDocument();
    expect(screen.getByText('mdm.vessel.state')).toBeInTheDocument();
    expect(screen.getByText(/MDM aún no publica estos cambios/)).toBeInTheDocument();
  });

  it('no deja seguir con un paso incompleto y dice qué falta; el repaso no se guarda con algo pendiente', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await next(user);
    expect(screen.getByText('Escribe un nombre de hasta 80 caracteres.')).toBeInTheDocument();
    await user.click(button(/^2.*Datos/));
    await next(user);
    expect(screen.getByText('Elige al menos una entidad.')).toBeInTheDocument();
    await user.click(entity('Sedes'));
    await user.click(button('Ninguno'));
    expect(screen.getByText('Elige al menos un campo.')).toBeInTheDocument();
    await user.click(button(/Revisión/));
    await user.click(button('Crear conexión'));
    // Abre el primer paso por corregir, con su error a la vista.
    expect(screen.getByRole('heading', { name: '¿Cómo se conecta tu sistema?' })).toBeInTheDocument();
    expect(screen.getByText('Escribe un nombre de hasta 80 caracteres.')).toBeInTheDocument();
    await user.click(button(/Entrega/));
    expect(screen.getByText('Escribe una dirección pública que empiece por https://.')).toBeInTheDocument();
    expect(window.localStorage.getItem(connectionsKey('ORG'))).toBeNull();
  });

  it('por webhook, con todos los campos: se crea sin probar, se prueba con datos de MDM y queda lista', async () => {
    const { user } = await openPage();
    const secret = await createConnection(user, withWebhook(user));
    expect(secret).toMatch(/^whsec_/);
    expect(screen.getByText('Sin probar')).toBeInTheDocument();
    await tab(user, 'Monitoreo');
    expect(button('Simular un cambio')).toBeDisabled();
    await tab(user, 'Probar');
    await user.click(button('Probar conexión'));
    expect(await screen.findByText(/^La prueba salió bien: 3 registros/)).toBeInTheDocument();
    expect(screen.getByText(/"type": "mdm.business-partner.state"/)).toHaveTextContent('"legalName"');
    expect(screen.getByText('Lista para consumir')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Avance de la conexión' })).not.toBeInTheDocument();
    await tab(user, 'Monitoreo');
    await user.click(button('Simular un cambio'));
    const monitor = within(screen.getByRole('list', { name: 'Monitoreo' }));
    expect([monitor.getAllByText('Prueba').length, monitor.getAllByText('Consumo simulado').length]).toEqual([1, 1]);
    expect(monitor.getByText('1 intento')).toBeInTheDocument();
    const stored = window.localStorage.getItem(connectionsKey('ORG')) ?? '';
    expect(stored).toContain('ERP de finanzas');
    expect(stored).not.toContain(secret);
    expect(stored).not.toContain('legalName');
  });

  it('la API en línea devuelve solo los campos elegidos', async () => {
    const { user } = await openPage();
    await createConnection(user, {
      ...withApi(user),
      data: async () => {
        await user.click(entity('Socios de negocio'));
        await onlyField(user, 'Código');
      },
    });
    expect(screen.getByText(/parties\?fields=code/)).toBeInTheDocument();
    await user.click(button('Probar conexión'));
    const response = await screen.findByText(/"nextCursor": null/);
    expect(response).toHaveTextContent('"isSuccess": true, "code": "ok"');
    expect(response).not.toHaveTextContent('"legalName"');
  });

  it('la vista previa enseña el mensaje, el esquema y la tabla con lo elegido, y cambia al quitar un campo', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'ERP');
    await next(user);
    expect(screen.getByText(/^Elige una entidad para ver aquí el mensaje/)).toBeInTheDocument();
    await user.click(entity('Socios de negocio'));
    expect(await preview().findByText(/"type": "mdm.business-partner.state"/)).toHaveTextContent('"legalName"');
    await onlyField(user, 'Código');
    expect(preview().getByText(/"type": "mdm.business-partner.state"/)).not.toHaveTextContent('"legalName"');
    expect(preview().getByText('1 + 2 fijos')).toBeInTheDocument();
    await user.click(preview().getByRole('tab', { name: 'Esquema' }));
    expect(preview().getByText(/json-schema\.org/)).toHaveTextContent('"format": "uuid"');
    await user.click(preview().getByRole('tab', { name: 'Tabla SQL' }));
    expect(preview().getByText(/^create table/)).toHaveTextContent('"ParentBusinessPartnerMdmId" uuid not null');
    await user.selectOptions(preview().getByRole('combobox', { name: 'Motor de base de datos' }), 'SQL Server');
    expect(preview().getByText(/^if object_id/)).toHaveTextContent('[ParentBusinessPartnerMdmId] uniqueidentifier not null');
    expect(window.localStorage.getItem(connectionsKey('ORG'))).toBeNull();
  });

  it('con la API en línea no hay entrega ni tablas que configurar', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    expect(button(/Entrega/)).toBeInTheDocument();
    await withApi(user).way?.();
    expect(screen.queryByRole('button', { name: /Entrega/ })).not.toBeInTheDocument();
    await user.click(button(/Datos/));
    await user.click(entity('Socios de negocio'));
    expect(preview().queryByRole('tab', { name: 'Tabla SQL' })).not.toBeInTheDocument();
    expect(await preview().findByText('GET /parties')).toBeInTheDocument();
  });

  it('crea las tablas en la base que indique el tenant (simulado) sin guardar la contraseña; si cambia el dataset, lo avisa', async () => {
    const { user } = await openPage();
    await createConnection(user, withWebhook(user));
    await tab(user, 'Tablas');
    await user.click(button('Crear tablas'));
    expect(screen.getByText(/^Escribe un servidor público con su puerto/)).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: /^Motor de base de datos/ }), 'SQL Server');
    await user.type(screen.getByRole('textbox', { name: /^Servidor/ }), 'db.example.com:1433');
    await user.type(screen.getByRole('textbox', { name: /^Base de datos/ }), 'erp');
    await user.type(screen.getByRole('textbox', { name: /^Usuario para MDM/ }), 'mdm');
    await user.type(screen.getByLabelText(/^Contraseña/), 'inventada-123');
    await user.click(button('Crear tablas'));
    expect(screen.getByText(/^1 tabla creada en db\.example\.com:1433\/erp \(mdm\)/)).toBeInTheDocument();
    const stored = window.localStorage.getItem(connectionsKey('ORG')) ?? '';
    expect(stored).toContain('db.example.com:1433');
    expect(stored).not.toContain('inventada-123');
    await user.click(button('Editar'));
    await user.click(button(/Datos/));
    await user.click(entity('Socios de negocio'));
    await showArea(user, 'Socio de negocio');
    await user.click(entity('Sedes'));
    await user.click(button(/Revisión/));
    await user.click(button('Guardar cambios'));
    await tab(user, 'Tablas');
    expect(screen.getByText(/^El dataset cambió después de crear las tablas/)).toBeInTheDocument();
  });

  it('o da el SQL del motor elegido para crearlas a mano, y con qué guardar y retirar un cambio', async () => {
    const { user } = await openPage();
    await createConnection(user, withWebhook(user));
    await tab(user, 'Tablas');
    await user.click(screen.getByRole('radio', { name: /^Tú, con el SQL/ }));
    expect(screen.queryByRole('button', { name: 'Crear tablas' })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /^ParentBusinessPartnerMdmId uuid id/ })).toBeInTheDocument();
    await tab(user, 'Crear');
    expect(screen.getByText(/^create schema/)).toHaveTextContent('create table if not exists "mdm"."BusinessPartnerProjection"');
    await user.click(button('Copiar'));
    expect(await navigator.clipboard.readText()).toContain('"ParentBusinessPartnerMdmId" uuid not null');
    await tab(user, 'Guardar un cambio');
    expect(screen.getByText(/^insert into/)).toHaveTextContent('where target."SourceVersion" < excluded."SourceVersion"');
    await tab(user, 'Retirar');
    expect(screen.getByText(/^update "mdm"/)).toHaveTextContent('"RemovedAt"');
    // Con un esquema que no vale no se da un SQL que no serviría.
    await user.type(screen.getByRole('textbox', { name: /^Esquema/ }), '; drop');
    expect(screen.queryByText(/^update/)).not.toBeInTheDocument();
  });

  it('enseña cómo usarla en cada lenguaje, sin la clave', async () => {
    const { user } = await openPage();
    const secret = await createConnection(user, withApi(user));
    await tab(user, 'Código');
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
    await chooseBus(user);
    await user.click(screen.getByRole('radio', { name: /^Tu Kafka/ }));
    await next(user);
    await user.click(entity('Socios de negocio'));
    await next(user);
    await next(user);
    expect(screen.getByText(/^Escribe un servidor público con su puerto/)).toBeInTheDocument();
    expect(screen.getByText('Escribe la contraseña de este usuario.')).toBeInTheDocument();
    expect(screen.getByText('Escribe un nombre válido, sin espacios.')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /^Servidores de tu Kafka/ }), 'kafka.example.com:9093');
    await user.type(screen.getByRole('textbox', { name: /^Usuario para MDM/ }), 'mdm-escritor');
    await user.type(screen.getByLabelText(/^Contraseña/), 'inventada-123');
    await user.type(screen.getByRole('textbox', { name: /^Topic/ }), 'erp.mdm');
    await next(user);
    await user.click(button('Crear conexión'));
    expect(screen.queryByRole('dialog', { name: 'Guarda la clave' })).not.toBeInTheDocument();
    expect(screen.getByText(/^bootstrap\.servers/)).toHaveTextContent('mdm.business-partner.state → erp.mdm');
    await user.click(button('Simular un fallo'));
    expect(await screen.findByText(/^No se pudo dejar el mensaje en erp\.mdm/)).toBeInTheDocument();
    await user.click(button('Volver a probar'));
    expect(await screen.findByText(/"type": "mdm.business-partner.state"/)).toBeInTheDocument();
    expect(screen.getByText(/^Mensaje de prueba dejado en su destino/)).toBeInTheDocument();
    await tab(user, 'Código');
    expect(screen.queryByRole('tab', { name: 'cURL' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(connectionsKey('ORG'))).not.toContain('inventada-123');
    await user.click(button('Volver a mis conexiones'));
    expect(screen.getByText('Entrega en erp.mdm (kafka.example.com:9093)')).toBeInTheDocument();
    await user.click(button('Acciones de ERP de finanzas'));
    expect(screen.queryByRole('menuitem', { name: 'Cambiar clave' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    await user.click(button(/Entrega/));
    // Con el mismo servidor vale la contraseña que había; con otro, hay que escribirla.
    expect(screen.getByText('Déjala vacía para mantener la actual.')).toBeInTheDocument();
    const servers = screen.getByRole('textbox', { name: /^Servidores de tu Kafka/ });
    await user.clear(servers);
    await user.type(servers, 'otro.example.com:9093');
    await next(user);
    expect(screen.getByText('Escribe la contraseña de este usuario.')).toBeInTheDocument();
  });

  it('en su RabbitMQ, una cola por entidad: solo se marca la que falta, y puede usar los nombres sugeridos', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'WMS');
    await chooseBus(user);
    await user.click(screen.getByRole('radio', { name: /^Tu RabbitMQ/ }));
    await next(user);
    await user.click(entity('Socios de negocio'));
    await user.click(entity('Sedes'));
    await next(user);
    await user.type(screen.getByRole('textbox', { name: /^Servidor de tu RabbitMQ/ }), 'rabbit.example.com:5671');
    expect(screen.getByRole('textbox', { name: /^Virtual host/ })).toHaveValue('/');
    await user.type(screen.getByRole('textbox', { name: /^Usuario para MDM/ }), 'mdm');
    await user.type(screen.getByLabelText(/^Contraseña/), 'inventada-123');
    await user.click(screen.getByRole('radio', { name: 'Una cola por entidad' }));
    await user.type(screen.getByRole('textbox', { name: /^Cola de Socios de negocio/ }), 'wms.organizations');
    await next(user);
    expect(screen.getAllByText('Escribe un nombre válido, sin espacios.')).toHaveLength(1);
    await user.click(button('Usar nombres sugeridos'));
    expect(screen.getByRole('textbox', { name: /^Cola de Sedes/ })).toHaveValue('mdm.site.state');
    await user.clear(screen.getByRole('textbox', { name: /^Cola de Sedes/ }));
    await user.type(screen.getByRole('textbox', { name: /^Cola de Sedes/ }), 'wms.sites');
    await next(user);
    await user.click(button('Crear conexión'));
    expect(screen.getByText(/^amqps:/)).toHaveTextContent('mdm.site.state → wms.sites');
    await tab(user, 'Código');
    expect(screen.getByText(/using RabbitMQ\.Client;/)).toBeInTheDocument();
  });

  it('con varias entidades, cada una da su respuesta con sus propios campos', async () => {
    const { user } = await openPage();
    await createConnection(user, {
      ...withApi(user),
      data: async () => {
        await user.click(entity('Socios de negocio'));
        await onlyField(user, 'Código');
        await user.click(entity('Sedes'));
      },
    });
    await user.click(button('Probar conexión'));
    expect(await screen.findByText('Respuesta de Socios de negocio')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Entidad de la respuesta' }), 'Sedes');
    expect(screen.getByText(/"isPrincipal"/)).not.toHaveTextContent('"legalName"');
    expect(screen.getByText('Respuesta de Sedes')).toBeInTheDocument();
    await user.click(button('Volver a mis conexiones'));
    expect(screen.getByText('Socios de negocio (1 campo) · Sedes (todos los campos) · todos los socios de negocio')).toBeInTheDocument();
  });

  it('sin permiso para gestionarlas solo se consultan', async () => {
    const admin = await openPage();
    await createConnection(admin.user, withApi(admin.user));
    admin.unmount();
    const { user } = await openPage({ role: 'CONSULTOR' });
    expect(screen.getByText(/^Solo puedes consultar las conexiones/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear conexión' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acciones de ERP de finanzas' })).not.toBeInTheDocument();
    await user.click(button('Abrir ERP de finanzas'));
    expect(screen.queryByRole('button', { name: 'Probar conexión' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    await tab(user, 'Datos');
    for (const field of screen.getAllByRole('checkbox')) expect(field).toBeDisabled();
    await tab(user, 'Monitoreo');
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
    expect(screen.getByText('La prueba falló')).toBeInTheDocument();
    await tab(user, 'Monitoreo');
    expect(within(screen.getByRole('list', { name: 'Monitoreo' })).getByText(/validation\.limit_out_of_range/)).toBeInTheDocument();
    await tab(user, 'Probar');
    await user.click(button('Volver a probar'));
    await screen.findByText(/^La prueba salió bien/);
    await user.click(button('Volver a mis conexiones'));
    await user.click(button('Acciones de ERP de finanzas'));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    await user.click(button(/Revisión/));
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
    await user.click(button(/Datos/));
    expect(screen.getByText(`0 de ${String(ENTITIES.length)} entidades elegidas`)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Naves' })).not.toBeInTheDocument();
    await showArea(user, 'Comercio exterior');
    expect(entity('Naves')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Buscar una entidad o un campo' }), 'ubigeo');
    expect(entity('Lugares y ubigeos')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Naves' })).not.toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'mmsi');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await user.click(entity('Naves'));
    const total = String(entityFields('vessel').length);
    expect(button(`Todos (${total})`)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(`${total} de ${total} campos`)).toBeInTheDocument();
    // Los catálogos van completos: sin datos de una organización no hay filtro que elegir.
    expect(screen.queryByRole('heading', { name: '¿De qué socios de negocio?' })).not.toBeInTheDocument();
  });

  it('se prueban todas a la vez; la que aún no tiene registros se dice y no hace fallar la prueba', async () => {
    const { user } = await openPage();
    await createConnection(user, {
      ...withApi(user),
      data: async () => {
        for (const area of ['Socio de negocio', 'Ubicaciones', 'Comercio exterior', 'Servicios', 'Catálogos']) {
          await showArea(user, area);
          await user.click(button(`Elegir todas las entidades de ${area}`));
        }
      },
    });
    await user.click(button('Probar conexión'));
    expect(await screen.findByText(/^La prueba salió bien: .*Todavía sin registros: Correspondencias de códigos\.$/)).toBeInTheDocument();
    const responses = within(screen.getByRole('combobox', { name: 'Entidad de la respuesta' })).getAllByRole('option');
    expect(responses.map((option) => option.textContent)).toEqual(expect.arrayContaining(['Socios de negocio', 'Naves', 'Tipos de lugar de llenado']));
  }, 20_000);

  it('elige o quita de una vez las entidades de un área', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.click(button(/Datos/));
    await user.click(button('Elegir todas las entidades de Socio de negocio'));
    expect(screen.getByText(`6 de ${String(ENTITIES.length)} entidades elegidas`)).toBeInTheDocument();
    await user.click(button('Quitar todas las entidades de Socio de negocio'));
    expect(screen.getByText(`0 de ${String(ENTITIES.length)} entidades elegidas`)).toBeInTheDocument();
  });

  it('el filtro ofrece los socios de negocio del tenant', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    await user.click(button(/Datos/));
    await user.click(entity('Socios de negocio'));
    await user.click(screen.getByRole('radio', { name: 'Solo algunos' }));
    await user.click(await screen.findByRole('button', { name: /^Elige los socios de negocio/, busy: false }));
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

  describe('con el borde de demostración encendido', () => {
    const published: string[] = [];
    let calls: readonly object[] = [];
    beforeEach(() => {
      published.length = 0;
      calls = [];
      vi.stubEnv('VITE_MDM_DEMO_EDGE', 'http://127.0.0.1:4340');
      vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
        if (url.endsWith('/demo/connections')) published.push(init?.body as string);
        return Promise.resolve(Response.json(url.includes('/demo/calls') ? { calls } : { withoutKey: [] }));
      });
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    it('publica la conexión con la huella de su clave, nunca la clave, y muestra lo que consulta el sistema', async () => {
      const { user } = await openPage();
      const secret = await createConnection(user, withApi(user));
      await user.click(button('Probar conexión'));
      await screen.findByText(/^La prueba salió bien/);
      await tab(user, 'Código');
      expect(await screen.findByText('Puedes usarla ahora desde un sistema de esta máquina')).toBeInTheDocument();
      expect(screen.getByText(/^MDM_URL=http:\/\/127\.0\.0\.1:4340\s+MDM_CLIENT_ID=con_/)).toBeInTheDocument();
      expect(published.join()).toMatch(/"key":\{"id":"con_[^"]+","hash":"[0-9a-f]{64}"\}/);
      expect(published.join()).not.toContain(secret);

      const id = /"key":\{"id":"(con_[^"]+)"/.exec(published.join())?.[1];
      calls = [{ id: 'msg_1', connectionId: id, at: '2099-01-01T00:00:00.000Z', kind: 'use', real: true, ok: true, code: 'ok', records: 21, milliseconds: 4 }];
      await tab(user, 'Monitoreo');
      expect(await screen.findByText('Consulta de tu sistema', undefined, { timeout: 5000 })).toBeInTheDocument();
    });
  });

  it('el webhook se elige al mismo nivel que el bus y la API, y dice qué pasa si el sistema no responde', async () => {
    const { user } = await openPage();
    await user.click(button('Crear conexión'));
    const ways = within(screen.getByRole('group', { name: 'Conexión' })).getAllByRole('radio');
    expect(ways).toHaveLength(3);
    expect(screen.getByRole('radio', { name: /^Webhook/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /^Consulta de cambios/ })).not.toBeInTheDocument();
    await chooseBus(user);
    expect(screen.getByRole('radio', { name: /^Consulta de cambios/ })).toBeChecked();
    expect(screen.queryByRole('button', { name: /Entrega/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /^Webhook/ }));
    await user.click(button(/Entrega/));
    expect(screen.getByText('MDM espera 15 segundos y, si no respondes, reintenta durante 24 horas, cada vez más espaciado.')).toBeInTheDocument();
  });

  it('un cambio que no llega en 24 horas queda sin entregar, con sus intentos, y se reenvía', async () => {
    const { user } = await openPage();
    await createReadyWebhook(user);
    await simulate(user, 'Falla y llega en un reintento');
    expect(screen.getByText('3 intentos')).toBeInTheDocument();
    expect(screen.queryByText(/sin entregar$/)).not.toBeInTheDocument();
    await simulate(user, 'Tu sistema lo rechaza (400)');
    expect(screen.getByText('Tu sistema lo rechazó: no se reintentó.')).toBeInTheDocument();
    await simulate(user, 'No llega en 24 horas');
    expect(screen.getByText('2 cambios sin entregar')).toBeInTheDocument();
    expect(screen.getByText('8 intentos')).toBeInTheDocument();
    const [latest] = screen.getAllByRole('button', { name: 'Reenviar mdm.business-partner.state' });
    if (latest !== undefined) await user.click(latest);
    expect(screen.getByText('9 intentos')).toBeInTheDocument();
    await user.click(button('Reenviar todos'));
    expect(screen.queryByText(/cambios? sin entregar$/)).not.toBeInTheDocument();
    expect(screen.queryByText('Sin entregar')).not.toBeInTheDocument();
  });

  it('tras 5 días fallando se pausa sola y lo avisa; al reanudarla se reenvía lo pendiente', async () => {
    const { user } = await openPage();
    await createReadyWebhook(user);
    await simulate(user, 'Falla 5 días seguidos');
    expect(screen.getByRole('alert')).toHaveTextContent('MDM pausó esta conexión');
    expect(screen.getByText('Reanuda la conexión para reenviarlos.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reenviar todos' })).not.toBeInTheDocument();
    await user.click(button('Volver a mis conexiones'));
    expect(screen.getByText('Pausada por MDM: 5 días sin entregar')).toBeInTheDocument();
    await user.click(button('Abrir ERP de finanzas'));
    await user.click(button('Reanudar'));
    expect(screen.queryByText('MDM pausó esta conexión')).not.toBeInTheDocument();
    expect(screen.getByText('Lista para consumir')).toBeInTheDocument();
    await tab(user, 'Monitoreo');
    expect(screen.getByText('5 cambios sin entregar')).toBeInTheDocument();
    // Un fallo más no la vuelve a pausar: los días empiezan de cero al reanudarla.
    await simulate(user, 'No llega en 24 horas');
    expect(screen.queryByText('MDM pausó esta conexión')).not.toBeInTheDocument();
    await user.click(button('Reenviar todos'));
    expect(screen.queryByText(/cambios? sin entregar$/)).not.toBeInTheDocument();
  });

  it('al cambiar la clave del webhook valen las dos sin volver a probar, y la anterior se puede anular ya', async () => {
    const { user } = await openPage();
    const first = await createReadyWebhook(user);
    await user.click(button('Volver a mis conexiones'));
    await user.click(button('Acciones de ERP de finanzas'));
    await user.click(await screen.findByRole('menuitem', { name: 'Cambiar clave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Guarda la clave' });
    expect(within(dialog).getByText(/^La clave anterior seguirá valiendo 24 horas/)).toBeInTheDocument();
    const second = within(dialog).getByText(/^whsec_/).textContent;
    expect(second).not.toBe(first);
    await user.click(within(dialog).getByRole('button', { name: 'Ya la guardé' }));
    expect(screen.getByText('Lista para consumir')).toBeInTheDocument();
    await user.click(button('Abrir ERP de finanzas'));
    expect(screen.getByText(new RegExp(`^La clave anterior \\(terminada en ${escaped(first.slice(-4))}\\)`))).toBeInTheDocument();
    expect(screen.getByText(/webhook-signature: v1,… v1,…/)).toBeInTheDocument();
    const stored = window.localStorage.getItem(connectionsKey('ORG')) ?? '';
    for (const secret of [first, second]) expect(stored).not.toContain(secret);
    await user.click(button('Anular la anterior ya'));
    expect(screen.queryByText('Hay dos claves válidas')).not.toBeInTheDocument();
    expect(screen.queryByText(/v1,… v1,…/)).not.toBeInTheDocument();
  });

  it('cambiar la clave de la API sí obliga a probar de nuevo', async () => {
    const { user } = await openPage();
    await createConnection(user, withApi(user));
    await user.click(button('Probar conexión'));
    await screen.findByText(/^La prueba salió bien/);
    await user.click(button('Volver a mis conexiones'));
    await user.click(button('Acciones de ERP de finanzas'));
    await user.click(await screen.findByRole('menuitem', { name: 'Cambiar clave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Guarda la clave' });
    expect(within(dialog).queryByText(/seguirá valiendo/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ya la guardé' }));
    expect(screen.getByText('Sin probar')).toBeInTheDocument();
  });

  it('otro tenant no ve las conexiones del primero', async () => {
    const first = await openPage();
    await createConnection(first.user, withApi(first.user));
    first.unmount();
    await openPage({ tenant: { code: 'OTRO', name: 'Otro S.A.' } });
    expect(screen.getByText('Aún no hay conexiones')).toBeInTheDocument();
  });
});

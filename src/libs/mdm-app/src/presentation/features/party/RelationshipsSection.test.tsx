import { MdmProblemError, type MdmGateway, type StartRelationshipRequest } from '@mdm/contracts';
import { MdmMockStore, ORG_PARTY_ID } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { clearPartyTabs, forbiddenError, grantRole, openPartySection, partyIdOf, PARTY_PAGE_PRELOAD_TIMEOUT, preloadPartyPage, type OpenPartyOptions } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});
beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT);

const openRelationships = (code: string, options: Omit<OpenPartyOptions, 'section'> = {}) => openPartySection(code, { ...options, section: 'relationships' });

type User = Awaited<ReturnType<typeof openRelationships>>['user'];

const NAVIERA = 'NAVIERA-PACIFICO · NAVIERA DEL PACÍFICO S.A.C.';
const CARGA_SUR = 'CARGA-SUR · CARGA SUR E.I.R.L.';

async function relationshipsTable(code: string) {
  return screen.findByRole('table', { name: `Relaciones de ${code}` });
}

async function rowWith(code: string, text: string): Promise<HTMLElement> {
  const table = await relationshipsTable(code);
  let row: HTMLElement | undefined;
  await waitFor(() => {
    row = within(table)
      .getAllByRole('row')
      .find((item) => within(item).queryByText(text) !== null);
    expect(row).toBeDefined();
  });
  if (row === undefined) throw new Error(`Sin fila con ${text}`);
  return row;
}

const BASE = { title: 'Prueba', detail: null, instance: 'prueba-rel', errors: {} } as const;
const overlapError = () => new MdmProblemError({ ...BASE, status: 409, code: 'party_relationship.overlap' }, 'prueba-rel');
const selfReferenceError = () => new MdmProblemError({ ...BASE, status: 422, code: 'party_relationship.self_reference' }, 'prueba-rel');

async function openNew(user: User) {
  await user.click(screen.getByRole('button', { name: 'Nueva relación' }));
  const dialog = await screen.findByRole('dialog', { name: 'Nueva relación' });
  await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' })).toHaveFocus());
  return dialog;
}

/** Elige la otra organización con el teclado: escribe, baja a la primera opción y la elige con `Enter`. */
async function pickParty(user: User, dialog: HTMLElement, text: string, option: string) {
  const field = within(dialog).getByRole('combobox', { name: 'Otro socio de negocio (obligatorio)' });
  await user.click(field);
  await user.keyboard(text);
  await within(dialog).findByRole('option', { name: option });
  await user.keyboard('{ArrowDown}');
  const active = field.getAttribute('aria-activedescendant');
  expect(active).not.toBeNull();
  const chosen = document.getElementById(active ?? '');
  expect(chosen).toHaveTextContent(option);
  await user.keyboard('{Enter}');
  expect(field).toHaveValue(option);
  expect(field).toHaveAttribute('aria-expanded', 'false');
}

describe('Relaciones: lista (US-MDM-011, UX-MDM-001 §5.4)', () => {
  it('en los dos extremos, con el sentido en texto, el otro socio de negocio enlazada y «Solo vigentes» encendido', async () => {
    const { user } = await openRelationships('ORG', { role: 'CONSULTOR' });
    expect(screen.getByRole('heading', { level: 2, name: 'Relaciones de ORG' })).toBeInTheDocument();
    const current = await rowWith('ORG', 'Agente de');
    expect(await within(current).findByRole('link', { name: NAVIERA })).toHaveAttribute('href', expect.stringMatching(/^\/mdm\/business-partners\/b0000000-/));
    expect(within(current).getByText('Agente de')).toBeInTheDocument();
    expect(within(current).getByText('Vigente')).toBeInTheDocument();
    // O12: «Sentido» se fusionó con «Tipo»: una sola columna («Agente de»).
    const table = await relationshipsTable('ORG');
    expect(within(table).getByRole('columnheader', { name: 'Tipo' })).toBeInTheDocument();
    expect(within(table).queryByRole('columnheader', { name: 'Sentido' })).not.toBeInTheDocument();
    expect(within(await relationshipsTable('ORG')).queryByText('Terminada')).not.toBeInTheDocument();
    // El consultor solo lee.
    expect(screen.queryByRole('button', { name: 'Nueva relación' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones de la relación/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Solo vigentes' }));
    const ended = await rowWith('ORG', 'Representada de');
    expect(await within(ended).findByRole('link', { name: CARGA_SUR })).toBeInTheDocument();
    expect(within(ended).getByText('Terminada')).toBeInTheDocument();
    expect(within(ended).getByText('30/06/2025')).toBeInTheDocument();
  });

  it('sin relaciones vigentes: estado vacío de §6.4; en compact, tarjetas', async () => {
    const store = new MdmMockStore();
    clearPartyTabs(store, 'ACME');
    await openRelationships('ACME', { store, width: WIDTHS.compact });
    expect(await screen.findByText('No hay relaciones vigentes con otros socios de negocio.')).toBeInTheDocument();
    // La acción primaria sigue a la vista, al inicio.
    expect(screen.getByRole('button', { name: 'Nueva relación' })).toBeInTheDocument();
  });

  it('el código y el nombre del otro socio de negocio vienen en la lectura de relaciones: ninguna lectura por relación (G-566)', async () => {
    const getParty = vi.fn();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { getParty: (...args) => (getParty(), base.getParty(...args)) });
    await openRelationships('ORG', { decorateGateway });
    const row = await rowWith('ORG', 'Agente de');
    expect(within(row).getByRole('link', { name: NAVIERA })).toBeInTheDocument();
    // La ficha ya carga a ORG (una lectura); resolver a cada otra organización sumaría una más por relación.
    expect(getParty).toHaveBeenCalledTimes(1);
  });

  it('un error al leer se queda en la sección, con «Reintentar»', async () => {
    let fail = true;
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, { listRelationships: (...args) => (fail ? Promise.reject(new Error('caída')) : base.listRelationships(...args)) });
    const { user } = await openRelationships('ORG', { decorateGateway });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('las relaciones');
    expect(screen.getByRole('heading', { level: 1, name: 'ORG' })).toBeInTheDocument();
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    expect(await rowWith('ORG', 'Agente de')).toBeInTheDocument();
  });

  it('archivada: solo lectura, sin «Nueva relación» ni menús (INV-PTY-11)', async () => {
    await openRelationships('IMPORTADORA-ORIENTE', { role: 'RESPONSABLE_MDM' });
    expect(await screen.findByText('No hay relaciones vigentes con otros socios de negocio.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nueva relación' })).not.toBeInTheDocument();
  });
});

describe('D-MDM-06 Nueva relación (US-MDM-011)', () => {
  it('registra con tipo, sentido y el otro socio de negocio elegido con el buscador; snackbar y fila nueva', async () => {
    const started = vi.fn<(request: StartRelationshipRequest) => void>();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        startRelationship: (request) => {
          started(request);
          return base.startRelationship(request);
        },
      });
    const store = new MdmMockStore();
    // G-790: «Matriz de» exige INTERNAL_COMPANY en los dos extremos; ACME lo recibe para poder elegirla.
    grantRole(store, 'ACME', 'INTERNAL_COMPANY');
    const { user } = await openRelationships('ORG', { decorateGateway, store });
    const dialog = await openNew(user);
    expect(within(dialog).getByText('Elige primero el tipo de relación.')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Matriz de');
    const sides = within(dialog).getByRole('group', { name: 'Sentido' });
    expect(within(sides).getByRole('radio', { name: 'ORG es matriz del otro socio de negocio' })).toBeChecked();
    await user.click(within(sides).getByRole('radio', { name: 'ORG es filial del otro socio de negocio' }));
    await pickParty(user, dialog, 'acme', 'ACME · ACME PERÚ S.A.C.');
    expect(within(dialog).getByText('ORG es filial de ACME · ACME PERÚ S.A.C.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));

    expect(await screen.findByText('Relación registrada.')).toBeInTheDocument();
    expect(started).toHaveBeenCalledWith(expect.objectContaining({ fromPartyId: partyIdOf(store, 'ACME'), toPartyId: ORG_PARTY_ID, kindCode: 'PARENT_OF', validTo: null }));
    const row = await rowWith('ORG', 'Filial de');
    expect(await within(row).findByRole('link', { name: 'ACME · ACME PERÚ S.A.C.' })).toBeInTheDocument();
    // La relación es su propio agregado: la versión de ORG no cambia (API-MDM-002 §2.1).
    expect(store.parties.get(ORG_PARTY_ID)?.version).toBe(7);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nueva relación' })).toHaveFocus());
  });

  it('sin tipo ni socio de negocio: resumen de errores y nada se envía; la propia socio de negocio no se ofrece', async () => {
    const started = vi.fn();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { startRelationship: (request) => (started(), base.startRelationship(request)) });
    const { user } = await openRelationships('ORG', { decorateGateway });
    const dialog = await openNew(user);
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    expect(await within(dialog).findByRole('link', { name: 'Elige el tipo de relación.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Elige el otro socio de negocio.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Otro socio de negocio (obligatorio)' })).toHaveAttribute('aria-invalid', 'true');
    expect(started).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('combobox', { name: 'Otro socio de negocio (obligatorio)' }));
    // «org s.a.» solo es ORG S.A. (ORG TRANSPORTES S.A.C. no lo contiene): la propia no se ofrece.
    await user.keyboard('org s.a.');
    expect(await within(dialog).findByText('Ningún socio de negocio coincide. Solo se pueden elegir socios de negocio activos o suspendidos.', { selector: '[role="status"]' })).toBeInTheDocument();
  });

  it('solape con una relación cargada del mismo tipo y sentido: aviso en vivo y error en la vigencia, sin enviar', async () => {
    const started = vi.fn();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { startRelationship: (request) => (started(), base.startRelationship(request)) });
    const { user } = await openRelationships('ORG', { decorateGateway });
    const dialog = await openNew(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Agente de');
    await pickParty(user, dialog, 'naviera', NAVIERA);
    expect(await within(dialog).findByText('Ya hay una relación de este tipo y sentido con ese socio de negocio en fechas que se cruzan.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    expect(
      await within(dialog).findByRole('link', { name: 'Ya existe una relación «Agente de» entre estos socios de negocio en esas fechas. Cambia las fechas o termina la relación existente.' }),
    ).toBeInTheDocument();
    expect(started).not.toHaveBeenCalled();
  });

  it('409 party_relationship.overlap y 422 self_reference del servidor van en su campo', async () => {
    let next: MdmProblemError = overlapError();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { startRelationship: () => Promise.reject(next) });
    const store = new MdmMockStore();
    grantRole(store, 'ACME', 'INTERNAL_COMPANY');
    const { user } = await openRelationships('ORG', { decorateGateway, store });
    const dialog = await openNew(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Matriz de');
    await pickParty(user, dialog, 'acme', 'ACME · ACME PERÚ S.A.C.');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    expect(await within(dialog).findByRole('link', { name: /^Ya existe una relación «Matriz de» entre estos socios de negocio/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Hasta (opcional)' })).toHaveAttribute('aria-invalid', 'true');

    next = selfReferenceError();
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    expect(await within(dialog).findByRole('link', { name: 'Un socio de negocio no puede relacionarse consigo mismo. Elige otro socio de negocio.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Otro socio de negocio (obligatorio)' })).toHaveAttribute('aria-invalid', 'true');
  });

  it('403 del servidor: el formulario no se cierra y explica que no hay permiso', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { startRelationship: () => Promise.reject(forbiddenError()) });
    const store = new MdmMockStore();
    grantRole(store, 'ACME', 'INTERNAL_COMPANY');
    const { user } = await openRelationships('ORG', { decorateGateway, store });
    const dialog = await openNew(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Matriz de');
    await pickParty(user, dialog, 'acme', 'ACME · ACME PERÚ S.A.C.');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No tienes permiso para esta acción.');
    expect(screen.getByRole('dialog', { name: 'Nueva relación' })).toBeInTheDocument();
  });
});

const roleRuleError = (code: 'party_relationship.role_required' | 'party_relationship.role_not_current', end: 'from' | 'to', requiredRoleTypeCodes: readonly string[]) =>
  new MdmProblemError(
    { ...BASE, status: 422, code, roleRule: { end, partyId: 'b0000000-0000-4000-8000-000000000099', kindCode: 'PARENT_OF', requiredRoleTypeCodes } },
    'prueba-rel',
  );

const AGENT_ROLES = 'Agente de aduanas, Agente de carga internacional o Agente marítimo';

describe('D-MDM-06 roles de los extremos (G-790)', () => {
  it('el selector filtra por los roles que el tipo exige al otro socio de negocio y lo explica', async () => {
    const { user } = await openRelationships('ORG');
    const dialog = await openNew(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Agente de');
    // ORG es el agente: la otra organización (representada) puede ser cualquiera y la ayuda es la de siempre.
    expect(within(dialog).getByText('Busca por código, razón social, nombre comercial o RUC (11 dígitos).')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: 'ORG es representada del otro socio de negocio' }));
    expect(
      await within(dialog).findByText(`Solo se muestran socios de negocio con alguno de los roles ${AGENT_ROLES} vigente en la fecha de inicio. Busca por código, razón social, nombre comercial o RUC.`),
    ).toBeInTheDocument();
    const field = within(dialog).getByRole('combobox', { name: 'Otro socio de negocio (obligatorio)' });
    await user.click(field);
    await user.keyboard('acme');
    expect(
      await within(dialog).findByText(`No encontramos socios de negocio con alguno de los roles ${AGENT_ROLES} vigente. Asigna el rol al socio de negocio que buscas, en su ficha.`, {
        selector: '[role="status"]',
      }),
    ).toBeInTheDocument();
    await user.clear(field);
    // G-786: la naviera ya no es agente marítimo (tiene el rol Línea naviera); el selector ofrece a quien sí lo es.
    await user.keyboard('agencia');
    expect(await within(dialog).findByRole('option', { name: 'AGENCIA-MARITIMA · AGENCIA MARÍTIMA DEL SUR S.A.C.' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: NAVIERA })).not.toBeInTheDocument();
  });

  it('declarar como agente a un socio de negocio sin el rol: el servidor lo rechaza con el nombre y el rol; asignado el rol, se registra', async () => {
    const store = new MdmMockStore();
    // La semilla le da a ORG el rol de agente marítimo (AGENT_OF de NAVIERA-PACIFICO, G-790): aquí parte sin él.
    const organizacionRoles = [...store.parties.values()].find((party) => party.code === 'ORG')?.roles ?? [];
    organizacionRoles.splice(organizacionRoles.findIndex((role) => role.roleTypeCode === 'SHIPPING_AGENT'), 1);
    const { user } = await openRelationships('ORG', { store });
    const dialog = await openNew(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Agente de');
    // Aviso previo sobre la organización de la ficha, con los roles de la ficha ya cargada.
    expect(
      await within(dialog).findByText(`Este socio de negocio necesita alguno de los roles ${AGENT_ROLES} para ser agente en esta relación. Asígnaselo en la pestaña Roles.`),
    ).toBeInTheDocument();
    await pickParty(user, dialog, 'acme', 'ACME · ACME PERÚ S.A.C.');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(`“ORG S.A.” no tiene ninguno de los roles ${AGENT_ROLES}, que esta relación exige.`);
    expect(alert).toHaveTextContent('Asígnale uno de ellos en su ficha, pestaña Roles, o elige otro socio de negocio.');
    expect(screen.getByRole('dialog', { name: 'Nueva relación' })).toBeInTheDocument();

    grantRole(store, 'ORG', 'SHIPPING_AGENT');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByText('Relación registrada.')).toBeInTheDocument();
  });

  it('role_required del otro socio de negocio va en su campo, con su nombre y el rol en español llano', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { startRelationship: () => Promise.reject(roleRuleError('party_relationship.role_required', 'to', ['INTERNAL_COMPANY'])) });
    const store = new MdmMockStore();
    grantRole(store, 'ACME', 'INTERNAL_COMPANY');
    const { user } = await openRelationships('ORG', { decorateGateway, store });
    const dialog = await openNew(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Matriz de');
    await pickParty(user, dialog, 'acme', 'ACME · ACME PERÚ S.A.C.');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));

    const message = '“ACME PERÚ S.A.C.” no tiene el rol Empresa del grupo, que esta relación exige. Asígnaselo primero en su ficha, pestaña Roles, o elige otro socio de negocio.';
    expect(await within(dialog).findByRole('link', { name: message })).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Otro socio de negocio (obligatorio)' })).toHaveAttribute('aria-invalid', 'true');
  });

  it('role_not_current del socio de negocio de la ficha va en el aviso y dice qué hacer', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { startRelationship: () => Promise.reject(roleRuleError('party_relationship.role_not_current', 'from', ['INTERNAL_COMPANY'])) });
    const store = new MdmMockStore();
    grantRole(store, 'ACME', 'INTERNAL_COMPANY');
    const { user } = await openRelationships('ORG', { decorateGateway, store });
    const dialog = await openNew(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Matriz de');
    await pickParty(user, dialog, 'acme', 'ACME · ACME PERÚ S.A.C.');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('“ORG S.A.” tiene un rol que esta relación exige, pero no está vigente en la fecha de inicio de la relación.');
    expect(alert).toHaveTextContent('Revisa el rol en su ficha, pestaña Roles, o cambia la fecha “Desde”.');
  });

  it('cambiar el tipo o el sentido descarta el socio de negocio elegido: ya no está verificada contra los roles', async () => {
    const store = new MdmMockStore();
    grantRole(store, 'ACME', 'INTERNAL_COMPANY');
    const { user } = await openRelationships('ORG', { store });
    const dialog = await openNew(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Matriz de');
    await pickParty(user, dialog, 'acme', 'ACME · ACME PERÚ S.A.C.');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }), 'Agente de');
    expect(within(dialog).getByRole('combobox', { name: 'Otro socio de negocio (obligatorio)' })).toHaveValue('');
  });
});

describe('D-MDM-11 Terminar relación (US-MDM-011)', () => {
  async function openEnd(user: User) {
    await user.click(await screen.findByRole('button', { name: `Más acciones de la relación con ${NAVIERA}` }));
    await user.click(screen.getByRole('menuitem', { name: 'Terminar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Terminar la relación?' });
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    return dialog;
  }

  it('termina con fecha y motivo, con la versión de la relación; queda «Terminada» y el foco vuelve a la sección', async () => {
    const ended = vi.fn<(version: number, reason: string | null) => void>();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        endRelationship: (id, request, ifMatch) => {
          ended(ifMatch, request.reason);
          return base.endRelationship(id, request, ifMatch);
        },
      });
    const { user, store } = await openRelationships('ORG', { decorateGateway });
    await rowWith('ORG', NAVIERA);
    const dialog = await openEnd(user);
    expect(dialog).toHaveTextContent('ORG dejará de ser agente de NAVIERA-PACIFICO · NAVIERA DEL PACÍFICO S.A.C. desde el día siguiente a la fecha de término. No se puede deshacer.');
    await user.type(within(dialog).getByRole('textbox', { name: 'Motivo (opcional)' }), 'Fin del contrato');
    await user.click(within(dialog).getByRole('button', { name: 'Terminar relación' }));
    expect(await screen.findByText('Relación terminada.')).toBeInTheDocument();
    expect(ended).toHaveBeenCalledWith(1, 'Fin del contrato');
    expect(store.parties.get(ORG_PARTY_ID)?.version).toBe(7);
    // Con «Solo vigentes», la terminada deja de verse: el foco va al encabezado de la sección.
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Relaciones de ORG' })).toHaveFocus());
  });

  it('412 de la relación (su propia versión): aviso con «Recargar y revisar»; tras recargar, termina', async () => {
    const store = new MdmMockStore();
    const { user } = await openRelationships('ORG', { store });
    await rowWith('ORG', NAVIERA);
    const dialog = await openEnd(user);
    const relationship = [...store.relationships.values()].find((item) => item.fromPartyId === ORG_PARTY_ID);
    if (relationship === undefined) throw new Error('Semilla inesperada');
    relationship.version += 1;
    await user.click(within(dialog).getByRole('button', { name: 'Terminar relación' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Otra persona cambió esta relación mientras la revisabas.');
    await user.click(within(alert).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    await user.click(within(dialog).getByRole('button', { name: 'Terminar relación' }));
    expect(await screen.findByText('Relación terminada.')).toBeInTheDocument();
  });

  it('409 already_ended y 403: aviso en el diálogo, que no se cierra', async () => {
    const store = new MdmMockStore();
    let forbid = false;
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { endRelationship: (...args) => (forbid ? Promise.reject(forbiddenError()) : base.endRelationship(...args)) });
    const { user } = await openRelationships('ORG', { store, decorateGateway });
    await rowWith('ORG', NAVIERA);
    let dialog = await openEnd(user);
    const relationship = [...store.relationships.values()].find((item) => item.fromPartyId === ORG_PARTY_ID);
    if (relationship !== undefined) relationship.status = 'Ended';
    await user.click(within(dialog).getByRole('button', { name: 'Terminar relación' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Esta relación ya estaba terminada.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    if (relationship !== undefined) relationship.status = 'Active';
    forbid = true;
    dialog = await openEnd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Terminar relación' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No tienes permiso para esta acción.');
  });
});

describe('D-MDM-11 Anular una relación que aún no empieza (D-141)', () => {
  function storeWithUpcoming() {
    const store = new MdmMockStore();
    const relationship = [...store.relationships.values()].find((item) => item.fromPartyId === ORG_PARTY_ID && item.status === 'Active');
    if (relationship === undefined) throw new Error('Semilla inesperada');
    Object.assign(relationship, { validFrom: '2099-01-15', validTo: null });
    return { store, relationship };
  }

  async function openAnnul(user: User) {
    await user.click(await screen.findByRole('switch', { name: 'Solo vigentes' }));
    await rowWith('ORG', NAVIERA);
    await user.click(screen.getByRole('button', { name: `Más acciones de la relación con ${NAVIERA}` }));
    expect(screen.queryByRole('menuitem', { name: 'Terminar' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Anular' }));
    return screen.findByRole('dialog', { name: '¿Anular la relación?' });
  }

  it('no pide fecha, envía el día anterior al inicio y la fila queda «Anulada», sin «hasta»', async () => {
    const { store, relationship } = storeWithUpcoming();
    const ended = vi.fn<MdmGateway['endRelationship']>();
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { endRelationship: (...args) => (ended(...args), base.endRelationship(...args)) });
    const { user } = await openRelationships('ORG', { store, decorateGateway });
    const dialog = await openAnnul(user);
    expect(dialog).toHaveTextContent('Empezaría el 15/01/2099 y no llegará a estar vigente ningún día. No se puede deshacer.');
    expect(within(dialog).queryByRole('textbox', { name: /Termina el/ })).not.toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Motivo (opcional)' }), 'Se registró por error');
    await user.click(within(dialog).getByRole('button', { name: 'Anular relación' }));

    expect(await screen.findByText('Relación anulada.')).toBeInTheDocument();
    expect(ended).toHaveBeenCalledWith(relationship.id, { validTo: '2099-01-14', reason: 'Se registró por error' }, 1);
    await waitFor(async () => expect(within(await rowWith('ORG', NAVIERA)).getByText('Anulada')).toBeInTheDocument());
    const row = await rowWith('ORG', NAVIERA);
    expect(within(row).queryByText('14/01/2099')).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it('si empezó con el diálogo abierto, el 400 del «hasta» lo dice y no se anula', async () => {
    const { store, relationship } = storeWithUpcoming();
    const started = new MdmProblemError({ ...BASE, status: 400, code: 'validation.failed', errors: { validTo: ['validation.valid_to_before_valid_from'] } }, 'prueba-rel');
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { endRelationship: () => Promise.reject(started) });
    const { user } = await openRelationships('ORG', { store, decorateGateway });
    const dialog = await openAnnul(user);
    await user.click(within(dialog).getByRole('button', { name: 'Anular relación' }));
    expect(await within(dialog).findByText('No se pudo anular: la relación ya empezó.')).toBeInTheDocument();
    expect(relationship.status).toBe('Active');
  });
});

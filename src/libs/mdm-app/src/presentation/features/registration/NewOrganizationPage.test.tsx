import { MdmProblemError, type IdentifierFilter, type MdmGateway, type MdmProblem, type RegisterPartyRequest } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chooseOption } from '../../../testing/choose-option.ts';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';
import { PARTY_PAGE_PRELOAD_TIMEOUT, partyIdOf, preloadPartyPage } from '../../../testing/party-fixtures.ts';

const NEW_PATH = '/mdm/business-partners/new';
/** RUC válido por módulo 11 que la semilla no usa. */
const FREE_RUC = '20101010105';

// Registrar lleva a la ficha: se precarga para que la primera no agote la espera en frío (G-846).
beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT);

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

function problem(status: 403 | 422, code: 'auth.forbidden' | 'party.identifier.invalid_format'): MdmProblemError {
  const base = { title: 'Prueba', detail: null, instance: 'prueba-0001', errors: {} };
  const value = (status === 403 ? { ...base, status, code: 'auth.forbidden' } : { ...base, status, code }) as MdmProblem;
  return new MdmProblemError(value, 'prueba-0001');
}

async function openForm(options: Parameters<typeof renderMdm>[0] = {}) {
  const rendered = renderMdm({ path: NEW_PATH, ...options });
  // La pantalla se carga de forma diferida (chunk propio): llega tras el primer render.
  expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo socio de negocio' })).toBeInTheDocument();
  // Los catálogos llegan: el esquema del RUC está elegido.
  await screen.findByRole('option', { name: 'Registro Único de Contribuyentes' });
  return rendered;
}

async function fillRequired(user: ReturnType<typeof renderMdm>['user'], values: { code: string; legalName: string; ruc: string }) {
  await user.type(screen.getByRole('textbox', { name: 'Código (obligatorio)' }), values.code);
  await user.type(screen.getByRole('textbox', { name: 'Razón social (obligatorio)' }), values.legalName);
  await user.type(screen.getByRole('textbox', { name: 'Valor (obligatorio)' }), values.ruc);
}

describe('P-MDM-03 Nuevo socio de negocio (US-MDM-003)', () => {
  it('D-1057: ofrece la ubicación opcional; con país y distrito, el socio de negocio nace en ella', async () => {
    const store = new MdmMockStore();
    const { user } = await openForm({ store });
    await fillRequired(user, { code: 'ubicada', legalName: 'UBICADA S.A.C.', ruc: FREE_RUC });
    const group = screen.getByRole('group', { name: 'Ubicación del socio de negocio (opcional)' });
    await chooseOption(user, within(group).getByRole('combobox', { name: 'País' }), 'Perú');
    // Sin distrito no se envía: el lugar es obligatorio si el país tiene escalera.
    await within(group).findByRole('combobox', { name: 'Departamento (obligatorio)' });
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByRole('link', { name: 'Elige el departamento, la provincia y el distrito.' })).toBeInTheDocument();
    await user.selectOptions(within(group).getByRole('combobox', { name: 'Departamento (obligatorio)' }), 'Lima');
    const province = within(group).getByRole('combobox', { name: 'Provincia (obligatorio)' });
    await waitFor(() => expect(province).toBeEnabled());
    await user.selectOptions(province, 'Lima');
    const district = within(group).getByRole('combobox', { name: 'Distrito (obligatorio)' });
    await waitFor(() => expect(within(district).getByRole('option', { name: 'Miraflores' })).toBeInTheDocument());
    await user.selectOptions(district, 'Miraflores');
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'UBICADA' })).toBeInTheDocument();
    expect(await screen.findByText('Perú · Lima › Lima › Miraflores')).toBeInTheDocument();
    const created = [...store.parties.values()].find((party) => party.code === 'UBICADA');
    expect(created?.location?.countryCode).toBe('PE');
  });

  it('D-1057: sin elegir país, el socio de negocio nace sin ubicación', async () => {
    const store = new MdmMockStore();
    const { user } = await openForm({ store });
    await fillRequired(user, { code: 'sin ubicacion', legalName: 'SIN UBICACIÓN S.A.C.', ruc: FREE_RUC });
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'SIN_UBICACION' })).toBeInTheDocument();
    expect(screen.getByText('Sin ubicación')).toBeInTheDocument();
  });

  it('registra con un rol inicial y llega a la ficha nueva con un aviso de éxito', async () => {
    const { user } = await openForm();
    expect(document.title).toBe('Nuevo socio de negocio · MDM · Suite');
    await fillRequired(user, { code: 'nueva empresa', legalName: 'NUEVA EMPRESA S.A.C.', ruc: FREE_RUC });
    await user.type(screen.getByRole('textbox', { name: 'Nombre comercial (opcional)' }), 'Nueva');
    await user.click(screen.getByRole('button', { name: 'Agregar un rol' }));
    const row = screen.getByRole('group', { name: 'Rol 1' });
    await waitFor(() => expect(within(row).getByRole('combobox', { name: 'Tipo de rol (obligatorio)' })).toHaveFocus());
    await user.selectOptions(within(row).getByRole('combobox', { name: 'Tipo de rol (obligatorio)' }), 'Cliente');
    await user.click(screen.getByRole('button', { name: 'Registrar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'NUEVA_EMPRESA' })).toBeInTheDocument();
    expect(screen.getByText('Socio de negocio NUEVA_EMPRESA registrado.')).toBeInTheDocument();
    expect(screen.getByText('Roles: Cliente')).toBeInTheDocument();
    expect(screen.getByText(`PE-RUC ${FREE_RUC}`)).toBeInTheDocument();
  });

  describe('empresa del grupo para la que vale el rol (D-074, G-736)', () => {
    const COMPANY = 'Para qué empresa del grupo';
    const row = (index: number) => within(screen.getByRole('group', { name: `Rol ${String(index)}` }));
    const chooseType = (user: ReturnType<typeof renderMdm>['user'], index: number, type: string) => user.selectOptions(row(index).getByRole('combobox', { name: 'Tipo de rol (obligatorio)' }), type);
    const recorded = (requests: RegisterPartyRequest[], answer?: () => Promise<never>) => (base: MdmGateway) =>
      overrideGateway(base, {
        registerParty: (request) => {
          requests.push(request);
          return answer?.() ?? base.registerParty(request);
        },
      });

    it('el mismo rol para dos empresas se registra; sin elegir, el cuerpo no la lleva', async () => {
      const store = new MdmMockStore();
      const requests: RegisterPartyRequest[] = [];
      const { user } = await openForm({ store, decorateGateway: recorded(requests) });
      await fillRequired(user, { code: 'por empresa', legalName: 'POR EMPRESA S.A.C.', ruc: FREE_RUC });
      await user.click(screen.getByRole('button', { name: 'Agregar un rol' }));
      await chooseType(user, 1, 'Cliente');
      expect(await row(1).findByRole('combobox', { name: COMPANY })).toHaveDisplayValue('Todas las empresas');
      await user.click(screen.getByRole('button', { name: 'Agregar otro rol' }));
      await chooseType(user, 2, 'Cliente');
      await user.selectOptions(row(2).getByRole('combobox', { name: COMPANY }), partyIdOf(store, 'ORG-TRANSPORTES'));

      // Uno de todo el tenant choca con el de una empresa (INV-PTY-05).
      await user.click(screen.getByRole('button', { name: 'Registrar' }));
      expect(await screen.findByRole('link', { name: /Se cruza con el rol Cliente/ })).toBeInTheDocument();
      expect(requests).toEqual([]);
      await user.selectOptions(row(1).getByRole('combobox', { name: COMPANY }), partyIdOf(store, 'ORG'));
      await user.click(screen.getByRole('button', { name: 'Agregar otro rol' }));
      await chooseType(user, 3, 'Proveedor');
      await user.click(screen.getByRole('button', { name: 'Registrar' }));

      expect(await screen.findByRole('heading', { level: 1, name: 'POR_EMPRESA' })).toBeInTheDocument();
      const created = [...store.parties.values()].find((party) => party.code === 'POR_EMPRESA');
      expect(created?.roles.map((role) => role.companyPartyId)).toEqual([partyIdOf(store, 'ORG'), partyIdOf(store, 'ORG-TRANSPORTES'), null]);
      expect(requests[0]?.roles[2]).not.toHaveProperty('companyPartyId');
    });

    it('«Empresa del grupo» no lleva empresa: se oculta y se olvida la elegida', async () => {
      const store = new MdmMockStore();
      const { user } = await openForm({ store });
      await user.click(screen.getByRole('button', { name: 'Agregar un rol' }));
      await chooseType(user, 1, 'Cliente');
      await user.selectOptions(await row(1).findByRole('combobox', { name: COMPANY }), partyIdOf(store, 'ORG'));
      await chooseType(user, 1, 'Empresa del grupo');
      expect(row(1).queryByRole('combobox', { name: COMPANY })).not.toBeInTheDocument();
      await chooseType(user, 1, 'Cliente');
      expect(row(1).getByRole('combobox', { name: COMPANY })).toHaveValue('');
    });

    it('si el servidor rechaza la empresa, el error va en su campo', async () => {
      const store = new MdmMockStore();
      const rejected = { title: 'Prueba', status: 422, code: 'party.role.company_invalid', detail: null, instance: 'x', errors: {} } as const;
      const { user } = await openForm({ store, decorateGateway: recorded([], () => Promise.reject(new MdmProblemError(rejected, 'x'))) });
      await fillRequired(user, { code: 'rechazada', legalName: 'RECHAZADA S.A.C.', ruc: FREE_RUC });
      await user.click(screen.getByRole('button', { name: 'Agregar un rol' }));
      await chooseType(user, 1, 'Cliente');
      await user.selectOptions(await row(1).findByRole('combobox', { name: COMPANY }), partyIdOf(store, 'ORG'));
      await user.click(screen.getByRole('button', { name: 'Registrar' }));
      await waitFor(() => expect(row(1).getByRole('combobox', { name: COMPANY })).toBeInvalid());
    });

    it('con una sola empresa del grupo no se pregunta', async () => {
      const decorateGateway = (base: MdmGateway): MdmGateway =>
        overrideGateway(base, { listParties: (...args) => base.listParties(...args).then((page) => ({ ...page, items: page.items.slice(0, 1) })) });
      const { user } = await openForm({ decorateGateway });
      await user.click(screen.getByRole('button', { name: 'Agregar un rol' }));
      await chooseType(user, 1, 'Cliente');
      // Da tiempo a que lleguen las empresas.
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(row(1).queryByRole('combobox', { name: COMPANY })).not.toBeInTheDocument();
    });
  });

  it('mientras registra: «Registrar» sigue legible con indicador, es aria-disabled (no disabled) y no reenvía', async () => {
    let release = (): void => undefined;
    const register = vi.fn();
    const decorateGateway = (base: MdmGateway): MdmGateway =>
      overrideGateway(base, {
        registerParty: (...args) => {
          register();
          return new Promise((resolve) => (release = () => void base.registerParty(...args).then(resolve)));
        },
      });
    const { user } = await openForm({ decorateGateway });
    await fillRequired(user, { code: 'nueva empresa', legalName: 'NUEVA EMPRESA S.A.C.', ruc: FREE_RUC });
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    const button = await screen.findByRole('button', { name: 'Registrando…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('data-pending');
    expect(button).not.toBeDisabled();
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    await user.click(button);
    expect(register).toHaveBeenCalledOnce();
    release();
    await screen.findByRole('heading', { level: 1, name: 'NUEVA_EMPRESA' });
  });

  it('U9: el formato del identificador se ve antes de escribir y U15: el código se sugiere desde la razón social', async () => {
    const { user } = await openForm();
    // Generado desde el patrón del esquema del catálogo, no escrito a mano por esquema.
    expect(screen.getByRole('textbox', { name: 'Valor (obligatorio)' })).toHaveAccessibleDescription('Formato: 11 dígitos.');
    expect(screen.queryByRole('button', { name: /Usar el código sugerido/ })).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Razón social (obligatorio)' }), 'Agroexport Perú S.A.C.');
    await user.click(screen.getByRole('button', { name: 'Usar el código sugerido: AGROEXPORT_PERU' }));
    expect(screen.getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveValue('AGROEXPORT_PERU');
    // Con un código ya escrito la sugerencia no estorba.
    expect(screen.queryByRole('button', { name: /Usar el código sugerido/ })).not.toBeInTheDocument();
  });

  it('valida antes de enviar: resumen de errores enfocado con enlaces y error junto a cada campo; no envía nada', async () => {
    const register = vi.fn();
    const decorateGateway = (base: MdmGateway): MdmGateway =>
      overrideGateway(base, {
        registerParty: (request) => {
          register(request);
          return base.registerParty(request);
        },
      });
    const { user } = await openForm({ decorateGateway });
    await user.click(screen.getByRole('button', { name: 'Registrar' }));

    const summary = await screen.findByText('Revisa los campos marcados.');
    const summaryBox = summary.closest('[tabindex="-1"]');
    await waitFor(() => expect(summaryBox).toHaveFocus());
    const code = screen.getByRole('textbox', { name: 'Código (obligatorio)' });
    expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(code).toHaveAccessibleDescription('Escribe un código.');
    expect(screen.getByRole('textbox', { name: 'Razón social (obligatorio)' })).toHaveAccessibleDescription('Escribe la razón social.');
    await user.click(screen.getByRole('link', { name: 'Escribe el número del identificador.' }));
    expect(screen.getByRole('textbox', { name: 'Valor (obligatorio)' })).toHaveFocus();
    expect(register).not.toHaveBeenCalled();
  });

  it('el RUC con dígito verificador incorrecto se marca al salir del campo; el patrón del esquema también', async () => {
    const { user } = await openForm();
    const value = screen.getByRole('textbox', { name: 'Valor (obligatorio)' });
    await user.type(value, '20601234568');
    await user.tab();
    expect(value).toHaveAccessibleDescription('El RUC no es válido: revisa el último dígito.');
    await user.clear(value);
    await user.type(value, '2060');
    await user.tab();
    // U9: la pista se genera desde el patrón del esquema del catálogo, no está escrita a mano por esquema.
    expect(value).toHaveAccessibleDescription('El formato no es válido: se esperan 11 dígitos, sin puntos ni guiones.');
  });

  it('409 duplicado: busca la existente por identificador exacto y ofrece abrirla o corregir el identificador (G-562)', async () => {
    const searches = vi.fn<(identifier: IdentifierFilter | null) => void>();
    const decorateGateway = (base: MdmGateway): MdmGateway =>
      overrideGateway(base, {
        listParties: (query, options) => {
          searches(query.identifier);
          return base.listParties(query, options);
        },
      });
    const { user, store } = await openForm({ decorateGateway });
    const before = store.parties.size;
    await fillRequired(user, { code: 'OTRA', legalName: 'OTRA S.A.', ruc: '20471471471' });
    await user.click(screen.getByRole('button', { name: 'Registrar' }));

    expect(
      await screen.findByText('Este identificador ya pertenece a otro socio de negocio: IMPORTADORA-ORIENTE · IMPORTADORA DEL ORIENTE S.A.C. (archivado).'),
    ).toBeInTheDocument();
    expect(searches).toHaveBeenCalledWith({ countryCode: 'PE', schemeCode: 'PE-RUC', value: '20471471471' });
    expect(store.parties.size).toBe(before);
    const existing = [...store.parties.values()].find((party) => party.code === 'IMPORTADORA-ORIENTE');
    expect(screen.getByRole('link', { name: 'Abrir socio de negocio existente' })).toHaveAttribute('href', `/mdm/business-partners/${existing?.id ?? ''}`);
    // Se conserva el formulario.
    expect(screen.getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveValue('OTRA');

    await user.click(screen.getByRole('button', { name: 'Corregir identificador' }));
    expect(screen.getByRole('textbox', { name: 'Valor (obligatorio)' })).toHaveFocus();
    expect(screen.queryByRole('link', { name: 'Abrir socio de negocio existente' })).not.toBeInTheDocument();
  });

  it('409 código repetido: el error va en el campo código y el resto del formulario se conserva', async () => {
    const { user } = await openForm();
    await fillRequired(user, { code: 'acme', legalName: 'OTRA ACME S.A.', ruc: FREE_RUC });
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    const code = screen.getByRole('textbox', { name: 'Código (obligatorio)' });
    await waitFor(() => expect(code).toHaveAccessibleDescription('Ya existe un socio de negocio con este código, aunque esté archivado. Usa otro código.'));
    expect(screen.getByRole('textbox', { name: 'Razón social (obligatorio)' })).toHaveValue('OTRA ACME S.A.');
    expect(screen.getByRole('textbox', { name: 'Valor (obligatorio)' })).toHaveValue(FREE_RUC);
    expect(screen.getByRole('combobox', { name: 'Esquema (obligatorio)' })).toHaveValue('PE-RUC');
  });

  it('422 del servidor sobre el identificador: el mensaje va en el campo valor, con la pista del esquema', async () => {
    const decorateGateway = (base: MdmGateway): MdmGateway =>
      overrideGateway(base, { registerParty: () => Promise.reject(problem(422, 'party.identifier.invalid_format')) });
    const { user } = await openForm({ decorateGateway });
    await fillRequired(user, { code: 'NUEVA', legalName: 'NUEVA S.A.', ruc: FREE_RUC });
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Valor (obligatorio)' })).toHaveAccessibleDescription(
        'El valor no tiene el formato de Registro Único de Contribuyentes. El formato no es válido: se esperan 11 dígitos, sin puntos ni guiones. Corrige el valor.',
      ),
    );
  });

  it('403 del servidor: avisa sin códigos técnicos y conserva lo escrito (ocultar no es control)', async () => {
    const decorateGateway = (base: MdmGateway): MdmGateway => overrideGateway(base, { registerParty: () => Promise.reject(problem(403, 'auth.forbidden')) });
    const { user } = await openForm({ decorateGateway });
    await fillRequired(user, { code: 'NUEVA', legalName: 'NUEVA S.A.', ruc: FREE_RUC });
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No tienes permiso para esta acción.');
    expect(alert).toHaveTextContent('Pide el permiso a tu responsable.');
    expect(alert).not.toHaveTextContent('auth.forbidden');
    expect(screen.getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveValue('NUEVA');
  });

  it('el rol inicial con «hasta» anterior a «desde» se marca sin enviar', async () => {
    const { user } = await openForm();
    await user.click(screen.getByRole('button', { name: 'Agregar un rol' }));
    const row = screen.getByRole('group', { name: 'Rol 1' });
    await user.selectOptions(within(row).getByRole('combobox', { name: 'Tipo de rol (obligatorio)' }), 'Cliente');
    const from = within(row).getByRole('textbox', { name: 'Desde' });
    await user.clear(from);
    await user.type(from, '10102026');
    await user.type(within(row).getByRole('textbox', { name: 'Hasta (opcional)' }), '01102026');
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    await waitFor(() =>
      expect(within(row).getByRole('textbox', { name: 'Hasta (opcional)' })).toHaveAccessibleDescription(
        'La fecha de fin no puede ser anterior a la de inicio (10/10/2026).',
      ),
    );
    await user.click(within(row).getByRole('button', { name: 'Quitar el rol Cliente' }));
    expect(screen.queryByRole('group', { name: 'Rol 1' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar un rol' })).toHaveFocus();
  });

  it('llega con el identificador de la búsqueda sin resultado ya escrito (WCAG 3.3.7)', async () => {
    await openForm({ path: `${NEW_PATH}?country=PE&scheme=PE-RUC&value=${FREE_RUC}` });
    expect(screen.getByRole('textbox', { name: 'Valor (obligatorio)' })).toHaveValue(FREE_RUC);
    expect(screen.getByRole('combobox', { name: 'País (obligatorio)' })).toHaveValue('PE');
  });

  it('«Cancelar» con datos escritos pide confirmación; «Descartar» vuelve a Socios de negocio', async () => {
    const { user } = await openForm();
    await user.type(screen.getByRole('textbox', { name: 'Código (obligatorio)' }), 'X');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    const dialog = screen.getByRole('dialog', { name: '¿Descartar el socio de negocio sin registrar?' });
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Descartar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeInTheDocument();
  });

  it('en compact es una página a una columna con «Registrar» en la barra inferior', async () => {
    await openForm({ width: WIDTHS.compact });
    expect(screen.getByRole('button', { name: 'Registrar' }).parentElement).toHaveClass('fixed');
  });

  it('sin permiso no hay formulario: lo explica y ofrece volver', () => {
    renderMdm({ path: NEW_PATH, role: 'CONSULTOR' });
    expect(screen.getByText('No tienes permiso para registrar socios de negocio.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Socios de negocio' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar' })).not.toBeInTheDocument();
  });

  describe('el catálogo de tipos de documento es administrable (0.7.0)', () => {
    function storeWithArgentina(): MdmMockStore {
      const store = new MdmMockStore();
      store.identifierSchemes.set('AR-CUIT', {
        code: 'AR-CUIT',
        countryCode: 'AR',
        name: 'Clave Única de Identificación Tributaria',
        issuingAuthority: null,
        pattern: '^[0-9]{11}$',
        minLength: 11,
        maxLength: 11,
        isFiscal: true,
        iso6523Icd: null,
        allowedPartyTypes: ['ORGANIZATION'],
        formatHint: '11 dígitos, sin guiones',
        example: '30123456789',
        isActive: true,
        version: 1,
        createdAt: '2026-10-28T10:00:00.000+00:00',
        createdBy: 'prueba',
        updatedAt: null,
        updatedBy: null,
      });
      return store;
    }

    it('un socio de negocio del exterior se registra con un tipo de documento creado por el administrador', async () => {
      const store = storeWithArgentina();
      const { user } = await openForm({ store });
      // El nombre llega de Geografía: el código ISO no se escribe ni se muestra. La lista de la ubicación (D-1057) es otra.
      await within(screen.getByRole('combobox', { name: 'País (obligatorio)' })).findByRole('option', { name: 'Argentina' });
      await user.selectOptions(screen.getByRole('combobox', { name: 'País (obligatorio)' }), 'Argentina');
      await user.selectOptions(screen.getByRole('combobox', { name: 'Esquema (obligatorio)' }), 'Clave Única de Identificación Tributaria');
      expect(screen.getByText('Formato: 11 dígitos, sin guiones. Ejemplo: 30123456789.')).toBeInTheDocument();
      await fillRequired(user, { code: 'acme ar', legalName: 'ACME ARGENTINA S.A.', ruc: '3012345678' });
      await user.click(screen.getByRole('button', { name: 'Registrar' }));
      expect(await screen.findAllByText('El formato no es válido. 11 dígitos, sin guiones. Ejemplo: 30123456789.')).not.toHaveLength(0);
      await user.type(screen.getByRole('textbox', { name: 'Valor (obligatorio)' }), '9');
      await user.click(screen.getByRole('button', { name: 'Registrar' }));
      expect(await screen.findByRole('heading', { level: 1, name: 'ACME_AR' })).toBeInTheDocument();
      expect(screen.getByText('AR-CUIT 30123456789')).toBeInTheDocument();
    });

    it('sin Perú activo, parte del primer país que sí ofrece y no inventa el RUC', async () => {
      const store = storeWithArgentina();
      for (const [code, scheme] of store.identifierSchemes) if (code !== 'AR-CUIT') scheme.isActive = false;
      renderMdm({ path: NEW_PATH, store });
      await screen.findByRole('heading', { level: 1, name: 'Nuevo socio de negocio' });
      await screen.findByRole('option', { name: 'Clave Única de Identificación Tributaria' });
      expect(screen.getByRole('combobox', { name: 'País (obligatorio)' })).toHaveValue('AR');
      expect(screen.getByRole('combobox', { name: 'Esquema (obligatorio)' })).toHaveValue('AR-CUIT');
      expect(within(screen.getByRole('combobox', { name: 'País (obligatorio)' })).queryByRole('option', { name: 'Perú' })).not.toBeInTheDocument();
    });

    it('sin ningún tipo de documento activo lo dice y lleva a administrarlos a quien puede', async () => {
      const store = new MdmMockStore();
      for (const scheme of store.identifierSchemes.values()) scheme.isActive = false;
      renderMdm({ path: NEW_PATH, store });
      expect(await screen.findByText(/Sin un tipo de documento activo no se puede registrar el socio de negocio\./)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Administrar los tipos de documento' })).toHaveAttribute('href', '/mdm/document-types');
      expect(screen.getByRole('option', { name: 'No hay países con tipos de documento activos.' })).toBeInTheDocument();
    });
  });
});

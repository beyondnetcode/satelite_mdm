import { MdmProblemError, type CorrectOfficialNameRequest, type MdmGateway } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderMdm } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';

/*
 * G-779 y observaciones 11, 16 y 29: la ficha del lugar con sus sedes (P-25), la edición (PL-05, CD-02, CD-03, PL-09 y
 * PL-10) y los textos de la ficha. Contra el mock del contrato, con los datos de ejemplo.
 */

type PlaceRecord = NonNullable<ReturnType<MdmMockStore['geoPlaces']['get']>>;

/** El departamento (nivel 1) que contiene al lugar, o el propio lugar si no hay. */
function departmentOf(store: MdmMockStore, place: PlaceRecord): PlaceRecord {
  let current = place;
  while (current.level !== 1 && current.parentId !== null) {
    const parent = store.geoPlaces.get(current.parentId);
    if (parent === undefined) break;
    current = parent;
  }
  return current;
}

/** Tamaño de página del panel de sedes (`PAGE_LIMIT` de `PlaceEstablishmentsPanel`). */
const PANEL_PAGE = 20;

/**
 * Una sede con lugar de la semilla, su lugar y el departamento que lo contiene. Se elige un departamento con varias
 * sedes pero que quepan en la primera página del panel: la semilla trae muchas y, en uno grande, la sede elegida
 * podría quedar en la segunda.
 */
function seeded() {
  const store = new MdmMockStore();
  const rows = [...store.parties.values()].flatMap((party) => party.establishments.map((establishment) => ({ party, establishment })));
  const located = rows.flatMap(({ party, establishment }) => {
    const place = establishment.address.geoPlaceId === null ? undefined : store.geoPlaces.get(establishment.address.geoPlaceId);
    return place === undefined ? [] : [{ party, establishment, place, department: departmentOf(store, place) }];
  });
  const found = located.find((row) => {
    const inDepartment = located.filter((other) => other.department.id === row.department.id).length;
    return inDepartment >= 2 && inDepartment < PANEL_PAGE;
  });
  if (found === undefined) throw new Error('La semilla debe traer un departamento con varias sedes con lugar y menos de una página');
  return { store, ...found };
}

/** Provincia de Lima (ubigeo 1501): admite un segundo código de otro sistema con la regla del padre. */
function limaProvince(store: MdmMockStore) {
  const province = [...store.geoPlaces.values()].find((place) => place.canonicalCode?.schemeCode === 'UBIGEO-INEI' && place.canonicalCode.value === '1501');
  if (province === undefined) throw new Error('La semilla debe traer la provincia 1501');
  return province;
}

function placeUrl(id: string): string {
  return `/mdm/geografia/lugares/${id}`;
}

function problem(status: number, code: string): MdmProblemError {
  return new MdmProblemError({ title: 'x', detail: null, instance: 'prueba', errors: {}, status, code } as never, 'prueba');
}

describe('P-25: sedes que usan este lugar', () => {
  it('lista las sedes del lugar y de sus descendientes, con enlace al socio de negocio y el lugar exacto', async () => {
    const { store, party, establishment, place, department } = seeded();
    renderMdm({ path: placeUrl(department.id), role: 'CONSULTOR', store });

    const panel = await screen.findByRole('region', { name: 'Sedes que usan este lugar' });
    const links = await within(panel).findAllByRole('link', { name: establishment.name });
    expect(links.map((link) => link.getAttribute('href'))).toContain(`/mdm/socios-de-negocio/${party.id}?seccion=establecimientos`);
    if (place.id !== department.id) expect(within(panel).getAllByText(new RegExp(place.officialName)).length).toBeGreaterThan(0);
  });

  it('pide más sedes con «Cargar más» cuando hay otra página, sin repetir', async () => {
    const { store, department } = seeded();
    const base = renderMdm({ path: placeUrl(department.id), role: 'CONSULTOR', store });
    base.unmount();
    const calls: Array<string | null> = [];
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, {
        listEstablishmentsByPlace: (placeId, query, options) => {
          calls.push(query.cursor);
          return gateway.listEstablishmentsByPlace(placeId, { ...query, limit: 1 }, options);
        },
      });
    const { user } = renderMdm({ path: placeUrl(department.id), role: 'CONSULTOR', store, decorateGateway });

    const panel = await screen.findByRole('region', { name: 'Sedes que usan este lugar' });
    await within(panel).findAllByRole('listitem');
    const more = await within(panel).findByRole('button', { name: 'Cargar más sedes' });
    await user.click(more);
    await waitFor(() => expect(calls.length).toBe(2));
    expect(calls[0]).toBeNull();
    expect(calls[1]).not.toBeNull();
    await waitFor(() => expect(within(panel).getAllByRole('listitem').length).toBeGreaterThan(1));
  });

  it('un lugar sin sedes dice que se puede corregir o desactivar sin afectar a socios de negocio', async () => {
    const { store } = seeded();
    const empty = [...store.geoPlaces.values()].find((place) => place.type === 'AdministrativeDivision' && place.level === 3 && ![...store.parties.values()].some((party) => party.establishments.some((item) => item.address.geoPlaceId === place.id)));
    if (empty === undefined) throw new Error('La semilla debe traer un distrito sin sedes');
    renderMdm({ path: placeUrl(empty.id), role: 'CONSULTOR', store });

    expect(await screen.findByText(/Ninguna sede usa este lugar todavía/)).toBeInTheDocument();
  });

  it('un error al leer las sedes se explica y se puede reintentar', async () => {
    const { store, department } = seeded();
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, { listEstablishmentsByPlace: () => Promise.reject(problem(500, 'server.error')) });
    renderMdm({ path: placeUrl(department.id), role: 'CONSULTOR', store, decorateGateway });

    const panel = await screen.findByRole('region', { name: 'Sedes que usan este lugar' });
    expect(await within(panel).findByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
  });
});

describe('PL-05, CD-02, CD-03, PL-09 y PL-10: edición del lugar', () => {
  it('quien no mantiene Geografía no ve las acciones y se le dice por qué', async () => {
    const { store, department } = seeded();
    renderMdm({ path: placeUrl(department.id), role: 'CONSULTOR', store });

    await screen.findByRole('heading', { level: 1, name: department.officialName });
    expect(screen.queryByRole('button', { name: 'Corregir nombre' })).not.toBeInTheDocument();
    expect(screen.getByText(/requiere un rol de mantenimiento de Geografía/)).toBeInTheDocument();
  });

  it('corrige el nombre con motivo, con la versión del lugar en If-Match, y la ficha muestra el nombre nuevo', async () => {
    const { store, department } = seeded();
    const versionBefore = department.version;
    const correct = vi.fn<(placeId: string, request: CorrectOfficialNameRequest, ifMatch: number) => void>();
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, {
        correctOfficialName: (placeId, request, ifMatch) => {
          correct(placeId, request, ifMatch);
          return gateway.correctOfficialName(placeId, request, ifMatch);
        },
      });
    const { user } = renderMdm({ path: placeUrl(department.id), role: 'RESPONSABLE_MDM', store, decorateGateway });

    await user.click(await screen.findByRole('button', { name: 'Corregir nombre' }));
    const name = screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Departamento corregido');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    // El motivo es obligatorio: sin él no se envía.
    expect((await screen.findAllByText('Escribe el motivo de la corrección, hasta 500 caracteres.')).length).toBeGreaterThan(0);
    expect(correct).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Grafía oficial del INEI');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Departamento corregido' })).toBeInTheDocument();
    expect(correct).toHaveBeenCalledWith(department.id, { languageCode: 'es', officialName: 'Departamento corregido', reason: 'Grafía oficial del INEI' }, versionBefore);
  });

  it('no deja guardar el mismo nombre y explica qué hacer', async () => {
    const { store, department } = seeded();
    const { user } = renderMdm({ path: placeUrl(department.id), role: 'RESPONSABLE_MDM', store });

    await user.click(await screen.findByRole('button', { name: 'Corregir nombre' }));
    await user.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Sin cambios');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect((await screen.findAllByText('El nombre es el mismo que ya tiene el lugar. Cámbialo o cancela.')).length).toBeGreaterThan(0);
  });

  it('ante 412 avisa que otra persona cambió el lugar, conserva el borrador y «Recargar y revisar» adopta la versión nueva', async () => {
    const { store, department } = seeded();
    const versionBefore = department.version;
    let attempts = 0;
    const sent: number[] = [];
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, {
        correctOfficialName: (placeId, request, ifMatch) => {
          attempts += 1;
          sent.push(ifMatch);
          if (attempts === 1) {
            // Otra persona escribió antes: el lugar sube de versión y esta escritura llega con la vieja.
            return gateway
              .correctOfficialName(placeId, { languageCode: 'es', officialName: 'Cambio de otra persona', reason: 'Otra persona' }, ifMatch)
              .then(() => Promise.reject(problem(412, 'precondition.failed')));
          }
          return gateway.correctOfficialName(placeId, request, ifMatch);
        },
      });
    const { user } = renderMdm({ path: placeUrl(department.id), role: 'RESPONSABLE_MDM', store, decorateGateway });

    await user.click(await screen.findByRole('button', { name: 'Corregir nombre' }));
    const name = screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Nombre en conflicto');
    await user.type(screen.getByRole('textbox', { name: /Motivo/ }), 'Corrección');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Otra persona cambió este lugar mientras editabas. Tus cambios siguen aquí.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' })).toHaveValue('Nombre en conflicto');
    await user.click(screen.getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(screen.queryByText('Otra persona cambió este lugar mientras editabas. Tus cambios siguen aquí.')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Nombre en conflicto' })).toBeInTheDocument();
    expect(sent).toEqual([versionBefore, versionBefore + 1]);
  });

  it('agrega un código de otro sistema y lo muestra con el nombre del sistema, no con su código técnico', async () => {
    const { store } = seeded();
    const province = limaProvince(store);
    const { user } = renderMdm({ path: placeUrl(province.id), role: 'RESPONSABLE_MDM', store });

    await user.click(await screen.findByRole('button', { name: 'Agregar código' }));
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Sistema de códigos (obligatorio)' }), 'UBIGEO-RENIEC');
    await user.type(screen.getByRole('textbox', { name: 'Código (obligatorio)' }), '1501');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Fuente (obligatorio)' })).toHaveValue('RENIEC'));
    await user.click(screen.getByRole('button', { name: 'Agregar' }));

    const codes = await screen.findByRole('region', { name: 'Códigos oficiales' });
    expect(await within(codes).findByText('Ubigeo RENIEC 1501')).toBeInTheDocument();
    expect(within(codes).queryByText(/UBIGEO-RENIEC/)).not.toBeInTheDocument();
  });

  it('no deja agregar un código sin sistema ni valor, y dice cuál falta', async () => {
    const { store, department } = seeded();
    const { user } = renderMdm({ path: placeUrl(department.id), role: 'RESPONSABLE_MDM', store });

    await user.click(await screen.findByRole('button', { name: 'Agregar código' }));
    await user.click(screen.getByRole('button', { name: 'Agregar' }));

    expect((await screen.findAllByText('Elige el sistema de códigos.')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Escribe el código.').length).toBeGreaterThan(0);
  });

  it('vence un código no principal: no se borra y su vigencia deja de ser indefinida', async () => {
    const { store } = seeded();
    const province = limaProvince(store);
    const analyst = renderMdm({ path: placeUrl(province.id), role: 'RESPONSABLE_MDM', store });
    await analyst.user.click(await screen.findByRole('button', { name: 'Agregar código' }));
    await analyst.user.selectOptions(await screen.findByRole('combobox', { name: 'Sistema de códigos (obligatorio)' }), 'UBIGEO-RENIEC');
    await analyst.user.type(screen.getByRole('textbox', { name: 'Código (obligatorio)' }), '1501');
    await analyst.user.click(screen.getByRole('button', { name: 'Agregar' }));
    const codes = await screen.findByRole('region', { name: 'Códigos oficiales' });
    await within(codes).findByText('Ubigeo RENIEC 1501');

    const openBefore = within(codes).getAllByText(/— vigente$/).length;
    await analyst.user.click(within(codes).getByRole('button', { name: 'Vencer Ubigeo RENIEC 1501' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Vencer el código Ubigeo RENIEC 1501?' });
    await analyst.user.click(within(dialog).getByRole('button', { name: 'Vencer' }));

    await waitFor(() => expect(within(codes).getAllByText(/— vigente$/).length).toBe(openBefore - 1));
    expect(within(codes).getByText('Ubigeo RENIEC 1501')).toBeInTheDocument();
  });

  it('desactiva y reactiva el lugar con confirmación, y avisa que revise las sedes que lo usan', async () => {
    const { store, place } = seeded();
    const { user } = renderMdm({ path: placeUrl(place.id), role: 'RESPONSABLE_MDM', store });

    await user.click(await screen.findByRole('button', { name: 'Desactivar lugar' }));
    const dialog = await screen.findByRole('dialog', { name: `¿Desactivar ${place.officialName}?` });
    expect(within(dialog).getByText(/Revisa antes la lista «Sedes que usan este lugar»/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar lugar' }));

    expect(await screen.findByText('Desactivado')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Reactivar lugar' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reactivar lugar' }));
    expect(await screen.findByText('Vigente')).toBeInTheDocument();
  });

  it('no se puede desactivar un lugar con lugares activos que dependen de él, y el mensaje dice qué hacer', async () => {
    const { store, department } = seeded();
    const { user } = renderMdm({ path: placeUrl(department.id), role: 'RESPONSABLE_MDM', store });

    await user.click(await screen.findByRole('button', { name: 'Desactivar lugar' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desactivar lugar' }));

    expect(await screen.findByText('Este lugar contiene otros lugares activos, así que no se puede desactivar.')).toBeInTheDocument();
    expect(screen.getByText('Desactiva primero los lugares que contiene.')).toBeInTheDocument();
  });
});

describe('Observación 11: textos de la ficha en palabras', () => {
  it('el código oficial principal muestra el nombre del sistema, no su código técnico', async () => {
    const { store, place } = seeded();
    renderMdm({ path: placeUrl(place.id), role: 'CONSULTOR', store });

    const general = await screen.findByRole('region', { name: 'Datos del lugar' });
    expect(await within(general).findByText('Ubigeo INEI')).toBeInTheDocument();
    expect(within(general).queryByText(/UBIGEO-INEI/)).not.toBeInTheDocument();
  });

  it('la ficha del país dice el código postal en palabras y el nivel con su nombre, y deja el código técnico como detalle', async () => {
    renderMdm({ path: '/mdm/geografia/paises/PE', role: 'CONSULTOR' });

    expect(await screen.findByText('Se usa código postal: 5 dígitos.')).toBeInTheDocument();
    expect(screen.queryByText(/\^\[0-9\]/)).not.toBeInTheDocument();
    expect(await screen.findByText(/1\. Departamento/)).toBeInTheDocument();
    expect(screen.getByText(/\(ADM1\)/)).toBeInTheDocument();
  });
});

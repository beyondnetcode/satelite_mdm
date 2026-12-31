import { MdmProblemError, type GeoReferenceInput, type MdmGateway, type MovePlaceRequest, type TerritorialSchemaInput } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderMdm } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';

/*
 * G-779: reubicar el padre (PL-12), punto de referencia (PL-13) y cambio de una escalera ya declarada (CO-06 con
 * If-Match). Contra el mock del contrato, con los datos de ejemplo.
 */

const DEPARTMENT_ID = '90000000-0000-4000-8000-000000000002';
const PROVINCE_ID = '90000000-0000-4000-8000-000000000003';
const DISTRICT_ID = '90000000-0000-4000-8000-000000000004';

function placeUrl(id: string): string {
  return `/mdm/geography/places/${id}`;
}

function problem(status: number, code: string): MdmProblemError {
  return new MdmProblemError({ title: 'x', detail: null, instance: 'prueba', errors: {}, status, code } as never, 'prueba');
}

/** Miraflores cargado bajo Barranca por error: se corrige hacia Lima, que es la provincia de su código. */
function misplacedDistrict() {
  const store = new MdmMockStore();
  const district = store.geoPlaces.get(DISTRICT_ID);
  const barranca = [...store.geoPlaces.values()].find((place) => place.canonicalCode?.value === '1502');
  if (district === undefined || barranca === undefined) throw new Error('La semilla debe traer Miraflores y Barranca');
  district.parentId = barranca.id;
  return { store, district };
}

async function pickParent(user: ReturnType<typeof renderMdm>['user'], search: string, optionName: string): Promise<void> {
  await user.type(await screen.findByRole('combobox', { name: /Nuevo lugar superior/ }), search);
  await user.click(await screen.findByRole('option', { name: optionName }));
}

describe('PL-12: mover un lugar a otro lugar superior', () => {
  it('quien no mantiene Geografía no ve «Mover de lugar superior»; el primer nivel y los lugares con dependientes tampoco lo ofrecen', async () => {
    const { store } = misplacedDistrict();
    const consultant = renderMdm({ path: placeUrl(DISTRICT_ID), role: 'CONSULTOR', store });
    await screen.findByRole('heading', { level: 1, name: 'Miraflores' });
    expect(screen.queryByRole('button', { name: 'Mover de lugar superior' })).not.toBeInTheDocument();
    consultant.unmount();

    const department = renderMdm({ path: placeUrl(DEPARTMENT_ID), role: 'RESPONSABLE_MDM', store });
    await screen.findByRole('button', { name: 'Corregir nombre' });
    expect(screen.queryByRole('button', { name: 'Mover de lugar superior' })).not.toBeInTheDocument();
    department.unmount();

    renderMdm({ path: placeUrl(PROVINCE_ID), role: 'RESPONSABLE_MDM', store });
    expect(await screen.findByText(/no se puede mover porque tiene \d+ lugares que dependen de él/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mover de lugar superior' })).not.toBeInTheDocument();
  });

  it('mueve el lugar con la versión del lugar en If-Match, pide el motivo y la ficha muestra el lugar superior nuevo', async () => {
    const { store, district } = misplacedDistrict();
    const versionBefore = district.version;
    const move = vi.fn<(placeId: string, request: MovePlaceRequest, ifMatch: number) => void>();
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, {
        movePlace: (placeId, request, ifMatch) => {
          move(placeId, request, ifMatch);
          return gateway.movePlace(placeId, request, ifMatch);
        },
      });
    const { user } = renderMdm({ path: placeUrl(DISTRICT_ID), role: 'RESPONSABLE_MDM', store, decorateGateway });

    await user.click(await screen.findByRole('button', { name: 'Mover de lugar superior' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mover Miraflores a otro lugar superior' });
    expect(within(dialog).getByText('Barranca')).toBeInTheDocument();
    await pickParent(user, 'Lima', 'Lima › Lima › Perú');
    await user.click(within(dialog).getByRole('button', { name: 'Mover' }));
    // El motivo es obligatorio: sin él no se envía.
    expect((await within(dialog).findAllByText('Escribe el motivo de la corrección, hasta 500 caracteres.')).length).toBeGreaterThan(0);
    expect(move).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole('textbox', { name: /Motivo/ }), 'Distrito cargado bajo otra provincia');
    await user.click(within(dialog).getByRole('button', { name: 'Mover' }));

    expect(await screen.findByText('Miraflores ahora depende de Lima.')).toBeInTheDocument();
    expect(move).toHaveBeenCalledWith(DISTRICT_ID, { newParentId: PROVINCE_ID, reason: 'Distrito cargado bajo otra provincia' }, versionBefore);
    const hierarchy = await screen.findByRole('region', { name: 'Jerarquía territorial' });
    await waitFor(() => expect(within(hierarchy).getAllByRole('link').map((link) => link.getAttribute('href'))).toContain(placeUrl(PROVINCE_ID)));
  });

  it('un código que no empieza por el del lugar superior se explica con nombres y códigos, y conserva lo escrito', async () => {
    const { store } = misplacedDistrict();
    const { user } = renderMdm({ path: placeUrl(DISTRICT_ID), role: 'RESPONSABLE_MDM', store });

    await user.click(await screen.findByRole('button', { name: 'Mover de lugar superior' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mover Miraflores a otro lugar superior' });
    // Barranca (1502) es el padre actual y no se ofrece; Huaura (1508) es de otro código.
    await pickParent(user, 'Huaura', 'Huaura › Lima › Perú');
    await user.type(within(dialog).getByRole('textbox', { name: /Motivo/ }), 'Prueba');
    await user.click(within(dialog).getByRole('button', { name: 'Mover' }));

    expect((await within(dialog).findAllByText(/El código oficial de Miraflores \(150122\) no empieza con el de «Huaura» \(1508\)/)).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('textbox', { name: /Motivo/ })).toHaveValue('Prueba');
  });

  it('ante 412 avisa que otra persona cambió el lugar, conserva el borrador y «Recargar y revisar» adopta la versión nueva', async () => {
    const { store, district } = misplacedDistrict();
    const versionBefore = district.version;
    const sent: number[] = [];
    let attempts = 0;
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, {
        movePlace: (placeId, request, ifMatch) => {
          attempts += 1;
          sent.push(ifMatch);
          if (attempts === 1) {
            return gateway.correctOfficialName(placeId, { languageCode: 'es', officialName: 'Miraflores (otra persona)', reason: 'Otra persona' }, ifMatch).then(() => Promise.reject(problem(412, 'precondition.failed')));
          }
          return gateway.movePlace(placeId, request, ifMatch);
        },
      });
    const { user } = renderMdm({ path: placeUrl(DISTRICT_ID), role: 'RESPONSABLE_MDM', store, decorateGateway });

    await user.click(await screen.findByRole('button', { name: 'Mover de lugar superior' }));
    const dialog = await screen.findByRole('dialog');
    await pickParent(user, 'Lima', 'Lima › Lima › Perú');
    await user.type(within(dialog).getByRole('textbox', { name: /Motivo/ }), 'Corrección');
    await user.click(within(dialog).getByRole('button', { name: 'Mover' }));

    expect(await within(dialog).findByText('Otra persona cambió este lugar mientras decidías. Revisa su estado antes de continuar.')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: /Motivo/ })).toHaveValue('Corrección');
    await user.click(within(dialog).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByText(/Otra persona cambió este lugar/)).not.toBeInTheDocument());
    await user.click(within(dialog).getByRole('button', { name: 'Mover' }));

    expect(await screen.findByText(/ahora depende de Lima\./)).toBeInTheDocument();
    expect(sent).toEqual([versionBefore, versionBefore + 1]);
  });
});

describe('PL-13: punto de referencia', () => {
  it('un lugar sin punto lo dice y lo fija con latitud, longitud, precisión y fuente, con la versión del lugar en If-Match', async () => {
    const store = new MdmMockStore();
    const district = store.geoPlaces.get(DISTRICT_ID);
    if (district === undefined) throw new Error('semilla');
    const versionBefore = district.version;
    const put = vi.fn<(placeId: string, input: GeoReferenceInput, ifMatch: number) => void>();
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, {
        putGeoReference: (placeId, input, ifMatch) => {
          put(placeId, input, ifMatch);
          return gateway.putGeoReference(placeId, input, ifMatch);
        },
      });
    const { user } = renderMdm({ path: placeUrl(DISTRICT_ID), role: 'RESPONSABLE_MDM', store, decorateGateway });

    const panel = await screen.findByRole('region', { name: 'Punto de referencia' });
    expect(within(panel).getByText(/no tiene punto de referencia/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Fijar punto de referencia' }));
    const dialog = await screen.findByRole('dialog', { name: 'Punto de referencia de Miraflores' });
    await user.type(within(dialog).getByRole('textbox', { name: /Latitud/ }), '-12,1211');
    await user.type(within(dialog).getByRole('textbox', { name: /Longitud/ }), '-77.0297');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /Precisión/ }), 'Locality');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /Fuente del punto/ }), 'INEI');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar punto' }));

    expect(await screen.findByText('Punto de referencia guardado.')).toBeInTheDocument();
    expect(put).toHaveBeenCalledWith(DISTRICT_ID, { latitude: -12.1211, longitude: -77.0297, precision: 'Locality', sourceCode: 'INEI', sourceVersion: null }, versionBefore);
    expect(await within(panel).findByText('-12.1211, -77.0297')).toBeInTheDocument();
    expect(within(panel).getByText('Localidad')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Corregir punto de referencia' })).toBeInTheDocument();
  });

  it('una latitud fuera de rango, sin precisión o sin fuente se explica campo por campo y no se envía', async () => {
    const put = vi.fn();
    const decorateGateway = (gateway: MdmGateway): MdmGateway => overrideGateway(gateway, { putGeoReference: (...args) => { put(); return gateway.putGeoReference(...args); } });
    const { user } = renderMdm({ path: placeUrl(DISTRICT_ID), role: 'RESPONSABLE_MDM', decorateGateway });

    await user.click(await screen.findByRole('button', { name: 'Fijar punto de referencia' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: /Latitud/ }), '95');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar punto' }));

    expect((await within(dialog).findAllByText('Escribe la latitud en grados decimales, entre -90 y 90 (por ejemplo, -12.0464).')).length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText('Escribe la longitud en grados decimales, entre -180 y 180 (por ejemplo, -77.0428).').length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText('Elige qué tan exacto es el punto.').length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText(/Elige de dónde sale el punto/).length).toBeGreaterThan(0);
    expect(put).not.toHaveBeenCalled();
  });

  it('quien no mantiene Geografía ve el punto pero no el botón para cambiarlo', async () => {
    renderMdm({ path: placeUrl(DISTRICT_ID), role: 'CONSULTOR' });
    const panel = await screen.findByRole('region', { name: 'Punto de referencia' });
    expect(within(panel).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('CO-06: cambiar una escalera ya declarada', () => {
  function countryUrl(): string {
    return '/mdm/geography/countries/PE';
  }

  it('quien no aprueba Geografía no ve «Cambiar escalera territorial»', async () => {
    renderMdm({ path: countryUrl(), role: 'CONSULTOR' });
    await screen.findByText(/1\. Departamento/);
    expect(screen.queryByRole('button', { name: 'Cambiar escalera territorial' })).not.toBeInTheDocument();
  });

  it('renombra un nivel con lugares con la versión de la escalera en If-Match, y bloquea recodificarlo o quitarlo', async () => {
    const store = new MdmMockStore();
    const version = store.geoCountries.get('PE')?.schema?.version;
    if (version === undefined) throw new Error('La semilla debe declarar la escalera de Perú');
    const change = vi.fn<(countryCode: string, input: TerritorialSchemaInput, ifMatch: number) => void>();
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, {
        changeTerritorialSchema: (countryCode, input, ifMatch) => {
          change(countryCode, input, ifMatch);
          return gateway.changeTerritorialSchema(countryCode, input, ifMatch);
        },
      });
    const { user } = renderMdm({ path: countryUrl(), role: 'RESPONSABLE_MDM', store, decorateGateway });

    await user.click(await screen.findByRole('button', { name: 'Cambiar escalera territorial' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cambiar la escalera territorial de Perú' });
    const level3 = within(within(dialog).getByRole('group', { name: 'Nivel ADM3' }));
    expect(level3.getByRole('combobox', { name: /Esquema canónico/ })).toBeDisabled();
    expect(level3.getByText(/Este nivel ya tiene \d+ lugares: su sistema de códigos no se puede cambiar/)).toBeInTheDocument();
    // No se puede bajar de tres niveles: el tercero tiene lugares.
    const count = within(dialog).getByRole('combobox', { name: 'Cantidad de niveles' });
    expect(within(count).queryByRole('option', { name: '2' })).not.toBeInTheDocument();
    const label = level3.getByRole('textbox', { name: /Nombre local/ });
    await user.clear(label);
    await user.type(label, 'Distrito municipal');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Escalera territorial de «Perú» actualizada.')).toBeInTheDocument();
    expect(change).toHaveBeenCalledTimes(1);
    expect(change.mock.calls[0]?.[2]).toBe(version);
    expect(await screen.findByText(/3\. Distrito municipal/)).toBeInTheDocument();
  });

  it('ante 412 avisa que otra persona cambió la escalera, conserva el borrador y «Recargar y revisar» adopta la versión nueva', async () => {
    const store = new MdmMockStore();
    const version = store.geoCountries.get('PE')?.schema?.version;
    if (version === undefined) throw new Error('La semilla debe declarar la escalera de Perú');
    const sent: number[] = [];
    let attempts = 0;
    const decorateGateway = (gateway: MdmGateway): MdmGateway =>
      overrideGateway(gateway, {
        changeTerritorialSchema: async (countryCode, input, ifMatch) => {
          attempts += 1;
          sent.push(ifMatch);
          if (attempts === 1) {
            await gateway.changeTerritorialSchema(countryCode, { ...input, usesPostalCode: false, postalCodePattern: null }, ifMatch);
            throw problem(412, 'precondition.failed');
          }
          return gateway.changeTerritorialSchema(countryCode, input, ifMatch);
        },
      });
    const { user } = renderMdm({ path: countryUrl(), role: 'RESPONSABLE_MDM', store, decorateGateway });

    await user.click(await screen.findByRole('button', { name: 'Cambiar escalera territorial' }));
    const dialog = await screen.findByRole('dialog');
    const label = within(within(dialog).getByRole('group', { name: 'Nivel ADM1' })).getByRole('textbox', { name: /Nombre local/ });
    await user.clear(label);
    await user.type(label, 'Región');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(await within(dialog).findByText('Otra persona cambió la escalera mientras editabas. Tus cambios siguen aquí.')).toBeInTheDocument();
    expect(label).toHaveValue('Región');
    await user.click(within(dialog).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByText(/Otra persona cambió la escalera/)).not.toBeInTheDocument());
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Escalera territorial de «Perú» actualizada.')).toBeInTheDocument();
    expect(sent).toEqual([version, version + 1]);
  });
});

import { MdmNetworkError } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

const OWNER = 'RESPONSABLE_MDM';
const ANALYST = 'ANALISTA_DATOS_MAESTROS';
const READY = '/mdm/ports/imports/9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function lots(): HTMLElement {
  return screen.getByRole('table', { name: 'Lotes de importación de UN/LOCODE' });
}

describe('P-CEX-07 Importaciones de UN/LOCODE (US-CEX-025)', () => {
  it('lista los lotes con el pendiente de revisar primero, su estado y sus totales', async () => {
    renderMdm({ path: '/mdm/ports/imports', role: OWNER });
    expect(await screen.findByRole('heading', { level: 1, name: 'Importaciones de UN/LOCODE' })).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Lotes de importación de UN/LOCODE' });
    const rows = within(lots()).getAllByRole('row').slice(1);
    expect(within(rows[0] ?? lots()).getByRole('link', { name: 'UN/LOCODE 2025-1' })).toBeInTheDocument();
    expect(within(rows[0] ?? lots()).getByText('Listo para revisar')).toBeInTheDocument();
    expect(within(rows[0] ?? lots()).getByText('3 altas · 4 cambios · 1 baja')).toBeInTheDocument();
    expect(within(rows[1] ?? lots()).getByText('Aplicado')).toBeInTheDocument();
  });

  it('el analista sube la publicación: fuente fija, licencia de uso interno, y el lote aparece «Procesando»', async () => {
    const { user } = renderMdm({ path: '/mdm/ports', role: ANALYST });
    await screen.findByRole('heading', { level: 1, name: 'Puertos' });
    await user.click(screen.getByRole('button', { name: 'Importar UN/LOCODE' }));
    const dialog = await screen.findByRole('dialog', { name: 'Importar UN/LOCODE' });
    expect(within(dialog).getByText('UN/LOCODE (UNECE)')).toBeInTheDocument();
    expect(within(dialog).getByText('Uso interno, no redistribuible')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Subir' }));
    // El envío corre en una transición (useActionState): bajo carga el error se pinta en un render posterior; se espera.
    expect((await within(dialog).findAllByText('Elige el archivo de la publicación.')).length).toBeGreaterThan(0);
    await user.upload(within(dialog).getByLabelText(/^Archivo/), new File(['PE,PEPIO,Pisco'], 'loc252csv.csv', { type: 'text/csv' }));
    await user.type(within(dialog).getByRole('textbox', { name: /^Versión de la publicación/ }), '2025-2');
    await user.type(within(dialog).getByRole('textbox', { name: /^Fecha de corte del dato/ }), '31/12/2025');
    await user.click(within(dialog).getByRole('button', { name: 'Subir' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Importaciones de UN/LOCODE' })).toBeInTheDocument();
    expect(await screen.findByText('Importación recibida. Te avisaremos cuando el resumen esté listo.')).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Lotes de importación de UN/LOCODE' });
    expect(within(lots()).getByRole('link', { name: 'UN/LOCODE 2025-2' })).toBeInTheDocument();
    expect(within(lots()).getByText('Procesando')).toBeInTheDocument();
  });

  it('el mismo archivo otra vez es 409 en «Archivo» con «Abrir importación»', async () => {
    const { user } = renderMdm({ path: '/mdm/ports/imports', role: ANALYST });
    await user.click(await screen.findByRole('button', { name: 'Importar UN/LOCODE' }));
    const dialog = await screen.findByRole('dialog', { name: 'Importar UN/LOCODE' });
    const file = new File(['x'], 'loc251csv.zip');
    Object.defineProperty(file, 'size', { value: 4_512_337 });
    await user.upload(within(dialog).getByLabelText(/^Archivo/), file);
    await user.type(within(dialog).getByRole('textbox', { name: /^Versión de la publicación/ }), '2025-1');
    await user.type(within(dialog).getByRole('textbox', { name: /^Fecha de corte del dato/ }), '30/06/2025');
    await user.click(within(dialog).getByRole('button', { name: 'Subir' }));
    expect(await within(dialog).findByRole('link', { name: 'Abrir importación' })).toBeInTheDocument();
    expect(within(dialog).getAllByText('Este archivo de UNECE ya se importó.').length).toBeGreaterThan(0);
  });

  it('sin respuesta, dice que no se sabe si el archivo llegó, enlaza a Importaciones y vuelve a pedir la lista', async () => {
    const listed = vi.fn();
    const { user } = renderMdm({
      path: '/mdm/ports/imports',
      role: ANALYST,
      decorateGateway: (base) => ({
        ...base,
        listImports: (query, options) => {
          listed();
          return base.listImports(query, options);
        },
        uploadImport: () => Promise.reject(new MdmNetworkError('mdm-http-upload-0001', { timedOut: true })),
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Importar UN/LOCODE' }));
    const dialog = await screen.findByRole('dialog', { name: 'Importar UN/LOCODE' });
    await user.upload(within(dialog).getByLabelText(/^Archivo/), new File(['PE,PEPIO,Pisco'], 'loc252csv.csv', { type: 'text/csv' }));
    await user.type(within(dialog).getByRole('textbox', { name: /^Versión de la publicación/ }), '2025-2');
    await user.type(within(dialog).getByRole('textbox', { name: /^Fecha de corte del dato/ }), '31/12/2025');
    await waitFor(() => expect(listed).toHaveBeenCalled());
    const before = listed.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Subir' }));
    const link = await within(dialog).findByRole('link', { name: 'Ver importaciones' });
    expect(link).toHaveAttribute('href', '/mdm/ports/imports');
    expect(within(dialog).getByLabelText(/^Archivo/)).toHaveAccessibleDescription(
      'No recibimos respuesta y no sabemos si el archivo llegó. Compruébalo en «Importaciones» antes de volver a subirlo.',
    );
    expect(screen.queryByText(/No se guardó nada/)).not.toBeInTheDocument();
    await waitFor(() => expect(listed.mock.calls.length).toBeGreaterThan(before));
  });
});

describe('P-CEX-08 Resumen y aprobación (US-CEX-026)', () => {
  it('el responsable ve el resumen, no puede aprobar con pendientes, decide en bloque y aprueba', async () => {
    const store = new MdmMockStore();
    const { user } = renderMdm({ path: READY, role: OWNER, store });
    expect(await screen.findByRole('heading', { level: 1, name: 'Importación UN/LOCODE 2025-1' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: '3 altas · 4 cambios · 1 baja propuesta como desactivación' })).toBeInTheDocument();
    expect(screen.getByText('4 requieren tu decisión')).toBeInTheDocument();
    expect(await screen.findByText('Nombre: Paita → Paíta')).toBeInTheDocument();
    expect(screen.getByText('Pasará a inactivo.')).toBeInTheDocument();
    // Cada campo de la diferencia con su nombre en español y la fecha civil en dd/mm/aaaa, como el resto de la pantalla.
    expect(screen.getAllByText('Fecha del estado UNECE: — → 30/06/2025').length).toBeGreaterThan(0);
    expect(screen.getAllByText('País: — → PE').length).toBeGreaterThan(0);

    const approve = screen.getByRole('button', { name: 'Aprobar importación' });
    expect(approve).toHaveAttribute('aria-disabled', 'true');
    expect(approve).toHaveAccessibleDescription('Quedan 4 diferencias que requieren tu decisión.');
    await user.click(approve);
    expect(screen.getByRole('button', { name: /^Requieren decisión/ })).toHaveAttribute('aria-pressed', 'true');

    await user.click(await screen.findByRole('checkbox', { name: 'Seleccionar las pendientes cargadas' }));
    await user.click(screen.getByRole('button', { name: 'Aceptar las seleccionadas' }));
    expect(await screen.findByText('4 diferencias decididas.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Aprobar importación' })).not.toHaveAttribute('aria-disabled'));
    await user.click(screen.getByRole('button', { name: 'Excluir PEPAI' }));
    await screen.findByText('1 diferencia decidida.');

    await user.click(screen.getByRole('button', { name: 'Aprobar importación' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Aprobar la importación de UN/LOCODE 2025-1?' });
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(await within(dialog).findByText('Se aplicarán 7 diferencias y se excluirá 1. Las bajas pasan a inactivo; nada se borra. Esta acción no se deshace.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar importación' }));
    expect(await screen.findByText('Importación aplicada: 7 cambios aplicados, 1 excluido.')).toBeInTheDocument();
    const desaguadero = [...store.geoPlaces.values()].find((place) => place.tradeLocation?.unLocode === 'PEDES');
    expect(desaguadero?.status).toBe('Inactive');
  });

  describe('decidir en bloque no pisa lo que otra persona decidió mientras tanto (D-138)', () => {
    const LOT = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    const OTHERS = 'Exclude';

    /** Mientras se envía la primera decisión, otra persona excluye una de las marcadas; la primera acaba en 412 o sin respuesta. */
    async function raced(mark: 'todas' | 'solo la suya', lostResponse: boolean) {
      const store = new MdmMockStore();
      const diffs = store.geoImports.get(LOT)?.diffs ?? [];
      const theirs = diffs.find((diff) => diff.requiresDecision);
      if (theirs === undefined) throw new Error('Falta la diferencia de ejemplo');
      const sent: string[][] = [];
      const { user } = renderMdm({
        path: READY,
        role: OWNER,
        store,
        decorateGateway: (base) => ({
          ...base,
          decideImportDiffs: async (id, request, version) => {
            sent.push(request.decisions.map(({ diffId }) => diffId));
            if (sent.length === 1) {
              await base.decideImportDiffs(id, { decisions: [{ diffId: theirs.id, decision: OTHERS }] }, version);
              if (lostResponse) throw new MdmNetworkError('mdm-http-0001', { mayHaveSaved: true });
            }
            return base.decideImportDiffs(id, request, version);
          },
        }),
      });
      await user.click(await screen.findByRole('checkbox', { name: mark === 'todas' ? 'Seleccionar las pendientes cargadas' : `Seleccionar ${theirs.codeValue}` }));
      await user.click(screen.getByRole('button', { name: 'Aceptar las seleccionadas' }));
      expect(await screen.findByText('3 requieren tu decisión')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('checkbox', { name: `Seleccionar ${theirs.codeValue}` })).not.toBeInTheDocument());
      return { user, sent, theirs, decisionOfTheirs: () => diffs.find(({ id }) => id === theirs.id)?.decision };
    }

    it.each([['un 412', false], ['una escritura sin respuesta', true]])('tras %s, repetir envía solo lo marcado que sigue pendiente', async (_case, lostResponse) => {
      const { user, sent, theirs, decisionOfTheirs } = await raced('todas', lostResponse);
      const accept = screen.getByRole('button', { name: 'Aceptar las seleccionadas' });
      await waitFor(() => expect(accept).toBeEnabled());
      await user.click(accept);
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent[0]).toContain(theirs.id);
      expect(sent[1]).toEqual(sent[0]?.filter((id) => id !== theirs.id));
      expect(await screen.findByText('3 diferencias decididas.')).toBeInTheDocument();
      expect(decisionOfTheirs()).toBe(OTHERS);
    });

    it('mientras se vuelven a leer las diferencias no se puede repetir: lo de la otra persona aún no se ve', async () => {
      let hold = false;
      let release: () => void = () => undefined;
      const { user } = renderMdm({
        path: READY,
        role: OWNER,
        decorateGateway: (base) => ({
          ...base,
          listImportDiffs: async (...args) => {
            if (hold) await new Promise<void>((resolve) => { release = resolve; });
            return base.listImportDiffs(...args);
          },
          decideImportDiffs: async (id, request, version) => {
            await base.decideImportDiffs(id, { decisions: request.decisions.slice(0, 1) }, version);
            hold = true;
            return base.decideImportDiffs(id, request, version);
          },
        }),
      });
      await user.click(await screen.findByRole('checkbox', { name: 'Seleccionar las pendientes cargadas' }));
      await user.click(screen.getByRole('button', { name: 'Aceptar las seleccionadas' }));
      expect(await screen.findByText('3 requieren tu decisión')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Aceptar las seleccionadas' })).toBeDisabled();
      hold = false;
      release();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Aceptar las seleccionadas' })).toBeEnabled());
    });

    it('si nada de lo marcado sigue pendiente, no se envía nada', async () => {
      const { user, sent, decisionOfTheirs } = await raced('solo la suya', false);
      for (const name of ['Aceptar las seleccionadas', 'Excluir las seleccionadas']) {
        await user.click(screen.getByRole('button', { name }));
        expect(screen.getByRole('button', { name })).toBeDisabled();
      }
      expect(sent).toHaveLength(1);
      expect(decisionOfTheirs()).toBe(OTHERS);
    });
  });

  it('si el catálogo cambió desde el cálculo, aprobar dice que se suba de nuevo el archivo', async () => {
    const store = new MdmMockStore();
    const batch = store.geoImports.get('9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d');
    for (const diff of batch?.diffs ?? []) diff.decision = 'Accept';
    const paita = store.geoPlaces.get('90000000-0000-4000-8000-000000000801');
    if (paita !== undefined) paita.version += 1;
    const { user } = renderMdm({ path: READY, role: OWNER, store });
    await user.click(await screen.findByRole('button', { name: 'Aprobar importación' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Aprobar importación' }));
    expect(await screen.findByText('El catálogo cambió después de calcular estas diferencias. Sube de nuevo el archivo para recalcularlas.')).toBeInTheDocument();
  });

  it('un lote aplicado con errores dice cuántos fallaron y cómo reintentarlos', async () => {
    const store = new MdmMockStore();
    const batch = store.geoImports.get('9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d');
    if (batch === undefined) throw new Error('Falta el lote de ejemplo');
    batch.status = 'AppliedWithErrors';
    for (const diff of batch.diffs) diff.applyStatus = 'Applied';
    const [first] = batch.diffs;
    if (first !== undefined) Object.assign(first, { applyStatus: 'Failed', applyError: 'El lugar cambió en MDM después de aprobar el lote.' });
    renderMdm({ path: READY, role: OWNER, store });
    expect(await screen.findByText('Importación aplicada con errores: 7 cambios aplicados, 1 fallido, 0 excluidos.')).toBeInTheDocument();
    expect(screen.getByText(/sube otra vez el mismo archivo/)).toHaveTextContent('para conservar la corrección, excluye esa diferencia');
    expect(await screen.findByText('El lugar cambió en MDM después de aprobar el lote.')).toBeInTheDocument();
  });

  it('rechazar exige motivo y deja el lote «Rechazado»', async () => {
    const { user } = renderMdm({ path: READY, role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Rechazar la importación?' });
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }));
    expect(within(dialog).getByRole('textbox', { name: /^Motivo/ })).toHaveAccessibleDescription('Indica por qué rechazas la importación.');
    await user.type(within(dialog).getByRole('textbox', { name: /^Motivo/ }), 'Archivo equivocado');
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }));
    expect(await screen.findByText('Importación rechazada. Nada cambió en el catálogo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprobar importación' })).not.toBeInTheDocument();
  });

  it('el analista ve el resumen en solo lectura, sin aprobar, rechazar ni decidir', async () => {
    renderMdm({ path: READY, role: ANALYST });
    expect(await screen.findByText('Esta importación la aprueba el responsable de MDM.')).toBeInTheDocument();
    expect(await screen.findByText('Nombre: Paita → Paíta')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprobar importación' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Aceptar/ })).not.toBeInTheDocument();
  });
});

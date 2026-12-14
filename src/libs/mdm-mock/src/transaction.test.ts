import type { ImportDiffQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/*
 * Toda escritura del simulador es todo o nada, como la transacción del API: si falla a mitad, el almacén queda
 * exactamente como estaba (G-1641). Caso de la auditoría: «Aprobar importación» (IM-06) aplica las diferencias en un
 * bucle y un alta sin padre lanzaba tras dejar aplicadas las anteriores.
 */

const READY_IMPORT = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const ALL_DIFFS: ImportDiffQuery = { kind: null, requiresDecision: null, decision: null, applyStatus: null, limit: 50, cursor: null };

/** Todo el estado observable del almacén (colecciones y contadores), copiado para compararlo después. */
function stateOf(store: MdmMockStore): unknown {
  return structuredClone(Object.fromEntries(Object.entries(store)));
}

/** Lote listo para aprobar: todas las diferencias aceptadas. Devuelve la versión del lote. */
async function decideAll(mock: MockMdmGateway): Promise<number> {
  const batch = await mock.getImport(READY_IMPORT);
  const pending = (await mock.listImportDiffs(READY_IMPORT, { ...ALL_DIFFS, requiresDecision: true })).items;
  const decided = await mock.decideImportDiffs(READY_IMPORT, { decisions: pending.map((diff) => ({ diffId: diff.id, decision: 'Accept' })) }, batch.version);
  return decided.version;
}

function setup() {
  const store = new MdmMockStore();
  const mock = new MockMdmGateway({ store, clock: fixedClock('2026-11-03'), actor: 'prueba', role: 'RESPONSABLE_MDM' });
  return { store, mock };
}

describe('escrituras atómicas del simulador', () => {
  it('IM-06 con un alta sin padre al final del lote: falla y el almacén queda igual, sin cambiar la identidad', async () => {
    const { store, mock } = setup();
    const version = await decideAll(mock);
    const batch = store.geoImports.get(READY_IMPORT);
    if (batch === undefined) throw new Error('La semilla debe traer el lote listo para revisar');
    const added = batch.diffs.find((diff) => diff.kind === 'Added' && diff.entry !== null);
    if (added === undefined || added.entry === null) throw new Error('El lote debe traer altas');
    // El alta huérfana va la última: las diferencias anteriores llegan a aplicarse antes del fallo.
    const orphan = { ...added, entry: { ...added.entry, unLocode: 'ZZXXX', ubigeo: '000000' } };
    batch.diffs = [...batch.diffs.filter((diff) => diff !== added), orphan];
    const changedId = batch.diffs.find((diff) => diff.kind === 'Changed' && diff.targetPlaceId !== null)?.targetPlaceId ?? null;
    const changed = changedId === null ? undefined : store.geoPlaces.get(changedId);
    if (changed === undefined) throw new Error('El lote debe traer un cambio sobre un puerto');
    const before = stateOf(store);
    const placesBefore = store.geoPlaces.size;

    await expect(mock.approveImport(READY_IMPORT, { reason: null }, version)).rejects.toThrow('Sin padre para ZZXXX');

    expect(stateOf(store)).toEqual(before);
    expect(store.geoPlaces.size).toBe(placesBefore);
    expect(store.geoImports.get(READY_IMPORT)).toBe(batch);
    expect(store.geoPlaces.get(changed.id)).toBe(changed);
    expect(batch.status).toBe('ReadyForReview');
    expect(batch.diffs.every((diff) => diff.applyStatus !== 'Applied')).toBe(true);
  });

  it('IM-06 correcto se confirma: el lote avanza y las altas quedan en el canónico', async () => {
    const { store, mock } = setup();
    const version = await decideAll(mock);
    const placesBefore = store.geoPlaces.size;

    const accepted = await mock.approveImport(READY_IMPORT, { reason: null }, version);

    expect(accepted.status).toBe('Applying');
    expect(store.geoPlaces.size).toBe(placesBefore + 3);
    expect(store.geoImports.get(READY_IMPORT)?.diffs.filter((diff) => diff.applyStatus === 'Applied').length).toBeGreaterThan(0);
  });

  it('una escritura asíncrona que se rechaza deshace también la secuencia de ids y los contadores', async () => {
    const store = new MdmMockStore();
    const before = stateOf(store);

    const failing = store.transaction(async () => {
      store.newId();
      store.dangerousGoodsCatalogVersion += 1;
      store.tenants.clear();
      await Promise.resolve();
      throw new Error('fallo a mitad');
    });

    await expect(failing).rejects.toThrow('fallo a mitad');
    expect(stateOf(store)).toEqual(before);
  });

  it('las transacciones se encolan: deshacer una no pisa lo que la siguiente confirma', async () => {
    const store = new MdmMockStore();
    const catalogVersion = store.dangerousGoodsCatalogVersion;

    const failing = store.transaction(async () => {
      await Promise.resolve();
      throw new Error('fallo');
    });
    const committed = store.transaction(() => {
      store.dangerousGoodsCatalogVersion += 1;
      return store.dangerousGoodsCatalogVersion;
    });

    await expect(failing).rejects.toThrow('fallo');
    await expect(committed).resolves.toBe(catalogVersion + 1);
    expect(store.dangerousGoodsCatalogVersion).toBe(catalogVersion + 1);
  });
});

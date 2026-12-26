import { MdmProblemError, type MdmGateway, type MdmProblem } from '@mdm/contracts';
import { MdmMockStore, MockMdmGateway, fixedClock } from '@mdm/mock';
import { screen, within } from '@testing-library/react';
import { renderMdm, type MdmRenderOptions } from './mdm-harness.tsx';

/*
 * Utilidades de las pruebas de la ficha (P-MDM-02): abrir una organización de la semilla en una sección y fabricar
 * respuestas de error del contrato. SOLO PARA PRUEBAS.
 */

export function partyIdOf(store: MdmMockStore, code: string): string {
  const party = [...store.parties.values()].find((item) => item.code === code);
  if (party === undefined) throw new Error(`No existe ${code} en la semilla`);
  return party.id;
}

export interface OpenPartyOptions extends Omit<MdmRenderOptions, 'path'> {
  /** `?seccion=`: `roles`, `establecimientos`… */
  readonly section?: string;
}

/** Plazo del `beforeAll` que precarga la ficha: el mismo que `testTimeout` de `vitest.config.ts`. */
export const PARTY_PAGE_PRELOAD_TIMEOUT = 20_000;

/**
 * Precarga el módulo de la ficha antes de la primera prueba del archivo (G-694, G-688). `MdmRoutes` carga `PartyPage`
 * con `lazy`, y la primera ficha que se abre en cada proceso de Vitest transforma y evalúa todo su árbol dentro de la
 * espera de `findByRole` del encabezado: en frío cuesta el doble que en caliente y, con lint, build y pruebas en
 * paralelo, agotaba los 5 s de `asyncUtilTimeout`. Importado aquí, `lazy` resuelve sobre el módulo ya evaluado y la
 * espera solo mide el pintado. Úsese como `beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT)`.
 */
export async function preloadPartyPage(): Promise<void> {
  await import('../presentation/features/party/PartyPage.tsx');
}

/** Abre la ficha de `code` (con un almacén propio, o el dado) y espera a que cargue. */
export async function openPartySection(code: string, options: OpenPartyOptions = {}) {
  const store = options.store ?? new MdmMockStore();
  const partyId = partyIdOf(store, code);
  const query = options.section === undefined ? '' : `?seccion=${options.section}`;
  const rendered = renderMdm({ ...options, store, path: `/mdm/socios-de-negocio/${partyId}${query}` });
  await screen.findByRole('heading', { level: 1, name: code });
  return { ...rendered, partyId };
}

/**
 * Quita a `code` su ubicación propia (D-1057): el país vuelve a derivarse del primario vigente (D-1056) y la sede nueva
 * nace con la cascada vacía, como antes de D-1057.
 */
export function storeWithoutLocation(code: string, store: MdmMockStore = new MdmMockStore()): MdmMockStore {
  const party = store.parties.get(partyIdOf(store, code));
  if (party === undefined) throw new Error(`No existe ${code} en la semilla`);
  party.location = null;
  return store;
}

/** Le da a una organización de la semilla un rol vigente desde 2020 (G-790: las relaciones exigen roles en los extremos). */
export function grantRole(store: MdmMockStore, code: string, roleTypeCode: string): void {
  const party = [...store.parties.values()].find((item) => item.code === code);
  if (party === undefined) throw new Error(`No existe ${code} en la semilla`);
  party.roles.push({ roleId: store.newId(), roleTypeCode, status: 'Active', validFrom: '2020-01-01', validTo: null });
}

/** El simulador sobre `store`, para preparar datos por los mismos casos de uso que la pantalla (con el reloj fijo de la semilla). */
export function fixtureGateway(store: MdmMockStore): MdmGateway {
  return new MockMdmGateway({ store, clock: fixedClock('2026-10-24'), actor: 'prueba' });
}

/**
 * Hace de `code` una empresa que DEJÓ de ser del grupo: termina su rol `INTERNAL_COMPANY` (P-15) con «hasta» `validTo`, y la cascada
 * de INV-PTY-30 termina sus unidades de negocio. La semilla ya no trae ninguna: solo ORG, ORG TRANSPORTES y UNILOG tienen el
 * rol (D-962, enmienda del 2026-11-06).
 */
export async function endGroupRole(store: MdmMockStore, code: string, validTo: string): Promise<void> {
  const api = fixtureGateway(store);
  const party = await api.getParty(partyIdOf(store, code));
  const role = party.roles.find((item) => item.roleTypeCode === 'INTERNAL_COMPANY' && item.status === 'Active');
  if (role === undefined) throw new Error(`${code} no es empresa del grupo en la semilla`);
  await api.terminateRole(party.id, role.roleId, { validTo, reason: null }, party.version);
}

/**
 * Deja sin sedes, relaciones ni claves externas a una organización de la semilla. La semilla llena todas las pestañas
 * para que cualquier ficha sirva de ejemplo; las pruebas de estados vacíos parten de aquí en vez de suponer que alguna
 * organización quedó incompleta.
 */
export function clearPartyTabs(store: MdmMockStore, code: string): void {
  const party = store.parties.get(partyIdOf(store, code));
  if (party === undefined) throw new Error(`No existe ${code} en la semilla`);
  party.establishments.length = 0;
  for (const [id, relationship] of store.relationships) if (relationship.fromPartyId === party.id || relationship.toPartyId === party.id) store.relationships.delete(id);
  for (const [id, reference] of store.externalReferences) if (reference.partyId === party.id) store.externalReferences.delete(id);
}

/**
 * Almacén con el catálogo de sistemas reducido al ERP de la carga inicial de mdm-api (PROD y sus tres tipos). La semilla trae
 * además los sistemas internos de la suite (propuesta G-972), los externos de demostración SAP y WMS y la instancia PRD-100 del
 * ERP (D-962); con varios sistemas que admiten el objeto, «Vincular» no elige ninguno. Las pruebas que dan por hecho que el
 * sistema único y su instancia única llegan elegidos parten de aquí.
 */
export function storeWithErpOnly(): MdmMockStore {
  const store = new MdmMockStore();
  for (const code of store.externalSystems.keys()) if (code !== 'ERP') store.externalSystems.delete(code);
  const erp = store.externalSystems.get('ERP');
  if (erp !== undefined) {
    erp.instances = erp.instances.filter((entry) => entry.code === 'PROD');
    erp.objectTypes = erp.objectTypes.filter((type) => ['COMPANY', 'ESTABLISHMENT', 'SALES_SERVICE'].includes(type.code));
  }
  return store;
}

/** Elige el ERP de producción en «Vincular» cuando el catálogo tiene varios sistemas y el ERP varias instancias. */
export async function chooseErpProduction(user: { selectOptions: (element: Element, value: string) => Promise<void> }, dialog: HTMLElement): Promise<void> {
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Sistema (obligatorio)' }), 'ERP');
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Instancia (obligatorio)' }), 'PROD');
}

/**
 * Añade a una organización una referencia ANTERIOR al catálogo de sistemas (G-564), que sale «sin conciliar». La semilla ya no trae
 * ninguna: mdm-api rechaza al vincular lo que no casa con el catálogo (X-02), así que solo existen por datos previos (D-962).
 */
export function addLegacyReference(
  store: MdmMockStore,
  code: string,
  key: { readonly system: string; readonly instance: string; readonly objectType: string; readonly value: string; readonly establishment?: string },
): string {
  const party = store.parties.get(partyIdOf(store, code));
  if (party === undefined) throw new Error(`No existe ${code} en la semilla`);
  const establishment = key.establishment === undefined ? undefined : party.establishments.find((item) => item.code === key.establishment);
  const id = store.newId();
  store.externalReferences.set(id, {
    id,
    systemCode: key.system,
    systemInstance: key.instance,
    externalObjectType: key.objectType,
    externalKey: key.value,
    mdmObjectType: establishment === undefined ? 'PARTY' : 'ESTABLISHMENT',
    mdmObjectId: establishment?.id ?? party.id,
    partyId: party.id,
    syncStatus: 'PendingSync',
    lastSyncedVersion: null,
    version: 1,
    createdAt: '2024-03-01T14:00:00.000+00:00',
    createdBy: 'integrador-erp',
    updatedAt: null,
    updatedBy: null,
  });
  return id;
}

/** La clave de la sede PIURA de ORG como dato anterior al catálogo (ERP / QAS / BRANCH: el catálogo no declara QAS). */
export function storeWithLegacyPiuraKey(): MdmMockStore {
  const store = new MdmMockStore();
  for (const reference of store.externalReferences.values()) {
    if (reference.externalKey === '1000-02') Object.assign(reference, { systemInstance: 'QAS' });
  }
  return store;
}

/** `403` `auth.forbidden` como lo dará el servidor. */
export function forbiddenError(): MdmProblemError {
  const problem: MdmProblem = { title: 'Prohibido', detail: null, instance: 'prueba-0403', errors: {}, status: 403, code: 'auth.forbidden' };
  return new MdmProblemError(problem, 'prueba-0403');
}

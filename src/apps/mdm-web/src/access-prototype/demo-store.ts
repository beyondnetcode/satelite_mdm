import { MdmMockStore, createSeed } from '@mdm/mock';
import { DEMO_TENANT } from './access-data.ts';

/*
 * ALMACÉN SIMULADO DEL TENANT DEMO: la semilla de demostración de siempre, con las mismas organizaciones que cualquier tenant del mock.
 */

const holder: { store: MdmMockStore | null } = { store: null };

/** El almacén del prototipo, uno por pestaña: lo que una persona cambia lo ven las demás al cambiar de persona. */
export function demoStore(): MdmMockStore {
  holder.store ??= new MdmMockStore(createSeed(), { tenantCode: DEMO_TENANT.code });
  return holder.store;
}

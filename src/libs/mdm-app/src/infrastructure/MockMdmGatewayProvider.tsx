import { withResponseValidation, type MdmGateway } from '@mdm/contracts';
import { MdmMockStore, MockMdmGateway, type MdmSimulationMode } from '@mdm/mock';
import type { NetworkMode } from '@suite/contracts';
import { createContext, use, useMemo } from 'react';
import { MdmGatewayContext } from '../application/gateway-context.ts';
import { useMdmSession } from '../application/session-context.ts';
import type { MdmGatewayProviderProps } from './MdmGatewayProvider.tsx';

/*
 * ÚNICO punto de MDM que conoce `@mdm/mock`. Solo lo carga `MdmGatewayProvider` bajo demanda cuando el origen de
 * datos del build es `mock` (pruebas, desarrollo sin API, composición local): el build de producción usa el cliente
 * HTTP y no lo incluye. La validación de las respuestas en la frontera (`withResponseValidation`) se aplica igual.
 */
const globalStore = new MdmMockStore();

/** Costura de pruebas: un almacén propio y un gateway decorado, sin que cada prueba comparta estado. */
export interface MdmTestData {
  readonly store?: MdmMockStore;
  /** Sustituye partes del gateway (p. ej. para forzar un fallo solo al listar). */
  readonly decorateGateway?: (base: MdmGateway) => MdmGateway;
}

export const MdmTestDataContext = createContext<MdmTestData | null>(null);

/** Los modos de red de la suite que MDM simula; el resto se comporta como `normal`. */
function simulationOf(mode: NetworkMode): MdmSimulationMode {
  return mode === 'empty' || mode === 'error' ? mode : 'normal';
}

type Method = (...args: unknown[]) => unknown;

/**
 * El mock es una clase: sus métodos viven en el prototipo y un decorador que hace `{ ...base, … }` los perdería
 * (`getPlace is not a function`). Se le entregan como propiedades propias, ligadas a la instancia.
 */
function withOwnMethods(gateway: MockMdmGateway): MdmGateway {
  const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(gateway) as object).filter((name) => name !== 'constructor');
  const bag = gateway as unknown as Record<string, unknown>;
  return Object.fromEntries(methods.flatMap((name) => (typeof bag[name] === 'function' ? [[name, (bag[name] as Method).bind(gateway)]] : []))) as unknown as MdmGateway;
}

export function MockMdmGatewayProvider({ children, settings, actor }: MdmGatewayProviderProps) {
  const testData = use(MdmTestDataContext);
  const store = testData?.store ?? globalStore;
  const decorate = testData?.decorateGateway;
  // El mock aplica la matriz supuesta y responde `403` como lo hará el servidor (SU-MDM-02).
  const { role } = useMdmSession();
  const value = useMemo(() => {
    const mock = new MockMdmGateway({ store, latencyMs: settings.latencyMs, mode: simulationOf(settings.mode), actor, role });
    return withResponseValidation(decorate === undefined ? mock : decorate(withOwnMethods(mock)));
  }, [store, decorate, settings.latencyMs, settings.mode, actor, role]);
  return <MdmGatewayContext value={value}>{children}</MdmGatewayContext>;
}

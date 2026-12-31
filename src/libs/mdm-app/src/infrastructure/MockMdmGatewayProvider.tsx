import { withResponseValidation, type MdmGateway } from '@mdm/contracts';
import { MdmMockTenantStores, MockMdmGateway, systemClockIn, type MdmMockStore, type MdmSimulationMode } from '@mdm/mock';
import type { NetworkMode } from '@suite/contracts';
import { createContext, use, useCallback, useEffect, useMemo, useRef } from 'react';
import { readBook } from '../application/data-connections.ts';
import { demoEdgeAddress, publishToDemoEdge } from '../application/demo-edge-client.ts';
import { useTenantCountry, useTenantTimeZone } from '../application/tenant-region.ts';
import { DemoEdgeGatewayContext, MdmGatewayContext } from '../application/gateway-context.ts';
import { useMdmSession } from '../application/session-context.ts';
import type { MdmGatewayProviderProps } from './MdmGatewayProvider.tsx';

/*
 * ÚNICO punto de MDM que conoce `@mdm/mock`. Solo lo carga `MdmGatewayProvider` bajo demanda cuando el origen de
 * datos del build es `mock` (pruebas, desarrollo sin API, composición local): el build de producción usa el cliente
 * HTTP y no lo incluye. La validación de las respuestas en la frontera (`withResponseValidation`) se aplica igual.
 */
/*
 * Un almacén POR TENANT, nunca uno global (regla del propietario: MDM filtra siempre por el tenant de la sesión). Cada tenant
 * arranca con su propia copia de la semilla de demostración (criterio en `@mdm/mock`, `MdmMockTenantStores`): lo que se crea o
 * se modifica en uno no aparece en otro. Dura lo que la pestaña, como antes el almacén global.
 */
const tenantStores = new MdmMockTenantStores();

/** Costura de pruebas: un almacén propio y un gateway decorado, sin que cada prueba comparta estado. */
export interface MdmTestData {
  /** Un almacén fijo, sea cual sea el tenant (la mayoría de las pruebas de pantalla). */
  readonly store?: MdmMockStore;
  /** Almacenes por tenant propios de la prueba, para comprobar el aislamiento sin tocar los de la pestaña. */
  readonly stores?: MdmMockTenantStores;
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

/** Varias escrituras seguidas (una organización y sus sedes) se cuentan como una. */
const SETTLE_MILLISECONDS = 300;

/** Con el borde de demostración encendido, cada escritura llega a los sistemas del tenant. Sin él, no hace nada. */
function useWritesToDemoEdge(gateway: MdmGateway, { tenantCode }: MdmGatewayProviderProps['scope']): () => void {
  const countryCode = useTenantCountry();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), [gateway]);
  return useCallback(() => {
    if (demoEdgeAddress() === null) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const { connections } = readBook(tenantCode);
      if (connections.length > 0) void publishToDemoEdge({ tenantCode, gateway, countryCode, connections, key: null });
    }, SETTLE_MILLISECONDS);
  }, [gateway, tenantCode, countryCode]);
}

export function MockMdmGatewayProvider({ children, settings, actor, scope }: MdmGatewayProviderProps) {
  const testData = use(MdmTestDataContext);
  // El tenant de la sesión elige el almacén; dentro de él se ve todo (no hay filtro por sede).
  const store = testData?.store ?? (testData?.stores ?? tenantStores).for(scope.tenantCode);
  const decorate = testData?.decorateGateway;
  // El mock aplica la matriz supuesta y responde `403` como lo hará el servidor (SU-MDM-02).
  const { role } = useMdmSession();
  const timeZone = useTenantTimeZone();
  const clock = useMemo(() => systemClockIn(timeZone), [timeZone]);
  const forDemoEdge = useMemo(() => new MockMdmGateway({ store, scope, clock }), [store, scope, clock]);
  const onWrite = useWritesToDemoEdge(forDemoEdge, scope);
  const value = useMemo(() => {
    const mock = new MockMdmGateway({ onWrite, store, latencyMs: settings.latencyMs, mode: simulationOf(settings.mode), actor, role, scope, clock });
    return withResponseValidation(decorate === undefined ? mock : decorate(withOwnMethods(mock)));
  }, [store, decorate, settings.latencyMs, settings.mode, actor, role, scope, onWrite, clock]);
  return (
    <MdmGatewayContext value={value}>
      <DemoEdgeGatewayContext value={forDemoEdge}>{children}</DemoEdgeGatewayContext>
    </MdmGatewayContext>
  );
}

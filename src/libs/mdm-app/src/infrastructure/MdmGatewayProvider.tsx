import { withResponseValidation, type MdmScope } from '@mdm/contracts';
import type { NetworkSettings } from '@suite/contracts';
import type { CommunicationNode } from '@suite/studio';
import { PageLoading } from '@suite/ui';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, type ComponentType, type ReactNode } from 'react';
import { MdmGatewayContext } from '../application/gateway-context.ts';
import { MDM_BFF_BASE } from '../presentation/mdm-roots.ts';
import { createHttpMdmGateway } from './http/http-mdm-gateway.ts';
import { createHttpTransport } from './http/http-transport.ts';
import { refreshAfterUnansweredWrite } from './query-client.ts';

/*
 * Punto único de cableado del puerto de datos de MDM. El origen lo fija el build del remote (`MDM_DATA_SOURCE`):
 * - `http` (producción): cliente HTTP de la API de Party, geografía y servicios por el BFF, validado en la frontera.
 * - `mock` (pruebas, desarrollo sin API y composición local): `@mdm/mock`, cargado SOLO bajo demanda. Con `http` la
 *   rama del `import()` es código muerto y el mock no entra en el bundle (ADR-0246 D10, criterio 9).
 */

export interface MdmGatewayProviderProps {
  readonly children: ReactNode;
  readonly settings: NetworkSettings;
  /** Quién escribe: queda en la auditoría del mock; con HTTP lo deriva el servidor de la sesión. */
  readonly actor: string;
  /** Nodo de comunicación del tenant (Studio, D-053): origen de datos, base y tope. Sin él, los de fábrica. */
  readonly node?: CommunicationNode | null;
  /**
   * Alcance de la sesión: solo el tenant (no hay filtro por sede, decisión del propietario 2026-12-18). Con HTTP no viaja nada:
   * el tenant lo pone el BFF a partir del JWT; con el simulador, el tenant elige el almacén.
   */
  readonly scope: MdmScope;
}

type MockProvider = ComponentType<MdmGatewayProviderProps>;

/** Las pruebas registran el mock de forma estática (`@mdm/app/testing`) para que el montaje sea síncrono. */
let registeredMock: MockProvider | null = null;

export function registerMockGatewayProvider(provider: MockProvider): void {
  registeredMock = provider;
}

const LazyMock: MockProvider | null =
  import.meta.env.VITE_MDM_DATA_SOURCE === 'http'
    ? null
    : lazy(() => import('./MockMdmGatewayProvider.tsx').then((module) => ({ default: module.MockMdmGatewayProvider })));

function HttpMdmGatewayProvider({
  children,
  baseUrl,
  timeoutMs,
}: Pick<MdmGatewayProviderProps, 'children'> & { readonly baseUrl: string; readonly timeoutMs: number | undefined }) {
  const queryClient = useQueryClient();
  // La base es la del BFF de MDM (ADR-0246 D4): el mismo origen; la sesión —y con ella el tenant— viaja en su cookie.
  const gateway = useMemo(
    () =>
      withResponseValidation(
        createHttpMdmGateway(
          createHttpTransport({
            baseUrl,
            ...(timeoutMs === undefined ? {} : { timeoutMs }),
            onUnansweredWrite: () => void refreshAfterUnansweredWrite(queryClient),
          }),
        ),
      ),
    [baseUrl, timeoutMs, queryClient],
  );
  return <MdmGatewayContext value={gateway}>{children}</MdmGatewayContext>;
}

export function MdmGatewayProvider(props: MdmGatewayProviderProps) {
  const node = props.node ?? null;
  const Mock = registeredMock ?? LazyMock;
  // El nodo del tenant elige el origen; un build `http` no lleva el mock y siempre habla con la API.
  if (import.meta.env.VITE_MDM_DATA_SOURCE === 'http' || node?.dataSource === 'http' || Mock === null) {
    return (
      <HttpMdmGatewayProvider baseUrl={node?.baseUrl ?? MDM_BFF_BASE} timeoutMs={node?.timeoutMs}>
        {props.children}
      </HttpMdmGatewayProvider>
    );
  }
  return (
    <Suspense fallback={<PageLoading />}>
      <Mock {...props} />
    </Suspense>
  );
}

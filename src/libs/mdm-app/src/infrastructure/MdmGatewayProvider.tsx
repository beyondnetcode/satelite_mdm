import { withResponseValidation } from '@mdm/contracts';
import type { NetworkSettings } from '@suite/contracts';
import { PageLoading } from '@suite/ui';
import { lazy, Suspense, useMemo, type ComponentType, type ReactNode } from 'react';
import { MdmGatewayContext } from '../application/gateway-context.ts';
import { MDM_BFF_BASE } from '../presentation/mdm-roots.ts';
import { createHttpMdmGateway } from './http/http-mdm-gateway.ts';
import { createHttpTransport } from './http/http-transport.ts';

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

function HttpMdmGatewayProvider({ children }: Pick<MdmGatewayProviderProps, 'children'>) {
  // La base es la del BFF de MDM (ADR-0246 D4): el mismo origen; la sesión viaja en su cookie.
  const gateway = useMemo(() => withResponseValidation(createHttpMdmGateway(createHttpTransport({ baseUrl: MDM_BFF_BASE }))), []);
  return <MdmGatewayContext value={gateway}>{children}</MdmGatewayContext>;
}

export function MdmGatewayProvider(props: MdmGatewayProviderProps) {
  if (import.meta.env.VITE_MDM_DATA_SOURCE === 'http') return <HttpMdmGatewayProvider>{props.children}</HttpMdmGatewayProvider>;
  const Mock = registeredMock ?? LazyMock;
  if (Mock === null) return null;
  return (
    <Suspense fallback={<PageLoading />}>
      <Mock {...props} />
    </Suspense>
  );
}

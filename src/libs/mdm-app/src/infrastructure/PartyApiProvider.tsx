import { withResponseValidation } from '@mdm/contracts';
import type { CommunicationNode } from '@suite/studio';
import type { QueryClient } from '@tanstack/react-query';
import { use, useMemo, useState, type ReactNode } from 'react';
import { MdmPartyApiContext, PartyAreaDataContext, type PartyAreaData } from '../application/party-api.ts';
import { MDM_BFF_BASE } from '../presentation/mdm-roots.ts';
import { createHttpMdmGateway } from './http/http-mdm-gateway.ts';
import { createHttpSuiteTenantGateway } from './http/http-suite-tenant-gateway.ts';
import { createHttpTransport } from './http/http-transport.ts';
import { createMdmQueryClient, refreshAfterUnansweredWrite } from './query-client.ts';

/**
 * Cliente de `mdm-api` para el área de socios y Geografía. Todo va a la API, también lo que aún no sirve: responde un error y nunca un
 * dato de ejemplo.
 */
function partyGateways(node: CommunicationNode | null, queryClient: QueryClient): Pick<PartyAreaData, 'gateway' | 'tenants'> {
  const baseUrl = node?.baseUrl ?? MDM_BFF_BASE;
  const transport = createHttpTransport({
    baseUrl,
    ...(node === null ? {} : { timeoutMs: node.timeoutMs }),
    onUnansweredWrite: () => void refreshAfterUnansweredWrite(queryClient),
  });
  return { gateway: withResponseValidation(createHttpMdmGateway(transport)), tenants: createHttpSuiteTenantGateway(transport) };
}

/** Prepara el área de socios si el anfitrión dice que `mdm-api` está detrás; si no, no cambia nada. Va dentro de `MdmGatewayProvider`. */
export function PartyApiProvider({ node, children }: { readonly node: CommunicationNode | null; readonly children: ReactNode }) {
  const enabled = use(MdmPartyApiContext);
  // Una caché por montaje de MDM, no por visita al área: volver a la lista conserva lo ya leído.
  const [queryClient] = useState(() => createMdmQueryClient({ retryReads: node?.retryReads !== false }));
  const data = useMemo<PartyAreaData | null>(() => (enabled ? { ...partyGateways(node, queryClient), queryClient } : null), [enabled, node, queryClient]);
  return <PartyAreaDataContext value={data}>{children}</PartyAreaDataContext>;
}

import { withResponseValidation, type MdmGateway } from '@mdm/contracts';
import type { CommunicationNode } from '@suite/studio';
import { use, useMemo, useState, type ReactNode } from 'react';
import { useMdmGateway } from '../application/gateway-context.ts';
import { MdmPartyApiContext, PartyAreaDataContext, type PartyAreaData } from '../application/party-api.ts';
import { MDM_BFF_BASE } from '../presentation/mdm-roots.ts';
import { createHttpMdmGateway } from './http/http-mdm-gateway.ts';
import { createHttpTransport } from './http/http-transport.ts';
import { createMdmQueryClient } from './query-client.ts';

/**
 * Cliente de `mdm-api` para el área de socios. Todo va a la API, también lo que aún no sirve: responde un error y nunca un dato de
 * ejemplo. La única excepción es la lista de países, que solo da nombre a los códigos ISO mientras Geografía no esté en la API.
 */
function partyGateway(simulator: MdmGateway, node: CommunicationNode | null): MdmGateway {
  const baseUrl = node?.baseUrl ?? MDM_BFF_BASE;
  const api = withResponseValidation(createHttpMdmGateway(createHttpTransport({ baseUrl, ...(node === null ? {} : { timeoutMs: node.timeoutMs }) })));
  return { ...api, listCountries: (filter, options) => simulator.listCountries(filter, options) };
}

/** Prepara el área de socios si el anfitrión dice que `mdm-api` está detrás; si no, no cambia nada. Va dentro de `MdmGatewayProvider`. */
export function PartyApiProvider({ node, children }: { readonly node: CommunicationNode | null; readonly children: ReactNode }) {
  const enabled = use(MdmPartyApiContext);
  const simulator = useMdmGateway();
  // Una caché por montaje de MDM, no por visita al área: volver a la lista conserva lo ya leído.
  const [queryClient] = useState(() => createMdmQueryClient({ retryReads: node?.retryReads !== false }));
  const data = useMemo<PartyAreaData | null>(() => (enabled ? { gateway: partyGateway(simulator, node), queryClient } : null), [enabled, simulator, node, queryClient]);
  return <PartyAreaDataContext value={data}>{children}</PartyAreaDataContext>;
}

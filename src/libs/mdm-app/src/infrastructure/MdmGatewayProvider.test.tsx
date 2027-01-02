import type { MdmScope } from '@mdm/contracts';
import type { NetworkSettings } from '@suite/contracts';
import type { CommunicationNode } from '@suite/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMdmGateway } from '../application/gateway-context.ts';
import { MdmGatewayProvider } from './MdmGatewayProvider.tsx';

/** Con la API, el alcance es solo el tenant y no viaja en ninguna cabecera: no hay filtro por sede (decisión del propietario 2026-12-18). */

const SETTINGS: NetworkSettings = { latencyMs: 0, mode: 'normal', suite: { umsDown: false, maintenance: false, expires: false } };
const HTTP_NODE: CommunicationNode = { moduleCode: 'MDM', dataSource: 'http', baseUrl: '/api/mdm', timeoutMs: 5000, retryReads: false };

function ReadRoleTypes() {
  const gateway = useMdmGateway();
  useEffect(() => {
    gateway.listRoleTypes({ partyType: null, includeInactive: true }).catch(() => undefined);
  }, [gateway]);
  return null;
}

async function headersSentWith(scope: MdmScope): Promise<Headers> {
  const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
  vi.stubGlobal('fetch', fetchFn);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MdmGatewayProvider settings={SETTINGS} actor="prueba" node={HTTP_NODE} scope={scope}>
        <ReadRoleTypes />
      </MdmGatewayProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(fetchFn).toHaveBeenCalled());
  return new Headers(fetchFn.mock.calls[0]?.[1]?.headers);
}

describe('alcance de la sesión con la API', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('nunca envía X-Branch-Id', async () => {
    const headers = await headersSentWith({ tenantCode: 'DOUKAST' });
    expect(headers.has('X-Branch-Id')).toBe(false);
  });

  it('nunca envía el tenant: lo pone el BFF a partir del JWT', async () => {
    const headers = await headersSentWith({ tenantCode: 'DOUKAST' });
    expect([...headers.keys()].some((name) => name.includes('tenant'))).toBe(false);
    expect([...headers.values()]).not.toContain('DOUKAST');
  });
});

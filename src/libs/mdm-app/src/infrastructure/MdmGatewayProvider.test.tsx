import type { MdmScope } from '@mdm/contracts';
import type { NetworkSettings } from '@suite/contracts';
import type { CommunicationNode } from '@suite/studio';
import { render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMdmGateway } from '../application/gateway-context.ts';
import { MdmGatewayProvider } from './MdmGatewayProvider.tsx';

/** Con la API, la sede seleccionada de la sesión llega a cada petición en `X-Branch-Id`, y solo si se conoce su id. */

const SETTINGS: NetworkSettings = { latencyMs: 0, mode: 'normal', suite: { umsDown: false, maintenance: false, expires: false } };
const HTTP_NODE: CommunicationNode = { moduleCode: 'MDM', dataSource: 'http', baseUrl: '/api/mdm', timeoutMs: 5000, retryReads: false };
const BRANCH_ID = '6f1c2a4e-3b7d-4e8a-9c5f-1d2e3f4a5b6c';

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
    <MdmGatewayProvider settings={SETTINGS} actor="prueba" node={HTTP_NODE} scope={scope}>
      <ReadRoleTypes />
    </MdmGatewayProvider>,
  );
  await waitFor(() => expect(fetchFn).toHaveBeenCalled());
  return new Headers(fetchFn.mock.calls[0]?.[1]?.headers);
}

describe('alcance de la sesión con la API', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('con sede seleccionada y su id en MDM, envía X-Branch-Id', async () => {
    const headers = await headersSentWith({ tenantCode: 'DOUKAST', branch: { id: BRANCH_ID, code: 'UNI_CALLAO', name: 'Operaciones Callao' } });
    expect(headers.get('X-Branch-Id')).toBe(BRANCH_ID);
  });

  it('sin sede no la envía', async () => {
    const headers = await headersSentWith({ tenantCode: 'DOUKAST', branch: null });
    expect(headers.has('X-Branch-Id')).toBe(false);
  });

  it('con una sede de la que solo se conoce el nombre no la envía: el id no se inventa', async () => {
    const headers = await headersSentWith({ tenantCode: 'DOUKAST', branch: { id: null, code: 'Callao', name: 'Callao' } });
    expect(headers.has('X-Branch-Id')).toBe(false);
  });

  it('nunca envía el tenant: lo pone el BFF a partir del JWT', async () => {
    const headers = await headersSentWith({ tenantCode: 'DOUKAST', branch: { id: BRANCH_ID, code: 'UNI_CALLAO', name: 'Operaciones Callao' } });
    expect([...headers.keys()].some((name) => name.includes('tenant'))).toBe(false);
    expect([...headers.values()]).not.toContain('DOUKAST');
  });
});

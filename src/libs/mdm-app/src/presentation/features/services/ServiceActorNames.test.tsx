import type { MdmGateway } from '@mdm/contracts';
import { SERVICE_IDS } from '@mdm/mock';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderMdm } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';

/** `sub` de UMS como los guarda `mdm-api` (G-565): Rosa Medina mira; Carmen Ríos es otra persona. */
const ROSA = '0be70000-0000-4000-8000-000000000005';
const CARMEN = '0be70000-0000-4000-8000-000000000006';
const ANY_GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function withGuidActors(base: MdmGateway): MdmGateway {
  return overrideGateway(base, {
    getService: async (serviceId, options) => {
      const service = await base.getService(serviceId, options);
      return { ...service, createdBy: ROSA, updatedBy: CARMEN, activationRequestedBy: ROSA, activatedBy: CARMEN };
    },
  });
}

describe('Ficha del servicio, pestaña «Datos»: quién hizo cada cosa sin GUID (G-565)', () => {
  it('nombra con la sesión a quien mira y como «otro usuario» a los demás', async () => {
    const { container } = renderMdm({
      path: `/mdm/servicios/${SERVICE_IDS.distribution}`,
      user: { id: ROSA, fullName: 'Rosa Medina' },
      decorateGateway: withGuidActors,
    });
    const created = await screen.findByText(/· Rosa Medina$/);
    // D-1072: fecha y hora con segundos en la región del navegador (en-US en jsdom); el ISO, solo en `dateTime`.
    expect(created.textContent).toMatch(/^.+\d{1,2}:\d{2}:\d{2}(\s[ap]\.\sm\.)? · Rosa Medina$/);
    expect(created.querySelector('time')?.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(screen.getByText(/· otro usuario$/)).toBeInTheDocument();
    expect(screen.getByText(/solicitó Rosa Medina · aprobó otro usuario$/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(ANY_GUID);
  });

  it('sin coincidir con la sesión, ningún actor se muestra como GUID', async () => {
    const { container } = renderMdm({ path: `/mdm/servicios/${SERVICE_IDS.distribution}`, decorateGateway: withGuidActors });
    expect(await screen.findByText(/solicitó otro usuario · aprobó otro usuario$/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(ANY_GUID);
  });
});

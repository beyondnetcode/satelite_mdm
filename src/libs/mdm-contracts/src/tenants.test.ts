import { describe, expect, it } from 'vitest';
import { parseOrNull } from './parse.ts';
import { parseTenant, parseTenantPage } from './tenants.ts';

/** Ficha y listado del Tenant con la forma de `mdm-api` (API-MDM-001 1.0.0, `openapi-tenants-mdm-001.yaml`). */

const LINKED = {
  id: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11',
  code: 'ORG',
  name: 'ORG S.A.',
  status: 'Active',
  version: 3,
  identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20100412447' },
  organization: {
    partyId: '1b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11',
    code: 'ORG',
    legalName: 'ORG S.A.',
    tradeName: null,
    status: 'Active',
    primaryIdentifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20100412447' },
  },
  branchSource: 'Organization',
  branchProposal: null,
  parent: null,
  branches: [
    {
      id: '2b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11',
      code: 'CALLAO',
      kindCode: 'BRANCH',
      name: 'Sede Callao',
      // La dirección del Tenant no trae la vista del lugar (`geoPlace`): se lee como `null`.
      address: { line1: 'Av. 1', line2: null, geoPlaceId: null, ubigeo: '070101', department: 'Callao', province: 'Callao', district: 'Callao', postalCode: null, countryCode: 'PE', reference: null },
      taxEstablishmentCode: '0001',
      isPrincipal: true,
      isActive: true,
      isClosed: false,
      closedAt: null,
      closedBy: null,
    },
  ],
  createdAt: '2026-11-04T15:04:05.123+00:00',
  createdBy: 'carga-inicial',
  updatedAt: null,
  updatedBy: null,
};

describe('Tenant en la frontera (API-MDM-001 1.0.0)', () => {
  it('lee la ficha del vinculado; la sede sin `geoPlace` queda con `null`', () => {
    const tenant = parseOrNull(parseTenant, LINKED);
    expect(tenant?.organization?.code).toBe('ORG');
    expect(tenant?.branches[0]?.address.geoPlace).toBeNull();
  });

  it('falla cerrado si un Tenant sin organización dice que sus sedes son de la organización', () => {
    expect(parseTenant({ ...LINKED, organization: null }, '$')).toMatchObject({ ok: false, path: '$.branchSource' });
    expect(parseOrNull(parseTenant, { ...LINKED, status: 'Merged' })).toBeNull();
  });

  it('lee el listado por cursor y tolera lo nulo omitido', () => {
    const page = parseOrNull(parseTenantPage, {
      items: [{ id: LINKED.id, code: 'UNILOG', name: 'UNILOG', status: 'Suspended', version: 2, branchSource: 'Own', branchProposalPending: false }],
      hasMore: false,
    });
    expect(page).toMatchObject({ nextCursor: null, items: [{ identifier: null, partyId: null, organizationCode: null, updatedAt: null }] });
  });
});

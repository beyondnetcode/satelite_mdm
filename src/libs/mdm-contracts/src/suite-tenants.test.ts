import { describe, expect, it } from 'vitest';
import { parseOrNull } from './parse.ts';
import { parseSuiteTenantPage, parseTenantCompany } from './suite-tenants.ts';

const TENANT = { id: '0196f000-0000-7000-8000-000000000001', code: 'ACME', name: 'Acme', type: 'EXTERNAL', status: 'TRIAL', hasMdm: true, isOwn: true, region: null, syncedAt: '2026-12-29T10:00:00Z' };

describe('tenants de la suite (P-32 a P-36)', () => {
  it('lee la página y falla cerrado ante un estado que no conoce', () => {
    expect(parseOrNull(parseSuiteTenantPage, { items: [TENANT], nextCursor: null, hasMore: false })?.items).toEqual([TENANT]);
    expect(parseOrNull(parseSuiteTenantPage, { items: [{ ...TENANT, status: 'Active' }], nextCursor: null, hasMore: false })).toBeNull();
  });

  it('sin vínculo, la empresa llega con todo nulo', () => {
    expect(parseOrNull(parseTenantCompany, { tenantId: TENANT.id, isCurrentCompany: false })).toEqual({ tenantId: TENANT.id, partyId: null, code: null, legalName: null, taxId: null, isCurrentCompany: false, version: null });
  });
});

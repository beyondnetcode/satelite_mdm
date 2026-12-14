import { MdmProblemError, withResponseValidation, type ExternalReferenceQuery, type MdmGateway, type RelationshipQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';

/** R-01 y X-01 exigen filtro mínimo (API-MDM-002 0.27.0 §4.3, ADR-0283 D2), igual que `mdm-api`. */

function gateway(): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-11-14'), actor: 'prueba', role: null }));
}

async function problem(promise: Promise<unknown>): Promise<{ readonly status: number; readonly code: string }> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof MdmProblemError) return { status: error.problem.status, code: error.problem.code };
    throw error;
  }
  throw new Error('Se esperaba un error del contrato');
}

const RELATIONSHIPS: RelationshipQuery = { partyId: null, kindCode: null, currentOnly: false, page: 1, pageSize: 20 };
const REFERENCES: ExternalReferenceQuery = { partyId: null, mdmObject: null, externalKey: null, syncStatus: null, page: 1, pageSize: 20 };

describe('filtro mínimo de relaciones y referencias externas (API-MDM-002 0.27.0)', () => {
  it('R-01: sin filtro, o solo con currentOnly, es 422 filter_required', async () => {
    const api = gateway();
    expect(await problem(api.listRelationships(RELATIONSHIPS))).toMatchObject({ status: 422, code: 'validation.filter_required' });
    expect(await problem(api.listRelationships({ ...RELATIONSHIPS, currentOnly: true }))).toMatchObject({ status: 422 });
  });

  it('R-01: con partyId o kindCode responde', async () => {
    const api = gateway();
    await expect(api.listRelationships({ ...RELATIONSHIPS, partyId: ORG_PARTY_ID })).resolves.toHaveProperty('items');
    await expect(api.listRelationships({ ...RELATIONSHIPS, kindCode: 'PARENT_OF' })).resolves.toHaveProperty('items');
  });

  it('X-01: sin filtro es 422 filter_required; con partyId o reconciled responde', async () => {
    const api = gateway();
    expect(await problem(api.listExternalReferences(REFERENCES))).toMatchObject({ status: 422, code: 'validation.filter_required' });
    await expect(api.listExternalReferences({ ...REFERENCES, partyId: ORG_PARTY_ID })).resolves.toHaveProperty('items');
    await expect(api.listExternalReferences({ ...REFERENCES, reconciled: false })).resolves.toHaveProperty('items');
  });
});

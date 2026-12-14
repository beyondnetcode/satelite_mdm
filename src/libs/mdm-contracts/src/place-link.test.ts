import { describe, expect, it } from 'vitest';
import { parsePlaceResolution } from './geography.ts';
import { parsePlaceLinkReport } from './place-link.ts';

const ID = '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11';
const OTHER = '3f2b6c1e-0a4d-4e8b-9c71-5d2a8e6f0701';
const ROW = { partyId: ID, partyName: 'ACME', establishmentId: OTHER, code: 'LEG', name: 'Sede', isActive: true, countryCode: 'PE', ubigeo: '150101', department: 'LIMA', province: null, district: null };

describe('P-23 y P-24: informe de sedes sin lugar (0.9.0)', () => {
  it('lee el informe completo y rechaza un motivo que el contrato no declara', () => {
    const report = {
      dryRun: true,
      totalWithoutPlace: 2,
      linkableCount: 1,
      reviewCount: 1,
      linkedCount: 0,
      linkable: [{ establishment: ROW, place: { id: OTHER, officialName: 'Lima', status: 'Active' } }],
      review: [{ establishment: { ...ROW, ubigeo: null }, reason: 'ubigeo_missing', candidates: [] }],
      skipped: [],
    };

    expect(parsePlaceLinkReport(report, '$').ok).toBe(true);
    expect(parsePlaceLinkReport({ ...report, review: [{ ...report.review[0], reason: 'otro' }] }, '$')).toMatchObject({ ok: false, path: '$.review[0].reason' });
    expect(parsePlaceLinkReport({ ...report, linkedCount: -1 }, '$')).toMatchObject({ ok: false, path: '$.linkedCount' });
  });
});

describe('lector tolerante de Geografía', () => {
  it('mdm-api omite los campos nulos de las vistas: ausente se lee como null', () => {
    const place = {
      id: OTHER,
      type: 'AdministrativeDivision',
      status: 'Active',
      countryCode: 'PE',
      level: 3,
      levelLabel: 'Distrito',
      officialName: 'Lima',
      canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '150101' },
      parentId: ID,
      path: 'PE/15/1501/150101',
      displayPath: 'Lima › Lima › Lima › Perú',
      ancestors: [],
      validFrom: '2025-12-17',
      isCurrent: true,
      version: 1,
    };
    const resolution = {
      place,
      resolution: {
        matchedCode: { codeId: ID, schemeCode: 'UBIGEO-INEI', value: '150101', authority: 'INEI', isCanonical: true, validFrom: '2025-12-17', validTo: null, isCurrent: true, source: { code: 'INEI', version: '2025-12-17' }, license: { redistribution: 'InternalOnly', attributionText: null } },
        placeStatus: 'Active',
        successors: [],
      },
    };

    const parsed = parsePlaceResolution(resolution, '$');

    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.value.place.validTo).toBeNull();
  });
});

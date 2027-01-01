import type { ExternalSystem, PointProposal, SiteLocation } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { KEPT_AS_MANUAL, acceptProposal, acceptedPointOf, addressKeyOf, codingSystems, draftFromLocation, emptyLocationDraft, isPointOutdated, lacksExternalSystem, proposalRequestOf, toIdentifierRequest, toLocationInput, typeCoordinate, validateLocationDraft } from './site-location-form.ts';

const LICENSE = { sourceCode: 'GEO', authority: 'Proveedor', name: 'Condiciones', url: null, attributionText: null };
const PROPOSAL: PointProposal = { latitude: -12.0561234, longitude: -77.1345679, precision: 'Address', label: 'Av. Argentina 100', confidence: 1, isEstimated: false };
const DRAFT = { ...emptyLocationDraft('PE'), name: 'Almacén', line1: 'Av. Argentina 100', line2: 'Oficina 3', reference: 'Preguntar por Ana', city: 'Callao' };
const RULES = { creating: false, countryHasLadder: false, hadAddress: false };

/** El sitio que devolvería el servidor con ese punto. */
const savedWith = (point: SiteLocation['point']) =>
  ({ code: 'A', name: 'Almacén', locationTypeCode: 'SITE', countryCode: 'PE', geoPlaceId: null, parentLocationId: null, validFrom: '2026-01-01', validTo: null, address: { ...DRAFT, localityText: 'Callao', administrativeAreaText: null, postalCode: null, formattedLines: [] }, point }) as unknown as SiteLocation;

describe('Punto propuesto en el formulario de un sitio (LO-12)', () => {
  it('pide el punto sin la segunda línea ni la referencia, y no lo pide sin calle', () => {
    expect(proposalRequestOf(DRAFT)).toEqual({ countryCode: 'PE', geoPlaceId: null, address: { line1: 'Av. Argentina 100', localityText: 'Callao', administrativeAreaText: null, postalCode: null } });
    expect(proposalRequestOf({ ...DRAFT, line1: ' ' })).toBeNull();
  });

  it('aceptado, guarda la fuente con los seis decimales que admite el formulario; movido, es manual', () => {
    const draft = { ...DRAFT, ...acceptProposal(PROPOSAL, LICENSE, addressKeyOf(DRAFT)) };
    expect(validateLocationDraft(draft, RULES, '2026-06-15')).not.toHaveProperty('latitude');
    expect(toLocationInput(draft, null).point).toEqual({ latitude: -12.056123, longitude: -77.134568, elevationMeters: null, precision: 'Address', source: 'Geocoded', sourceCode: 'GEO', capturedAt: null });
    const moved = { ...draft, latitude: '-12.06' };
    expect(acceptedPointOf(moved)).toBeNull();
    expect(toLocationInput(moved, null).point).toMatchObject({ source: 'Manual', sourceCode: null });
  });

  it('uno ya guardado conserva su fuente y su fecha, y no reenvía la licencia', () => {
    const point = { latitude: -12.05, longitude: -77.13, elevationMeters: 5, precision: 'Address', source: 'Geocoded', sourceCode: 'GEO', license: LICENSE, capturedAt: '2026-06-01T00:00:00Z' } as const;
    const site = savedWith(point);
    const draft = draftFromLocation(site, []);
    const kept = Object.fromEntries(Object.entries(point).filter(([field]) => field !== 'license'));
    expect(toLocationInput(draft, site).point).toEqual(kept);
    expect(acceptedPointOf(draft)?.addressKey).toBe(addressKeyOf(draft));
    expect(addressKeyOf({ ...draft, line1: 'Otra 1' })).not.toBe(acceptedPointOf(draft)?.addressKey);

    // Con otra dirección no se envía; propuesto otra vez para ella es nuevo, aunque caiga en el mismo sitio.
    const moved = { ...draft, line1: 'Otra 1' };
    expect(isPointOutdated(moved)).toBe(true);
    expect(toLocationInput(moved, site).point).toBeNull();
    const again = { ...moved, ...acceptProposal({ ...PROPOSAL, latitude: point.latitude, longitude: point.longitude }, LICENSE, addressKeyOf(moved)) };
    expect(toLocationInput(again, site).point).toMatchObject({ source: 'Geocoded', sourceCode: 'GEO', capturedAt: null });
  });

  it('con la dirección cambiada, se conserva como manual o al escribir las mismas coordenadas (G-793)', () => {
    const point = { latitude: -12.05, longitude: -77.13, elevationMeters: null, precision: 'Exact', source: 'Geocoded', sourceCode: 'GEO', license: LICENSE, capturedAt: '2026-06-01T00:00:00Z' } as const;
    const site = savedWith(point);
    const draft = draftFromLocation(site, []);
    const manual = { latitude: -12.05, longitude: -77.13, elevationMeters: null, precision: 'Exact', source: 'Manual', sourceCode: null, capturedAt: null };

    const corrected = { ...draft, line1: 'Av. Argentina 101' };
    const kept = { ...corrected, ...KEPT_AS_MANUAL };
    expect(isPointOutdated(kept)).toBe(false);
    expect(toLocationInput(kept, site).point).toEqual(manual);
    // Ya es de la persona: otra corrección no lo quita.
    expect(toLocationInput({ ...kept, line1: 'Av. Argentina 102' }, site).point).toEqual(manual);

    const cleared = { ...corrected, ...typeCoordinate(corrected, 'latitude', '') };
    const typed = { ...cleared, ...typeCoordinate(cleared, 'latitude', '-12.05') };
    expect(toLocationInput(typed, site).point).toEqual(manual);

    // Con su dirección, escribir lo mismo no cambia de quién es.
    const emptied = { ...draft, ...typeCoordinate(draft, 'latitude', '') };
    expect(toLocationInput({ ...emptied, ...typeCoordinate(emptied, 'latitude', '-12.05') }, site).point).toMatchObject({ source: 'Geocoded', capturedAt: point.capturedAt });
  });
});

describe('Código de un sitio (LO-07)', () => {
  const PLANT = { scheme: 'ERP', externalSystemId: '', value: ' PLT-1 ', validFrom: '' } as const;

  it('el de otro sistema exige decir cuál, y solo él lo envía', () => {
    expect(lacksExternalSystem(PLANT)).toBe(true);
    expect(toIdentifierRequest({ ...PLANT, externalSystemId: 'x' })).toEqual({ scheme: 'ERP', value: 'PLT-1', externalSystemId: 'x', validFrom: null, validTo: null });
    expect(lacksExternalSystem({ ...PLANT, scheme: 'GLN' })).toBe(false);
    expect(toIdentifierRequest({ ...PLANT, scheme: 'INTERNAL', externalSystemId: 'x' }).externalSystemId).toBeNull();
  });

  it('ofrece los sistemas activos que admiten referencias', () => {
    const system = { id: 'x', name: 'SAP', isActive: true, acceptsReferences: true } as ExternalSystem;
    expect(codingSystems([system, { ...system, isActive: false }, { ...system, acceptsReferences: false }, { ...system, id: null }])).toEqual([{ id: 'x', name: 'SAP' }]);
  });
});

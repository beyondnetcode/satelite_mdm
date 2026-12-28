import type { PartyLocation } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { emptyEstablishmentDraft } from './establishment-form.ts';
import { draftFromLocation, EMPTY_LOCATION_DRAFT, locationPathText, placeSelectionOf, toLocationInput, validateLocationDraft, withCountry } from './location-form.ts';

// D-1057: borrador de la ubicación propia de la organización (país y lugar, sin líneas).

const MIRAFLORES: PartyLocation = {
  countryCode: 'PE',
  countryName: 'Perú',
  placeId: 'p3',
  path: [
    { placeId: 'p1', level: 1, code: '15', name: 'Lima' },
    { placeId: 'p2', level: 2, code: '1501', name: 'Lima' },
    { placeId: 'p3', level: 3, code: '150122', name: 'Miraflores' },
  ],
};

describe('ubicación del socio de negocio (D-1057)', () => {
  it('la ruta da los niveles superiores y el lugar; sin lugar, la cascada vacía', () => {
    expect(placeSelectionOf(MIRAFLORES)).toEqual({ ancestorIds: ['p1', 'p2'], placeId: 'p3' });
    expect(draftFromLocation({ countryCode: 'CL', countryName: 'Chile', placeId: null, path: [] })).toEqual({ countryCode: 'CL', ancestorIds: [], placeId: '' });
    expect(draftFromLocation(null)).toBe(EMPTY_LOCATION_DRAFT);
    expect(locationPathText(MIRAFLORES)).toBe('Lima › Lima › Miraflores');
  });

  it('otro país vacía la cascada; el mismo no', () => {
    const draft = draftFromLocation(MIRAFLORES);
    expect(withCountry(draft, 'PE')).toBe(draft);
    expect(withCountry(draft, 'CL')).toEqual({ countryCode: 'CL', ancestorIds: [], placeId: '' });
  });

  it('con escalera el lugar es obligatorio; sin país no hay nada que validar y se envía null', () => {
    expect(validateLocationDraft({ countryCode: 'PE', ancestorIds: ['p1'], placeId: '' }, { placeRequired: true })).toEqual({ placeId: { kind: 'required' } });
    expect(validateLocationDraft({ countryCode: 'CL', ancestorIds: [], placeId: '' }, { placeRequired: false })).toEqual({});
    expect(validateLocationDraft(EMPTY_LOCATION_DRAFT, { placeRequired: true })).toEqual({});
    expect(toLocationInput(EMPTY_LOCATION_DRAFT)).toBeNull();
    expect(toLocationInput({ countryCode: 'CL', ancestorIds: [], placeId: '' })).toEqual({ countryCode: 'CL' });
    expect(toLocationInput(draftFromLocation(MIRAFLORES))).toEqual({ countryCode: 'PE', placeId: 'p3' });
  });

  it('D-MDM-05: la sede nueva nace con el país y la cascada de la ubicación del socio de negocio', () => {
    const draft = emptyEstablishmentDraft('PE', { ancestorIds: ['p1', 'p2'], geoPlaceId: 'p3' });
    expect(draft).toMatchObject({ countryCode: 'PE', ancestorIds: ['p1', 'p2'], geoPlaceId: 'p3' });
    expect(emptyEstablishmentDraft('PE')).toMatchObject({ ancestorIds: [], geoPlaceId: '' });
  });
});

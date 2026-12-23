import { describe, expect, it } from 'vitest';
import { parseCountry } from './geography.ts';

/** Ficha de un país tal como la sirve `mdm-api` mientras no guarda lugares, códigos ni escalera (D-069): sin `validFrom`. */
const CHILE = {
  placeId: '7f1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  alpha2: 'CL',
  alpha3: 'CHL',
  numeric: '152',
  officialName: 'Chile',
  status: 'Active',
  levelCount: 0,
  codes: [],
  territorialSchema: { declared: false, levelCount: 0 },
  region: null,
  version: 1,
  createdAt: '2026-12-23T13:05:18Z',
  createdBy: 'carga-inicial',
  updatedAt: null,
  updatedBy: null,
};

describe('ficha del país (CO-03)', () => {
  it('sin vigencia conocida la deja vacía en vez de rechazar la respuesta', () => {
    expect(parseCountry(CHILE, '$')).toMatchObject({ ok: true, value: { validFrom: null } });
  });

  it('rechaza una vigencia que no es una fecha', () => {
    expect(parseCountry({ ...CHILE, validFrom: '2026-02-30' }, '$')).toMatchObject({ ok: false, path: '$.validFrom' });
  });
});

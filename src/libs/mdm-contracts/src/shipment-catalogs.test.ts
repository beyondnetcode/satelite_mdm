import { describe, expect, it } from 'vitest';
import { SHIPMENT_MODALITIES, parseProductTypeList, parseShipmentTypeList } from './logistics.ts';
import { parseOrNull } from './parse.ts';
import { parseProblemDetails } from './problem.ts';

/** Tipo de producto y tipo de embarque (API-MDM-005 0.7.0 §3.10 y §3.11, propuesta; trasladados desde SIL). */

describe('tipo de producto y tipo de embarque (PT-01 y ST-01)', () => {
  const row = { name: 'X', validFrom: null, validTo: null, status: 'Inactive', seeded: true, firstActivatedAt: null, firstActivatedBy: null, version: 1 };

  it('lee el tipo de producto sin marcas y el tipo de embarque con su modalidad', () => {
    expect(parseOrNull(parseProductTypeList, { items: [{ ...row, code: 'SECO' }] })?.items[0]?.code).toBe('SECO');
    expect(parseOrNull(parseShipmentTypeList, { items: [{ ...row, code: 'RORO', modality: 'RORO' }] })?.items[0]?.modality).toBe('RORO');
  });

  it('rechaza un tipo de embarque sin modalidad o con una que no es de las ocho', () => {
    expect(parseOrNull(parseShipmentTypeList, { items: [{ ...row, code: 'RORO' }] })).toBeNull();
    expect(parseOrNull(parseShipmentTypeList, { items: [{ ...row, code: 'RORO', modality: 'SEA' }] })).toBeNull();
  });

  it('las ocho modalidades son las que publicaba SIL, en el orden del contrato', () => {
    expect(SHIPMENT_MODALITIES).toEqual(['FCL_FCL', 'LCL_LCL', 'FCL_LCL', 'LCL_FCL', 'BREAKBULK', 'RORO', 'AIR_CONSOLIDATED', 'LAND_CONSOLIDATED']);
  });

  it('la modalidad inválida es un problema 422 del contrato', () => {
    expect(parseProblemDetails({ status: 422, code: 'logistics.shipment_type.modality_invalid', title: 'X' })?.code).toBe('logistics.shipment_type.modality_invalid');
  });
});

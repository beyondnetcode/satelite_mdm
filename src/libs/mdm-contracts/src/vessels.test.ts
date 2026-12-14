import { describe, expect, it } from 'vitest';
import { parseOrNull } from './parse.ts';
import { isValidImoNumber, parseVesselDetail } from './vessels.ts';

/** Ficha de la nave (VS-03, API-MDM-005 0.10.0): el historial de correcciones del IMO. */

const DETAIL = {
  vesselId: 'e1000000-0000-4000-8000-000000000006',
  imoNumber: '9811062',
  name: 'Andina Pisco',
  flag: { code: 'PE', name: 'Perú' },
  shippingLine: { partyId: 'b0000000-0000-4000-8000-000000000302', code: 'LINEA-MARITIMA-ANDINA', name: 'Limarandina', isEligible: true },
  callSign: null,
  mmsi: null,
  status: 'Active',
  version: 3,
  previousImoNumber: '9811098',
  imoCorrectionReason: 'El registro de la OMI trae otro número para este casco.',
  createdAt: '2024-04-02T15:10:00.000+00:00',
  createdBy: 'analista.mdm',
  updatedAt: '2025-09-15T16:45:00.000+00:00',
  updatedBy: 'responsable.mdm',
};

const CORRECTIONS = [
  { previousImoNumber: '9811098', newImoNumber: '9811062', reason: 'El registro de la OMI trae otro número para este casco.', correctedBy: 'responsable.mdm', correctedAt: '2025-09-15T16:45:00.000+00:00' },
  { previousImoNumber: '9811086', newImoNumber: '9811098', reason: 'Error de digitación en el alta: se invirtieron dos cifras.', correctedBy: 'responsable.mdm', correctedAt: '2024-04-03T14:20:00.000+00:00' },
];

describe('parseVesselDetail', () => {
  it('lee el historial de correcciones en el orden en que llega, de la más reciente a la más antigua', () => {
    const detail = parseOrNull(parseVesselDetail, { ...DETAIL, imoCorrections: CORRECTIONS });
    expect(detail?.imoCorrections).toEqual(CORRECTIONS);
    expect(CORRECTIONS.flatMap((correction) => [correction.previousImoNumber, correction.newImoNumber]).every(isValidImoNumber)).toBe(true);
  });

  it('sin el campo —un mdm-api anterior a la 0.10.0— el historial es una lista vacía y la ficha sigue leyéndose', () => {
    expect(parseOrNull(parseVesselDetail, DETAIL)).toMatchObject({ previousImoNumber: '9811098', imoCorrections: [] });
  });

  it.each([
    ['sin quién', { ...CORRECTIONS[0], correctedBy: undefined }],
    ['sin cuándo', { ...CORRECTIONS[0], correctedAt: undefined }],
    ['con un IMO que no tiene siete cifras', { ...CORRECTIONS[0], previousImoNumber: '98110' }],
    ['con una fecha que no es un instante', { ...CORRECTIONS[0], correctedAt: 'ayer' }],
  ])('una corrección %s no cumple el contrato', (_, correction) => {
    expect(parseOrNull(parseVesselDetail, { ...DETAIL, imoCorrections: [correction] })).toBeNull();
  });
});

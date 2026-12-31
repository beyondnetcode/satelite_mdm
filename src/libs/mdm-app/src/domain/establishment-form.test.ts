import type { Establishment } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import {
  countryPatch,
  draftFromEstablishment,
  FALLBACK_COUNTRY_CODE,
  emptyEstablishmentDraft,
  establishmentRowCommands,
  establishmentState,
  findActivePrincipal,
  hasTaxEstablishmentCode,
  isEstablishmentDraftDirty,
  toEstablishmentInput,
  toOpenEstablishmentRequest,
  validateEstablishmentDraft,
  type EstablishmentRules,
} from './establishment-form.ts';

const DEPARTMENT = '90000000-0000-4000-8000-000000000002';
const PROVINCE = '90000000-0000-4000-8000-000000000003';
const DISTRICT = '90000000-0000-4000-8000-000000000004';

function establishment(fields: Partial<Establishment>): Establishment {
  return {
    id: 'e0000000-0000-4000-8000-000000000001',
    partyId: 'b0000000-0000-4000-8000-000000000001',
    code: 'CALLAO',
    kindCode: 'BRANCH',
    name: 'Sede Callao',
    taxEstablishmentCode: '0001',
    isPrincipal: true,
    isActive: true,
    isClosed: false,
    closedAt: null,
    closedBy: null,
    address: { line1: 'Av. 1', line2: null, geoPlaceId: null, geoPlace: null, ubigeo: '070101', department: 'Callao', province: 'Callao', district: 'Callao', postalCode: null, countryCode: 'PE', reference: null, localityText: null, administrativeAreaText: null, formattedLines: [] },
    purposes: [],
    locationId: null,
    location: null,
    ...fields,
  };
}

describe('estado del establecimiento (UI-MDM-001 §2.3)', () => {
  it('activo, inactivo o cerrado; cerrado no admite órdenes (INV-PTY-10)', () => {
    expect(establishmentState(establishment({}))).toEqual({ kind: 'active' });
    expect(establishmentState(establishment({ isActive: false }))).toEqual({ kind: 'inactive' });
    expect(establishmentState(establishment({ isActive: false, isClosed: true, closedAt: '2026-10-01T10:00:00.000+00:00' }))).toEqual({
      kind: 'closed',
      closedAt: '2026-10-01T10:00:00.000+00:00',
    });
    expect(establishmentRowCommands(establishment({}))).toEqual(['editEstablishment', 'deactivateEstablishment', 'closeEstablishment']);
    expect(establishmentRowCommands(establishment({ isActive: false }))).toEqual(['editEstablishment', 'reactivateEstablishment', 'closeEstablishment']);
    expect(establishmentRowCommands(establishment({ isClosed: true, isActive: false }))).toEqual([]);
  });

  it('el principal activo, sin contar el que se edita ni los inactivos o cerrados (INV-PTY-09)', () => {
    const principal = establishment({});
    const other = establishment({ id: 'e0000000-0000-4000-8000-000000000002', code: 'PIURA', isPrincipal: true, isActive: false });
    expect(findActivePrincipal([principal, other], null)?.code).toBe('CALLAO');
    expect(findActivePrincipal([principal, other], principal.id)).toBeUndefined();
  });
});

describe('D-MDM-05 Abrir o editar establecimiento (US-MDM-009)', () => {
  const rules: EstablishmentRules = { creating: true, takenCodes: ['CALLAO'], hadPlace: false, countryHasLadder: true, requiredFields: [] };

  it('obligatorios: código, tipo, nombre, línea 1, país y, en Perú, el lugar', () => {
    // Sin país no hay escalera que consultar: el lugar no se exige todavía.
    expect(validateEstablishmentDraft({ ...emptyEstablishmentDraft(), countryCode: '' }, { ...rules, countryHasLadder: false })).toEqual({
      code: { kind: 'required' },
      kindCode: { kind: 'required' },
      name: { kind: 'required' },
      line1: { kind: 'required' },
      countryCode: { kind: 'required' },
    });
    expect(validateEstablishmentDraft(emptyEstablishmentDraft(), rules)).toMatchObject({ geoPlaceId: { kind: 'required' } });
  });

  it('D-100: el anexo SUNAT es de Perú; en otro país solo se ve si ya había uno guardado', () => {
    expect(hasTaxEstablishmentCode(' pe ', null)).toBe(true);
    expect(hasTaxEstablishmentCode('CL', null)).toBe(false);
    expect(hasTaxEstablishmentCode('CL', '')).toBe(false);
    expect(hasTaxEstablishmentCode('CL', '0001')).toBe(true);
  });

  it('código ya usado (aunque esté cerrado) y anexo de 4 dígitos', () => {
    const draft = { ...emptyEstablishmentDraft(), code: ' callao ', kindCode: 'BRANCH', name: 'X', line1: 'Av. 2', taxEstablishmentCode: '12', geoPlaceId: DISTRICT };
    expect(validateEstablishmentDraft(draft, rules)).toEqual({ code: { kind: 'taken' }, taxEstablishmentCode: { kind: 'format' } });
    expect(validateEstablishmentDraft({ ...draft, code: 'LURIN', taxEstablishmentCode: '', countryCode: 'PER' }, rules)).toEqual({ countryCode: { kind: 'format' } });
  });

  it('D-074: el lugar es obligatorio en altas de Perú y al editar una sede que ya lo tiene; no en otros países ni en sedes anteriores', () => {
    const base = { ...emptyEstablishmentDraft(), code: 'LURIN', kindCode: 'BRANCH', name: 'X', line1: 'Av. 2' };
    expect(validateEstablishmentDraft(base, rules)).toEqual({ geoPlaceId: { kind: 'required' } });
    expect(validateEstablishmentDraft({ ...base, countryCode: 'cl' }, { ...rules, countryHasLadder: false })).toEqual({});
    // G-781: lo decide la escalera del país, no el literal «PE».
    expect(validateEstablishmentDraft({ ...base, countryCode: 'cl' }, rules)).toEqual({ geoPlaceId: { kind: 'required' } });
    expect(validateEstablishmentDraft(base, { ...rules, countryHasLadder: false })).toEqual({});
    expect(validateEstablishmentDraft(base, { creating: false, takenCodes: [], hadPlace: false, countryHasLadder: true, requiredFields: [] })).toEqual({});
    expect(validateEstablishmentDraft(base, { creating: false, takenCodes: [], hadPlace: true, countryHasLadder: true, requiredFields: [] })).toEqual({ geoPlaceId: { kind: 'required' } });
    expect(validateEstablishmentDraft({ ...base, geoPlaceId: DISTRICT, ancestorIds: [DEPARTMENT, PROVINCE] }, rules)).toEqual({});
  });

  it('CO-08: exige lo que pide el formato del país; la ciudad y la región, solo si no las da el lugar', () => {
    const base = { ...emptyEstablishmentDraft('BR'), code: 'SANTOS', kindCode: 'BRANCH', name: 'X', line1: 'Rua Um' };
    const all: EstablishmentRules = { ...rules, countryHasLadder: false, requiredFields: ['line1', 'locality', 'administrativeArea', 'postalCode'] };
    expect(validateEstablishmentDraft(base, all)).toEqual({ city: { kind: 'required' }, region: { kind: 'required' }, postalCode: { kind: 'required' } });
    expect(validateEstablishmentDraft({ ...base, geoPlaceId: DISTRICT }, { ...all, countryHasLadder: true })).toEqual({ postalCode: { kind: 'required' } });
  });

  it('al editar, el código es inmutable y no se valida', () => {
    const draft = draftFromEstablishment(establishment({}));
    expect(validateEstablishmentDraft(draft, { creating: false, takenCodes: ['CALLAO'], hadPlace: false, countryHasLadder: true, requiredFields: [] })).toEqual({});
  });

  it('D-074: precarga la cascada de una sede con lugar y conserva los textos de una sede anterior', () => {
    const linked = establishment({ address: { ...establishment({}).address, geoPlaceId: DISTRICT, geoPlace: { id: DISTRICT, officialName: 'Callao', canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '070101' } } } });
    expect(draftFromEstablishment(linked, [DEPARTMENT, PROVINCE])).toMatchObject({ geoPlaceId: DISTRICT, ancestorIds: [DEPARTMENT, PROVINCE] });
    expect(draftFromEstablishment(linked, [DEPARTMENT]).previousText).toEqual({ ubigeo: null, department: null, province: null, district: null });
    const legacy = draftFromEstablishment(establishment({}));
    expect(legacy).toMatchObject({ geoPlaceId: '', ancestorIds: [], previousText: { ubigeo: '070101', department: 'Callao', province: 'Callao', district: 'Callao' } });
    expect(isEstablishmentDraftDirty(legacy, { ...legacy })).toBe(false);
    expect(isEstablishmentDraftDirty(legacy, { ...legacy, ancestorIds: [DEPARTMENT] })).toBe(true);
    expect(isEstablishmentDraftDirty(legacy, { ...legacy, geoPlaceId: DISTRICT })).toBe(true);
  });

  it('D-074: con lugar el cuerpo envía geoPlaceId y ningún texto; sin lugar reenvía los de la sede anterior (ubigeo solo en Perú)', () => {
    const legacy = draftFromEstablishment(establishment({}));
    expect(toEstablishmentInput(legacy).address).toMatchObject({ geoPlaceId: null, ubigeo: '070101', department: null, province: 'Callao', district: null, localityText: 'Callao', administrativeAreaText: 'Callao' });
    expect(toEstablishmentInput({ ...legacy, ...countryPatch(legacy, 'cl') }).address).toMatchObject({ geoPlaceId: null, ubigeo: null, province: null, administrativeAreaText: 'Callao', localityText: 'Callao' });
    // O8: país sin escalera, la ciudad y la región se escriben y viajan con sus nombres neutrales.
    expect(toEstablishmentInput({ ...legacy, ...countryPatch(legacy, 'CL'), city: ' Santiago ', region: 'Región Metropolitana' }).address).toMatchObject({ geoPlaceId: null, ubigeo: null, department: null, district: null, administrativeAreaText: 'Región Metropolitana', localityText: 'Santiago' });
    expect(validateEstablishmentDraft({ ...legacy, city: 'x'.repeat(101) }, { creating: false, takenCodes: [], hadPlace: false, countryHasLadder: false, requiredFields: [] })).toMatchObject({ city: { kind: 'too_long' } });
    expect(toEstablishmentInput({ ...legacy, geoPlaceId: DISTRICT, ancestorIds: [DEPARTMENT, PROVINCE] }).address).toMatchObject({
      geoPlaceId: DISTRICT,
      ubigeo: null,
      department: null,
      province: null,
      district: null,
    });
  });

  it('cuerpos de P-18 y P-19: vacío es null, código normalizado y país en mayúsculas', () => {
    const draft = { ...emptyEstablishmentDraft(), code: 'planta lurin', kindCode: 'PLANT', name: ' Planta ', line1: ' Av. 3 ', countryCode: 'pe' };
    expect(toOpenEstablishmentRequest(draft)).toMatchObject({ code: 'PLANTA_LURIN', name: 'Planta', taxEstablishmentCode: null });
    expect(toEstablishmentInput(draft).address).toEqual({
      line1: 'Av. 3',
      line2: null,
      geoPlaceId: null,
      ubigeo: null,
      department: null,
      province: null,
      district: null,
      localityText: null,
      administrativeAreaText: null,
      postalCode: null,
      countryCode: 'PE',
      reference: null,
    });
    expect(toEstablishmentInput(draft)).not.toHaveProperty('code');
  });
});

describe('D-1056: país por defecto de la sede', () => {
  it('nace en el país que da quien la contiene y, sin él, en el de omisión', () => {
    expect(emptyEstablishmentDraft('CL').countryCode).toBe('CL');
    expect(emptyEstablishmentDraft().countryCode).toBe(FALLBACK_COUNTRY_CODE);
    expect(FALLBACK_COUNTRY_CODE).toBe('PE');
  });

  it('elegir el mismo país no vacía la cascada (G-778); otro país, sí', () => {
    const draft = { ...emptyEstablishmentDraft('PE'), geoPlaceId: DISTRICT, ancestorIds: [DEPARTMENT, PROVINCE] };
    expect(countryPatch(draft, 'PE')).toEqual({ countryCode: 'PE' });
    expect(countryPatch(draft, 'CL')).toMatchObject({ countryCode: 'CL', geoPlaceId: '', ancestorIds: [] });
  });
});

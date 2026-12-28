import type { DangerousGoodsClass, DangerousGoodsDivision, FillingZone } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import {
  dangerousGoodsFlagChange,
  dangerousGoodsOptions,
  emptyFillingSiteDraft,
  isFillingSiteDraftDirty,
  emptyFillingZoneDraft,
  parseDecimal,
  toFillingSiteInput,
  toOpenFillingSiteRequest,
  validateFillingSiteDraft,
  validateFillingZoneDraft,
  type FillingSiteDraft,
} from './filling-site-form.ts';
import { can } from './permissions.ts';
import { fillingSiteAvailability, fillingSiteRowCommands, fillingSitesReadOnly, fillingZoneRowCommands } from './filling-site-policy.ts';

const TODAY = '2026-11-04';
const draft = (overrides: Partial<FillingSiteDraft> = {}): FillingSiteDraft => ({ ...emptyFillingSiteDraft(), code: 'PACKING-2', name: 'Packing 2', kindCode: 'PACKING_PLANT', ...overrides });
const rules = { today: TODAY, takenCodes: new Set(['PACKING-1']), zones: [] as readonly FillingZone[] };
const zone = (maxSimultaneousContainers: number | null, status: FillingZone['status'] = 'Active'): FillingZone => ({ id: 'z', code: 'A', name: 'Andén A', status, maxSimultaneousContainers, observations: null });

describe('formulario del lugar de llenado (PROP-MDM-005 §3.4)', () => {
  it('exige código, nombre y tipo, y no repite un código cargado (normalizado)', () => {
    expect(validateFillingSiteDraft(emptyFillingSiteDraft(), rules)).toEqual({ code: { kind: 'required' }, name: { kind: 'required' }, kindCode: { kind: 'required' } });
    expect(validateFillingSiteDraft(draft({ code: ' packing-1 ' }), rules)).toEqual({ code: { kind: 'taken' } });
    expect(validateFillingSiteDraft(draft(), rules)).toEqual({});
  });

  it('coordenadas: rango, seis decimales, coma decimal y los dos ejes juntos (INV-PTY-24)', () => {
    expect(validateFillingSiteDraft(draft({ latitude: '-91', longitude: '0' }), rules)).toEqual({ latitude: { kind: 'out_of_range', min: -90, max: 90 } });
    expect(validateFillingSiteDraft(draft({ latitude: '0', longitude: '180.5' }), rules)).toEqual({ longitude: { kind: 'out_of_range', min: -180, max: 180 } });
    expect(validateFillingSiteDraft(draft({ latitude: '-14.0678001', longitude: '-75.7286' }), rules)).toEqual({ latitude: { kind: 'precision' } });
    expect(validateFillingSiteDraft(draft({ latitude: '-14,0678', longitude: '-75,7286' }), rules)).toEqual({});
    expect(validateFillingSiteDraft(draft({ latitude: '-14.0678' }), rules)).toEqual({ longitude: { kind: 'pair_required' } });
    expect(validateFillingSiteDraft(draft({ longitude: '-75.7' }), rules)).toEqual({ latitude: { kind: 'pair_required' } });
    expect(validateFillingSiteDraft(draft({ latitude: 'norte', longitude: '1' }), rules)).toEqual({ latitude: { kind: 'number_format' } });
  });

  it('geocerca: de 10 a 5000 m y solo con punto', () => {
    expect(validateFillingSiteDraft(draft({ geofenceRadiusMeters: '300' }), rules)).toEqual({ geofenceRadiusMeters: { kind: 'radius_without_point' } });
    expect(validateFillingSiteDraft(draft({ latitude: '1', longitude: '1', geofenceRadiusMeters: '5' }), rules)).toEqual({ geofenceRadiusMeters: { kind: 'out_of_range', min: 10, max: 5000 } });
  });

  it('capacidad de 1 a 99 y no menor que la de una zona activa (INV-PTY-26)', () => {
    expect(validateFillingSiteDraft(draft({ maxSimultaneousContainers: '0' }), rules)).toEqual({ maxSimultaneousContainers: { kind: 'out_of_range', min: 1, max: 99 } });
    expect(validateFillingSiteDraft(draft({ maxSimultaneousContainers: '2' }), { ...rules, zones: [zone(3)] })).toEqual({ maxSimultaneousContainers: { kind: 'below_zones', zoneMax: 3 } });
    expect(validateFillingSiteDraft(draft({ maxSimultaneousContainers: '2' }), { ...rules, zones: [zone(3, 'Inactive')] })).toEqual({});
  });

  it('«hasta» no antes de «desde»', () => {
    expect(validateFillingSiteDraft(draft({ validFrom: '2026-12-01', validTo: '2026-11-30' }), rules)).toEqual({ validTo: { kind: 'before', from: '2026-12-01' } });
  });

  it('el cuerpo lleva la ubicación completa o null y lo vacío como null', () => {
    expect(toFillingSiteInput(draft()).location).toBeNull();
    expect(toOpenFillingSiteRequest(draft({ code: ' packing-2 ', latitude: '-14,0678', longitude: '-75.7286', geofenceRadiusMeters: '300', scheduleNotes: ' ' }))).toMatchObject({
      code: 'packing-2',
      location: { latitude: -14.0678, longitude: -75.7286, geofenceRadiusMeters: 300 },
      scheduleNotes: null,
      validFrom: null,
    });
    expect(parseDecimal('1e3')).toBeUndefined();
  });
});

describe('formulario de la zona', () => {
  it('código único en el lugar y capacidad que no supera la del lugar', () => {
    const base = { ...emptyFillingZoneDraft(), code: 'a', name: 'Andén A' };
    expect(validateFillingZoneDraft(base, { takenCodes: new Set(['A']), siteMax: null })).toEqual({ code: { kind: 'taken' } });
    expect(validateFillingZoneDraft({ ...base, code: 'D', maxSimultaneousContainers: '5' }, { takenCodes: new Set(['A']), siteMax: 4 })).toEqual({
      maxSimultaneousContainers: { kind: 'exceeds_site', siteMax: 4 },
    });
    expect(validateFillingZoneDraft({ ...base, maxSimultaneousContainers: '2' }, { takenCodes: null, siteMax: 4 })).toEqual({});
  });
});

describe('qué se ofrece en la pestaña (rol y estado)', () => {
  const as = (role: Parameters<typeof can>[0]) => (action: Parameters<typeof can>[1]) => can(role, action);
  const open = { isClosed: false };

  it('carmen.rios (responsable) y el analista mantienen; el consultor solo lee', () => {
    expect(fillingSiteAvailability('closeFillingSite', 'Active', open, as('RESPONSABLE_MDM'))).toEqual({ kind: 'available' });
    expect(fillingSiteAvailability('closeFillingSite', 'Active', open, as('ANALISTA_DATOS_MAESTROS'))).toEqual({ kind: 'available' });
    expect(fillingSiteAvailability('openFillingSite', 'Active', open, as('CONSULTOR'))).toEqual({ kind: 'hidden' });
    expect(fillingSitesReadOnly('Active', open, as('CONSULTOR'))).toBe('no_permission');
  });

  it('establecimiento cerrado o socio de negocio archivado: solo lectura con su motivo', () => {
    expect(fillingSitesReadOnly('Active', { isClosed: true }, as('RESPONSABLE_MDM'))).toBe('establishment_closed');
    expect(fillingSiteAvailability('editFillingSite', 'Active', { isClosed: true }, as('RESPONSABLE_MDM'))).toEqual({ kind: 'hidden' });
    expect(fillingSitesReadOnly('Archived', open, as('RESPONSABLE_MDM'))).toBe('party_closed');
  });

  it('suspendida: abrir, reactivar y añadir zona bloqueados con su motivo; editar y cerrar disponibles', () => {
    for (const command of ['openFillingSite', 'reactivateFillingSite', 'addFillingZone'] as const) {
      expect(fillingSiteAvailability(command, 'Suspended', open, as('ANALISTA_DATOS_MAESTROS'))).toEqual({ kind: 'blocked', reason: 'party_suspended' });
    }
    expect(fillingSiteAvailability('closeFillingSite', 'Suspended', open, as('ANALISTA_DATOS_MAESTROS'))).toEqual({ kind: 'available' });
  });

  it('órdenes por fila según el estado del lugar y de la zona', () => {
    expect(fillingSiteRowCommands({ status: 'Active' })).toEqual(['editFillingSite', 'deactivateFillingSite', 'closeFillingSite']);
    expect(fillingSiteRowCommands({ status: 'Inactive' })).toEqual(['editFillingSite', 'reactivateFillingSite', 'closeFillingSite']);
    expect(fillingSiteRowCommands({ status: 'Closed' })).toEqual([]);
    expect(fillingZoneRowCommands({ status: 'Active' }, { status: 'Inactive' })).toEqual(['editFillingZone', 'reactivateFillingZone']);
    expect(fillingZoneRowCommands({ status: 'Closed' }, { status: 'Active' })).toEqual([]);
  });
});

describe('IMO admitidos del lugar (API-MDM-002 0.26.0 §5.10)', () => {
  const audit = { createdAt: null, createdBy: null, updatedAt: null, updatedBy: null, deactivationReason: null, description: null, seeded: true, firstActivatedAt: null, firstActivatedBy: null, version: 1 };
  const cls = (code: string, status: 'Active' | 'Inactive' = 'Active'): DangerousGoodsClass => ({ ...audit, code, name: `Clase ${code}`, status, validFrom: null, validTo: null, hasDivisions: true, divisionCount: 0, activeDivisionCount: 0 });
  const imo = (code: string, over: Partial<DangerousGoodsDivision> = {}): DangerousGoodsDivision => ({ ...audit, code, classCode: code.slice(0, 1), name: `IMO ${code}`, status: 'Active', validFrom: null, validTo: null, ...over });

  it('ofrece los activos y vigentes con su categoría activa; conserva marcados los que el lugar ya tenía', () => {
    const classes = [cls('1', 'Inactive'), cls('2'), cls('5')];
    const divisions = [imo('1.1'), imo('2.1'), imo('2.2', { validTo: '2026-10-31' }), imo('5.1'), imo('5.2', { status: 'Inactive' })];
    expect(dangerousGoodsOptions(divisions, classes, TODAY, []).map((option) => option.code)).toEqual(['2.1', '5.1']);
    const kept = dangerousGoodsOptions(divisions, classes, TODAY, ['5.2', '9']);
    expect(kept.map((option) => [option.code, option.unavailable, option.className])).toEqual([
      ['2.1', false, 'Clase 2'],
      ['5.1', false, 'Clase 5'],
      ['5.2', true, 'Clase 5'],
      ['9', true, '9'],
    ]);
  });

  it('apagar la marca vacía la lista; el cuerpo la ordena sin repetir y sin la marca va vacía', () => {
    expect(dangerousGoodsFlagChange(false)).toEqual({ acceptsDangerousGoods: false, acceptedDangerousGoodsCodes: [] });
    expect(dangerousGoodsFlagChange(true)).toEqual({ acceptsDangerousGoods: true });
    expect(toFillingSiteInput(draft({ acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: ['8', '3', '8'] })).acceptedDangerousGoodsCodes).toEqual(['3', '8']);
    expect(toFillingSiteInput(draft({ acceptsDangerousGoods: false, acceptedDangerousGoodsCodes: ['3'] })).acceptedDangerousGoodsCodes).toEqual([]);
    const initial = draft({ acceptsDangerousGoods: true, acceptedDangerousGoodsCodes: ['3', '8'] });
    expect(isFillingSiteDraftDirty(initial, { ...initial, acceptedDangerousGoodsCodes: ['8', '3'] })).toBe(false);
    expect(isFillingSiteDraftDirty(initial, { ...initial, acceptedDangerousGoodsCodes: ['3'] })).toBe(true);
  });
});

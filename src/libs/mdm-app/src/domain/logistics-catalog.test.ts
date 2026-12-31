import type { ContainerSize, ContainerType, DangerousGoodsClass, OperationRegime, OperationType } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import {
  axisChangeAffects,
  axisOf,
  catalogState,
  classChoices,
  draftFromContainerType,
  draftFromOperationRegime,
  emptyContainerSizeDraft,
  emptyContainerTechnologyDraft,
  emptyContainerTypeDraft,
  emptyOperationRegimeDraft,
  emptyOperationTypeDraft,
  activeSwitchMode,
  statusChange,
  feetOf,
  isClassificationLocked,
  isLastActiveReefer,
  previewTeu,
  sizesWithSameFeet,
  toContainerSizeInput,
  toContainerTypeInput,
  validateContainerSizeDraft,
  validateContainerTechnologyDraft,
  validateContainerTypeDraft,
  matchesSearch,
  blockingTypeLabels,
  regimeBlocksActiveType,
  regimeChoices,
  typesOfRegime,
  toOperationTypeInput,
  toggleOf,
  validateOperationRegimeDraft,
  validateOperationTypeDraft,
  visibleItems,
} from './logistics-catalog.ts';

/** Tipos de operación y regímenes en la interfaz (UX-MDM-005 US-CEX-001 a 005 y 027; API-MDM-005 §2, §3.1 y §3.2). */

const TODAY = '2026-11-03';

const base = { validFrom: '2026-11-01', validTo: null, status: 'Inactive' as const, seeded: true, firstActivatedAt: null, firstActivatedBy: null, version: 1 };
const type = (code: string, over: Partial<OperationType> = {}): OperationType => ({ ...base, code, name: code, regimeCode: 'EXPORT', customsCode: null, ...over });
const regime = (code: string, over: Partial<OperationRegime> = {}): OperationRegime => ({ ...base, code, name: code, countryCode: 'PE', axis: 'CUSTOMS', ...over });

describe('estado visible y filtros locales (RC-01, RC-04, RC-06)', () => {
  it('distingue sin activar (con o sin sembrado), activo, fuera de vigencia e inactivo', () => {
    expect(catalogState(type('EXPO'), TODAY)).toEqual({ kind: 'unactivated', pendingValidation: true });
    expect(catalogState(type('X', { seeded: false }), TODAY)).toEqual({ kind: 'unactivated', pendingValidation: false });
    expect(catalogState(type('X', { status: 'Active', firstActivatedAt: '2026-11-02T10:00:00Z' }), TODAY)).toEqual({ kind: 'active' });
    expect(catalogState(type('X', { status: 'Active', firstActivatedAt: '2026-11-02T10:00:00Z', validTo: '2026-11-02' }), TODAY)).toEqual({ kind: 'outOfValidity', when: 'ended', date: '2026-11-02' });
    expect(catalogState(type('X', { status: 'Inactive', firstActivatedAt: '2026-11-02T10:00:00Z' }), TODAY)).toEqual({ kind: 'inactive' });
  });

  it('ofrece activar, reactivar o desactivar según el estado', () => {
    expect(toggleOf(type('A'))).toBe('activate');
    expect(toggleOf(type('A', { firstActivatedAt: '2026-11-02T10:00:00Z' }))).toBe('reactivate');
    expect(toggleOf(type('A', { status: 'Active', firstActivatedAt: '2026-11-02T10:00:00Z' }))).toBe('deactivate');
  });

  it('busca por código o nombre sin mayúsculas ni tildes, y oculta los desactivados salvo con el interruptor', () => {
    expect(matchesSearch({ code: 'BL-DIRECTO', name: 'BL directo' }, 'dire')).toBe(true);
    expect(matchesSearch({ code: 'TRANSITO', name: 'Tránsito aduanero' }, 'TRANSITO ADU')).toBe(true);
    expect(matchesSearch({ code: 'EXPO', name: 'Exportación' }, 'dire')).toBe(false);
    const items = [type('A'), type('B', { firstActivatedAt: '2026-11-02T10:00:00Z' }), type('C', { seeded: false })];
    expect(visibleItems(items, { showInactive: false, pendingOnly: false, search: '' }).map((item) => item.code)).toEqual(['A', 'C']);
    expect(visibleItems(items, { showInactive: true, pendingOnly: false, search: '' }).map((item) => item.code)).toEqual(['A', 'B', 'C']);
    expect(visibleItems(items, { showInactive: false, pendingOnly: true, search: '' }).map((item) => item.code)).toEqual(['A']);
  });
});

describe('régimen del tipo de operación (US-CEX-002 y 003)', () => {
  it('ofrece todos los vigentes, activos o no (D-1062), y conserva el actual marcado si ya no está vigente', () => {
    const regimes = [regime('IMPORT'), regime('EXPORT', { status: 'Active' }), regime('OLD', { status: 'Active', validTo: '2026-10-31' })];
    expect(regimeChoices(regimes, TODAY, null).map((choice) => [choice.regime.code, choice.active])).toEqual([
      ['EXPORT', true],
      ['IMPORT', false],
    ]);
    expect(regimeChoices(regimes, TODAY, 'OLD').map((choice) => [choice.regime.code, choice.current])).toEqual([
      ['OLD', false],
      ['EXPORT', true],
      ['IMPORT', true],
    ]);
  });

  it('un tipo activo no pasa a otro régimen inactivo; uno inactivo, sí; y cada régimen lista sus tipos', () => {
    const active = type('EXPO', { status: 'Active', firstActivatedAt: '2026-11-02T10:00:00Z' });
    expect(regimeBlocksActiveType(active, regime('IMPORT'))).toBe(true);
    expect(regimeBlocksActiveType(active, regime('EXPORT'))).toBe(false);
    expect(regimeBlocksActiveType(active, regime('IMPORT', { status: 'Active' }))).toBe(false);
    expect(regimeBlocksActiveType(type('EXPO'), regime('IMPORT'))).toBe(false);
    expect(regimeBlocksActiveType(null, regime('IMPORT'))).toBe(false);
    const types = [type('IMPO', { regimeCode: 'IMPORT' }), type('BL-DIRECTO', { regimeCode: 'IMPORT' }), type('EXPO'), type('TRANSPORTE', { regimeCode: null })];
    expect(typesOfRegime(types, 'IMPORT').map((item) => item.code)).toEqual(['BL-DIRECTO', 'IMPO']);
    const loaded = [type('IMPO', { regimeCode: 'IMPORT', name: 'Importación', status: 'Active' }), type('BL-DIRECTO', { regimeCode: 'IMPORT' })];
    expect(blockingTypeLabels(['IMPO', 'OTRO'], loaded, 'IMPORT')).toEqual(['IMPO (Importación)', 'OTRO']);
    expect(blockingTypeLabels([], loaded, 'IMPORT')).toEqual(['IMPO (Importación)']);
    expect(blockingTypeLabels(undefined, loaded, 'IMPORT')).toEqual(['IMPO (Importación)']);
  });

  it('el eje que la interfaz no conoce es «otro» (enumeración abierta)', () => {
    expect(axisOf('COMMERCIAL')).toBe('COMMERCIAL');
    expect(axisOf('FISCAL')).toBe('other');
  });
});

describe('formularios (RC-02, RC-03, US-CEX-005, SU-CEX-07)', () => {
  it('el alta del tipo exige código válido y libre, nombre y régimen; el periodo es opcional; normaliza el código al enviar', () => {
    const draft = { ...emptyOperationTypeDraft(), code: 'expo frío', name: 'X'.repeat(101) };
    expect(validateOperationTypeDraft(draft, { creating: true, takenCodes: [] })).toEqual({
      code: { kind: 'code_format' },
      name: { kind: 'too_long', max: 100 },
      regimeCode: { kind: 'required' },
    });
    expect(validateOperationTypeDraft({ ...draft, code: 'expo', name: 'Otra', regimeCode: 'EXPORT' }, { creating: true, takenCodes: ['EXPO'] })).toEqual({ code: { kind: 'taken' } });
    expect(validateOperationTypeDraft({ ...draft, code: 'X', name: 'X', regimeCode: 'EXPORT', validFrom: TODAY, validTo: '2026-11-01' }, { creating: true, takenCodes: [] })).toEqual({ validTo: { kind: 'before' } });
    expect(toOperationTypeInput({ ...draft, code: ' expo-frio ', name: ' Exportación refrigerada ', regimeCode: 'EXPORT', customsCode: ' ' })).toEqual({
      code: 'EXPO-FRIO',
      name: 'Exportación refrigerada',
      regimeCode: 'EXPORT',
      customsCode: null,
      validFrom: null,
      validTo: null,
    });
    expect(validateOperationTypeDraft({ ...draft, code: 'X', name: 'X', regimeCode: 'EXPORT', validFrom: '', validTo: '2026-12-31' }, { creating: true, takenCodes: [] })).toEqual({});
    expect(validateOperationTypeDraft({ ...draft, code: 'X', name: 'X', regimeCode: 'EXPORT', validFrom: '2026-13-45' }, { creating: true, takenCodes: [] })).toEqual({ validFrom: { kind: 'date_invalid' } });
  });

  it('el régimen tampoco exige «Vigente desde» (D-1062)', () => {
    expect(validateOperationRegimeDraft({ ...emptyOperationRegimeDraft('PE'), code: 'R', name: 'R', axis: 'CUSTOMS' }, { creating: true, takenCodes: [] })).toEqual({});
  });

  it('el interruptor «Activo» decide la llamada que sigue al guardado y se bloquea en un sembrado sin permiso de validar (D-1062)', () => {
    expect(statusChange(false, false)).toBeNull();
    expect(statusChange(true, true)).toBeNull();
    expect(statusChange(false, true)).toBe('activate');
    expect(statusChange(true, false)).toBe('deactivate');
    expect(activeSwitchMode(null, false)).toBe('free');
    expect(activeSwitchMode(type('EXPO'), true)).toBe('validates');
    expect(activeSwitchMode(type('EXPO'), false)).toBe('locked');
    expect(activeSwitchMode(type('EXPO', { seeded: false }), false)).toBe('free');
    expect(activeSwitchMode(type('EXPO', { status: 'Active', firstActivatedAt: '2026-11-02T10:00:00Z' }), false)).toBe('free');
  });

  it('al corregir un régimen, el código y el país no se validan; cambiar el eje de uno en uso pide confirmación', () => {
    const cabotage = regime('CABOTAGE', { axis: 'COMMERCIAL' });
    const draft = draftFromOperationRegime(cabotage);
    expect(validateOperationRegimeDraft({ ...draft, code: '', countryCode: '' }, { creating: false, takenCodes: ['CABOTAGE'] })).toEqual({});
    const types = [type('CABOTAJE', { status: 'Active', regimeCode: 'CABOTAGE', firstActivatedAt: '2026-11-02T10:00:00Z' }), type('OTRO', { regimeCode: 'CABOTAGE' })];
    expect(axisChangeAffects(cabotage, { ...draft, axis: 'CUSTOMS' }, types)).toBe(1);
    expect(axisChangeAffects(cabotage, draft, types)).toBe(0);
    expect(axisChangeAffects(null, { ...draft, axis: 'CUSTOMS' }, types)).toBe(0);
  });
});

describe('catálogos de contenedor (US-CEX-007 a 013, SU-CEX-09 a 11)', () => {
  const containerType = (code: string, over: Partial<ContainerType> = {}): ContainerType => ({ ...base, code, name: code, isReefer: false, ...over });
  const size = (code: string, feet: number, over: Partial<ContainerSize> = {}): ContainerSize => ({ ...base, code, name: code, feet, teu: feet <= 20 ? 1 : 2, ...over });
  const used = { status: 'Active' as const, firstActivatedAt: '2026-11-02T10:00:00Z' };

  it('«Refrigerado» y los pies quedan fijos desde la primera activación, aunque se desactive', () => {
    expect(isClassificationLocked(containerType('RF'))).toBe(false);
    expect(isClassificationLocked(containerType('RF', { ...used, status: 'Inactive' }))).toBe(true);
  });

  it('avisa del último refrigerado activo y de otro tamaño activo con los mismos pies', () => {
    const rf = containerType('RF', { ...used, isReefer: true });
    expect(isLastActiveReefer([rf, containerType('RH', { isReefer: true })], rf)).toBe(true);
    expect(isLastActiveReefer([rf, containerType('RH', { ...used, isReefer: true })], rf)).toBe(false);
    expect(sizesWithSameFeet([size('40', 40, used), size('40HC', 40)], 40, null).map((item) => item.code)).toEqual(['40']);
    expect(sizesWithSameFeet([size('40', 40, used)], 40, '40')).toEqual([]);
  });

  it('pies enteros de 10 a 60 con su TEU a la vista: 1 hasta 20 pies, 2 por encima', () => {
    expect([feetOf('20'), feetOf(' 45 '), feetOf('9'), feetOf('61'), feetOf('40.5'), feetOf('')]).toEqual([20, 45, null, null, null, null]);
    expect([previewTeu('10'), previewTeu('20'), previewTeu('21'), previewTeu('45'), previewTeu('x')]).toEqual([1, 1, 2, 2, null]);
    expect(validateContainerSizeDraft({ ...emptyContainerSizeDraft(), code: '45', name: '45 pies', feet: '70' }, { creating: true, takenCodes: [] })).toEqual({ feet: { kind: 'feet_range' } });
    expect(toContainerSizeInput({ ...emptyContainerSizeDraft(), code: ' 45 ', name: ' 45 pies ', feet: '45' })).toEqual({ code: '45', name: '45 pies', feet: 45, validFrom: null, validTo: null });
  });

  it('el tipo nace con «Refrigerado» apagado; la tecnología solo pide código y nombre', () => {
    expect(emptyContainerTypeDraft().isReefer).toBe(false);
    expect(toContainerTypeInput({ ...emptyContainerTypeDraft(), code: 'rx', name: 'Refrigerado X', isReefer: true })).toEqual({ code: 'RX', name: 'Refrigerado X', isReefer: true, validFrom: null, validTo: null });
    expect(validateContainerTypeDraft({ ...draftFromContainerType(containerType('DV', { validFrom: null })), name: 'Seco' }, { creating: false, takenCodes: ['DV'] })).toEqual({});
    expect(validateContainerTechnologyDraft({ ...emptyContainerTechnologyDraft(), code: 'CA' }, { creating: true, takenCodes: ['CA'] })).toEqual({ code: { kind: 'taken' }, name: { kind: 'required' } });
  });
});

describe('categoría del IMO (API-MDM-005 §3.8)', () => {
  const cls = (code: string, over: Partial<DangerousGoodsClass> = {}): DangerousGoodsClass => ({
    ...base,
    validFrom: null,
    code,
    name: code,
    description: null,
    hasDivisions: true,
    divisionCount: 0,
    activeDivisionCount: 0,
    deactivationReason: null,
    createdAt: null,
    createdBy: null,
    updatedAt: null,
    updatedBy: null,
    ...over,
  });

  it('ofrece las nueve por código, también las inactivas (el alta las admite), y marca las que no se ofrecen hoy', () => {
    const choices = classChoices([cls('3', { status: 'Active' }), cls('1'), cls('2', { status: 'Active', validTo: '2026-10-31' })], TODAY);
    expect(choices.map((choice) => [choice.cls.code, choice.selectable])).toEqual([
      ['1', false],
      ['2', false],
      ['3', true],
    ]);
  });
});

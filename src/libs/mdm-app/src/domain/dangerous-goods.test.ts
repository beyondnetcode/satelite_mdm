import type { DangerousGoodsClass, DangerousGoodsDivision } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import {
  dangerousGoodsIndicators,
  draftFromDangerousGoodsClass,
  emptyDangerousGoodsDivisionDraft,
  isOutsideClassValidity,
  observedReason,
  suggestedDivisionCode,
  toDangerousGoodsClassChange,
  toDangerousGoodsDivisionInput,
  validateDangerousGoodsClassDraft,
  validateDangerousGoodsDivisionDraft,
} from './dangerous-goods.ts';

/** Clases IMO en la interfaz (API-MDM-005 0.6.0 §3.7 y §3.8). */

const TODAY = '2026-11-10';
const audit = { createdAt: null, createdBy: null, updatedAt: null, updatedBy: null, deactivationReason: null, description: null };
const base = { validFrom: null, validTo: null, status: 'Active' as const, seeded: true, firstActivatedAt: '2026-11-05T15:00:00.000+00:00', firstActivatedBy: 'carmen.rios', version: 2, ...audit };
const pending = { status: 'Inactive' as const, firstActivatedAt: null, firstActivatedBy: null, version: 1 };

const cls = (code: string, over: Partial<DangerousGoodsClass> = {}): DangerousGoodsClass => ({ ...base, code, name: `Clase ${code}`, hasDivisions: true, divisionCount: 0, activeDivisionCount: 0, ...over });
const imo = (code: string, over: Partial<DangerousGoodsDivision> = {}): DangerousGoodsDivision => ({ ...base, code, classCode: code.slice(0, 1), name: `IMO ${code}`, ...over });

describe('indicadores de la cabecera', () => {
  it('completos, pendientes de validar y observados, por categoría e IMO', () => {
    const classes = [cls('1', pending), cls('2'), cls('3', { hasDivisions: false }), cls('7', { status: 'Inactive', deactivationReason: 'No' }), cls('9', { validTo: '2026-10-01' })];
    const divisions = [
      imo('1.1', pending),
      imo('2.1'),
      imo('2.3', pending),
      imo('3'),
      imo('4.3', { classCode: '2', validTo: '2026-10-31' }),
      imo('9'),
    ];
    expect(dangerousGoodsIndicators(classes, divisions, TODAY)).toEqual({
      complete: { classes: 2, divisions: 2 },
      pending: { classes: 1, divisions: 2 },
      // 4.3 venció; 9 sigue sin fin con su categoría vencida: fuera de su vigencia.
      observed: { classes: 1, divisions: 2 },
    });
  });

  it('un IMO activo con vigencia fuera de la de su categoría está observado; no se exige que quepa para ofrecerlo', () => {
    expect(isOutsideClassValidity({ validFrom: null, validTo: null }, { validFrom: '2026-01-01', validTo: null })).toBe(true);
    expect(isOutsideClassValidity({ validFrom: '2026-02-01', validTo: '2026-12-31' }, { validFrom: '2026-01-01', validTo: '2026-12-31' })).toBe(false);
    expect(isOutsideClassValidity({ validFrom: null, validTo: '2027-01-31' }, { validFrom: null, validTo: '2026-12-31' })).toBe(true);
    const narrow = cls('2', { validTo: '2026-12-31' });
    expect(observedReason(imo('2.1'), narrow, TODAY)).toBe('outsideClass');
    expect(observedReason(imo('2.1', { validTo: '2026-11-01' }), narrow, TODAY)).toBe('expired');
    expect(observedReason(imo('2.1', { status: 'Inactive' }), narrow, TODAY)).toBeNull();
    expect(dangerousGoodsIndicators([narrow], [imo('2.1')], TODAY)).toMatchObject({ complete: { divisions: 1 }, observed: { divisions: 1 } });
  });
});

describe('código propuesto y formularios', () => {
  it('propone n. con divisiones y el código de la categoría sin ellas', () => {
    expect(suggestedDivisionCode({ code: '2', hasDivisions: true })).toBe('2.');
    expect(suggestedDivisionCode({ code: '3', hasDivisions: false })).toBe('3');
  });

  it('el alta del IMO sigue las reglas de §3.8 en su orden: categoría, patrón, prefijo, forma y repetido', () => {
    const classes = [cls('2'), cls('3', { hasDivisions: false })];
    const rules = { creating: true, takenCodes: ['2.1'], classes };
    const check = (code: string, classCode: string) => validateDangerousGoodsDivisionDraft({ ...emptyDangerousGoodsDivisionDraft(), code, classCode, name: 'X' }, rules);
    expect(check('2.4', '')).toEqual({ classCode: { kind: 'required' } });
    expect(check('2.', '2')).toEqual({ code: { kind: 'imo_format' } });
    expect(check('3.1', '2')).toEqual({ code: { kind: 'class_mismatch', classCode: '2' } });
    expect(check('2', '2')).toEqual({ code: { kind: 'shape_mismatch', classCode: '2', hasDivisions: true } });
    expect(check('3.1', '3')).toEqual({ code: { kind: 'shape_mismatch', classCode: '3', hasDivisions: false } });
    expect(check('2.1', '2')).toEqual({ code: { kind: 'taken' } });
    expect(check(' 2.4 ', '2')).toEqual({});
    expect(toDangerousGoodsDivisionInput({ code: ' 2.4 ', classCode: '2', name: ' Otro ', description: ' ', validFrom: '', validTo: '' })).toEqual({ code: '2.4', classCode: '2', name: 'Otro', description: null, validFrom: null, validTo: null });
  });

  it('la categoría: nombre obligatorio, descripción hasta 500 y vigencia ordenada; el cuerpo repite el código', () => {
    const draft = draftFromDangerousGoodsClass(cls('9', { description: 'Varios' }));
    expect(validateDangerousGoodsClassDraft({ ...draft, name: ' ', description: 'x'.repeat(501), validFrom: '2026-12-01', validTo: '2026-11-01' })).toEqual({
      name: { kind: 'required' },
      description: { kind: 'too_long', max: 500 },
      validTo: { kind: 'before' },
    });
    expect(toDangerousGoodsClassChange(draft)).toEqual({ code: '9', name: 'Clase 9', description: 'Varios', validFrom: null, validTo: null });
  });
});

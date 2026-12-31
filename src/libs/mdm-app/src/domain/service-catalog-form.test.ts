import { describe, expect, it } from 'vitest';
import {
  draftFromServiceCatalogItem,
  emptyServiceCatalogDraft,
  toServiceCategoryInput,
  toUnitOfMeasureInput,
  toggleOf,
  validateServiceCatalogDraft,
} from './service-catalog-form.ts';

/** Formulario de categorías y unidades de medida (UI-MDM-003 §6): reglas locales que anticipan las del contrato. */

const TAKEN = ['CUSTOMS', 'INSURANCE'];

describe('categorías y unidades: formulario', () => {
  it('el alta exige código y nombre; el código se normaliza antes de comprobar el patrón y la unicidad', () => {
    expect(validateServiceCatalogDraft(emptyServiceCatalogDraft(), { kind: 'categories', creating: true, takenCodes: TAKEN })).toEqual({
      code: { kind: 'required' },
      name: { kind: 'required' },
    });
    const draft = { ...emptyServiceCatalogDraft(), name: 'Seguros' };
    expect(validateServiceCatalogDraft({ ...draft, code: ' insurance ' }, { kind: 'categories', creating: true, takenCodes: TAKEN })).toEqual({ code: { kind: 'taken' } });
    expect(validateServiceCatalogDraft({ ...draft, code: '9X' }, { kind: 'categories', creating: true, takenCodes: TAKEN })).toEqual({ code: { kind: 'code_format' } });
    expect(validateServiceCatalogDraft({ ...draft, code: 'carga suelta' }, { kind: 'categories', creating: true, takenCodes: TAKEN })).toEqual({});
  });

  it('en la corrección el código no se valida (no cambia); el nombre sí', () => {
    const draft = draftFromServiceCatalogItem({ code: 'CUSTOMS', name: 'Aduanas', description: null, isActive: true, version: 3 });
    expect(validateServiceCatalogDraft({ ...draft, name: ' ' }, { kind: 'categories', creating: false, takenCodes: TAKEN })).toEqual({ name: { kind: 'required' } });
  });

  it('la unidad valida su código UN/ECE solo si lo hay; la categoría los ignora', () => {
    const draft = { code: 'BOX', name: 'Caja', unEce20Code: 'k-g', taxCodes: [] };
    expect(validateServiceCatalogDraft(draft, { kind: 'units', creating: true, takenCodes: TAKEN })).toEqual({ unEce20Code: { kind: 'unit_code_format' } });
    expect(validateServiceCatalogDraft(draft, { kind: 'categories', creating: true, takenCodes: TAKEN })).toEqual({});
  });

  it('cada fila de código tributario pide país y código, y un país no se repite (G-730)', () => {
    const rows = [{ countryCode: 'PE', code: 'zz' }, { countryCode: 'PE', code: 'A-1' }, { countryCode: '', code: '' }];
    expect(validateServiceCatalogDraft({ code: 'BOX', name: 'Caja', unEce20Code: '', taxCodes: rows }, { kind: 'units', creating: true, takenCodes: TAKEN })).toEqual({
      'taxCodes[1].countryCode': { kind: 'country_repeated' },
      'taxCodes[1].code': { kind: 'tax_code_format' },
      'taxCodes[2].countryCode': { kind: 'required' },
      'taxCodes[2].code': { kind: 'required' },
    });
  });

  it('el cuerpo: código normalizado, nombre recortado y códigos de unidad vacíos como null', () => {
    const draft = { code: 'carga suelta', name: ' Carga suelta ', unEce20Code: ' kgm ', taxCodes: [{ countryCode: 'PE', code: ' kgm ' }] };
    expect(toServiceCategoryInput(draft)).toEqual({ code: 'CARGA_SUELTA', name: 'Carga suelta' });
    expect(toUnitOfMeasureInput(draft)).toEqual({ code: 'CARGA_SUELTA', name: 'Carga suelta', unEce20Code: 'KGM', taxCodes: [{ countryCode: 'PE', code: 'KGM' }] });
  });

  it('el borrador de una unidad trae sus códigos; activar lo inactivo y desactivar lo activo', () => {
    const unit = { code: 'SERVICE', name: 'Servicio', description: null, isActive: false, version: 1, unEce20Code: 'E48', taxCodes: [{ countryCode: 'PE', code: 'ZZ' }] };
    expect(draftFromServiceCatalogItem(unit)).toEqual({ code: 'SERVICE', name: 'Servicio', unEce20Code: 'E48', taxCodes: [{ countryCode: 'PE', code: 'ZZ' }] });
    expect(toggleOf(unit)).toBe('activate');
    expect(toggleOf({ ...unit, isActive: true })).toBe('deactivate');
  });
});

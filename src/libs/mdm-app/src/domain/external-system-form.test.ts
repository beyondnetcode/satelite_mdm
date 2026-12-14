import type { ExternalSystem } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import {
  draftFromExternalSystem,
  emptyExternalSystemDraft,
  isExternalSystemDraftDirty,
  newEntryDraft,
  toCreateExternalSystemRequest,
  toExternalSystemInput,
  validateExternalSystemDraft,
  type ExternalSystemDraft,
} from './external-system-form.ts';

const ERP: ExternalSystem = {
  id: null,
  createdAt: '2026-10-28T15:00:00.000+00:00',
  createdBy: 'carga-inicial',
  updatedAt: null,
  updatedBy: null,
  code: 'ERP',
  origin: 'GROUP',
  acceptsReferences: true,
  name: 'ERP corporativo',
  description: null,
  instances: [{ code: 'PROD', name: 'Producción', isActive: true }],
  objectTypes: [
    { code: 'COMPANY', name: 'Empresa', isActive: false, appliesTo: ['PARTY'] },
    { code: 'SITE', name: 'Sede', isActive: true, appliesTo: ['ESTABLISHMENT'] },
  ],
  isActive: true,
  version: 1,
};

const CREATING = { creating: true, takenCodes: ['ERP'], active: true } as const;
const EDITING = { creating: false, takenCodes: ['ERP'], active: true } as const;

function withEntry(draft: ExternalSystemDraft, list: 'instances' | 'objectTypes', fields: { code: string; name: string }): ExternalSystemDraft {
  return { ...draft, [list]: [...draft[list], { ...newEntryDraft(), ...fields }] };
}

/** Un alta con un tipo de objeto válido: cumple G-770 y «Se aplica a». */
function withType(draft: ExternalSystemDraft): ExternalSystemDraft {
  return { ...draft, objectTypes: [{ ...newEntryDraft(), code: 'SITE', name: 'Sede', appliesTo: ['PARTY'] }] };
}

describe('formulario del sistema externo (C-10, C-11, G-564)', () => {
  it('alta: código y nombre obligatorios; el código sigue el patrón y no se reutiliza', () => {
    expect(validateExternalSystemDraft(withType(emptyExternalSystemDraft()), CREATING)).toEqual({ code: { kind: 'required' }, name: { kind: 'required' } });
    const named = withType({ ...emptyExternalSystemDraft(), name: 'Almacén' });
    expect(validateExternalSystemDraft({ ...named, code: '1wms' }, CREATING)).toEqual({ code: { kind: 'code_format' } });
    expect(validateExternalSystemDraft({ ...named, code: ' erp ' }, CREATING)).toEqual({ code: { kind: 'taken' } });
    expect(validateExternalSystemDraft({ ...named, code: 'mi wms' }, CREATING)).toEqual({});
  });

  it('edición: el código no se valida; nombre y descripción acotados', () => {
    const draft = draftFromExternalSystem(ERP);
    expect(validateExternalSystemDraft(draft, EDITING)).toEqual({});
    expect(validateExternalSystemDraft({ ...draft, name: ' ', description: 'x'.repeat(501) }, EDITING)).toEqual({ name: { kind: 'required' }, description: { kind: 'too_long' } });
  });

  it('las entradas nuevas llevan código con su patrón (el guion se admite) y sin repetirse; las existentes no se revalidan', () => {
    let draft = draftFromExternalSystem(ERP);
    draft = withEntry(draft, 'instances', { code: 'prd-100', name: 'Producción 100' });
    draft = withEntry(draft, 'instances', { code: 'PRD-100', name: 'Repetida' });
    draft = withEntry(draft, 'instances', { code: '-x', name: 'Mala' });
    draft = withEntry(draft, 'objectTypes', { code: '', name: '' });
    expect(validateExternalSystemDraft(draft, EDITING)).toEqual({
      'instances.2.code': { kind: 'duplicate' },
      'instances.3.code': { kind: 'code_format' },
      'objectTypes.2.code': { kind: 'required' },
      'objectTypes.2.name': { kind: 'required' },
      'objectTypes.2.appliesTo': { kind: 'applies_required' },
    });
    // Una nueva con el código de una existente también es repetida.
    expect(validateExternalSystemDraft(withEntry(draftFromExternalSystem(ERP), 'instances', { code: 'prod', name: 'Otra' }), EDITING)).toEqual({ 'instances.1.code': { kind: 'duplicate' } });
  });

  it('arma los cuerpos: normaliza los códigos de entrada, recorta y manda la descripción vacía como null', () => {
    const draft = withEntry({ ...emptyExternalSystemDraft(), code: ' mi-wms ', name: ' Almacén ', description: '  ' }, 'instances', { code: ' prd-100 ', name: ' Producción ' });
    expect(toCreateExternalSystemRequest(draft)).toEqual({
      code: 'MI_WMS',
      name: 'Almacén',
      description: null,
      instances: [{ code: 'PRD-100', name: 'Producción', isActive: true }],
      objectTypes: [],
      origin: 'CUSTOMER',
      acceptsReferences: false,
    });
    expect(toExternalSystemInput(draftFromExternalSystem(ERP))).toEqual({
      name: 'ERP corporativo',
      description: null,
      instances: [{ code: 'PROD', name: 'Producción', isActive: true }],
      objectTypes: [
        { code: 'COMPANY', name: 'Empresa', isActive: false, appliesTo: ['PARTY'] },
        { code: 'SITE', name: 'Sede', isActive: true, appliesTo: ['ESTABLISHMENT'] },
      ],
      origin: 'GROUP',
      acceptsReferences: true,
    });
  });

  it('G-770: un sistema activo exige un tipo de objeto activo; uno desactivado, no', () => {
    const base = { ...emptyExternalSystemDraft(), code: 'WMS', name: 'Almacén', acceptsReferences: true };
    expect(validateExternalSystemDraft(base, CREATING)).toEqual({ objectTypes: { kind: 'type_required' } });
    // G-1799: el alta nace sin referencias externas, así que no exige tipos de objeto.
    expect(validateExternalSystemDraft({ ...base, acceptsReferences: false }, CREATING)).toEqual({});
    const inactive = { ...base, objectTypes: [{ ...newEntryDraft(), code: 'A', name: 'A', isActive: false, appliesTo: ['PARTY' as const] }] };
    expect(validateExternalSystemDraft(inactive, CREATING)).toEqual({ objectTypes: { kind: 'type_required' } });
    expect(validateExternalSystemDraft(base, { ...EDITING, active: false })).toEqual({});
    expect(validateExternalSystemDraft(withType(base), CREATING)).toEqual({});
  });

  it('0.13.0: cada tipo de objeto marca a qué se aplica; las instancias no llevan appliesTo', () => {
    const typed = withType({ ...emptyExternalSystemDraft(), code: 'WMS', name: 'Almacén' });
    const [only] = typed.objectTypes;
    const unmarked = { ...typed, objectTypes: [{ ...only!, appliesTo: [] }] };
    expect(validateExternalSystemDraft(unmarked, CREATING)).toEqual({ 'objectTypes.0.appliesTo': { kind: 'applies_required' } });
    const request = toCreateExternalSystemRequest(withEntry({ ...typed, objectTypes: [{ ...only!, appliesTo: ['SERVICE', 'PARTY'] }] }, 'instances', { code: 'prd', name: 'Producción' }));
    expect(request.objectTypes).toEqual([{ code: 'SITE', name: 'Sede', isActive: true, appliesTo: ['PARTY', 'SERVICE'] }]);
    expect(request.instances).toEqual([{ code: 'PRD', name: 'Producción', isActive: true }]);
    expect(isExternalSystemDraftDirty(typed, { ...typed, objectTypes: [{ ...only!, appliesTo: ['PARTY', 'SERVICE'] }] })).toBe(true);
  });

  it('hay cambios solo si algo cambió, sin contar la identidad local de las filas', () => {
    const initial = draftFromExternalSystem(ERP);
    expect(isExternalSystemDraftDirty(initial, draftFromExternalSystem(ERP))).toBe(false);
    expect(isExternalSystemDraftDirty(initial, { ...initial, name: 'Otro' })).toBe(true);
    expect(isExternalSystemDraftDirty(initial, withEntry(initial, 'instances', { code: 'QAS', name: 'Calidad' }))).toBe(true);
  });
});

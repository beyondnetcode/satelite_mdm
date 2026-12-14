import type { PartyContact } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { currentPrimaryOf, emptyContactDraft, toContactInput, validateContactDraft, type ContactDraft } from './contact-form.ts';
import { toCreateContactTypeRequest, validateContactTypeDraft } from './contact-type-form.ts';

const TODAY = '2026-11-04';
const draft = (overrides: Partial<ContactDraft> = {}): ContactDraft => ({ ...emptyContactDraft(), contactTypeCode: 'BILLING', fullName: 'Persona Ejemplo', email: 'a@ejemplo.pe', ...overrides });
const rules = { today: TODAY, currentPrimary: undefined };

describe('formulario de contacto (P-27, P-28)', () => {
  it('exige tipo y nombre, y al menos un canal', () => {
    expect(validateContactDraft(emptyContactDraft(), rules)).toEqual({
      contactTypeCode: { kind: 'required' },
      fullName: { kind: 'required' },
      email: { kind: 'channel_required' },
    });
    expect(validateContactDraft(draft({ email: '', phone: '+51 999 999 999' }), rules)).toEqual({});
  });

  it('correo con forma local@dominio y teléfono que quede en E.164', () => {
    expect(validateContactDraft(draft({ email: 'sin-dominio@' }), rules)).toEqual({ email: { kind: 'email_format' } });
    expect(validateContactDraft(draft({ phone: '999 999 999' }), rules)).toEqual({ phone: { kind: 'phone_format' } });
    expect(validateContactDraft(draft({ phone: '0051 (1) 555-0000' }), rules)).toEqual({});
  });

  it('«hasta» no antes de «desde» (vacío es hoy)', () => {
    expect(validateContactDraft(draft({ validTo: '2026-11-03' }), rules)).toEqual({ validTo: { kind: 'before', from: TODAY } });
    expect(validateContactDraft(draft({ validFrom: '2026-02-30' }), rules)).toEqual({ validFrom: { kind: 'date_invalid' } });
  });

  it('principal: con otro principal del tipo exige reemplazarlo', () => {
    const taken = { today: TODAY, currentPrimary: { name: 'Otra Persona' } };
    expect(validateContactDraft(draft({ isPrimary: true }), taken)).toEqual({ isPrimary: { kind: 'primary_taken', name: 'Otra Persona' } });
    expect(validateContactDraft(draft({ isPrimary: true, replacesPrimary: true }), taken)).toEqual({});
  });

  it('el cuerpo normaliza el teléfono, recorta y envía null lo vacío; replacesPrimary solo con principal', () => {
    expect(toContactInput(draft({ email: '  ', phone: '+51 (1) 555-0000', jobTitle: '  ', replacesPrimary: true }))).toEqual({
      contactTypeCode: 'BILLING',
      fullName: 'Persona Ejemplo',
      jobTitle: null,
      email: null,
      phone: '+5115550000',
      establishmentId: null,
      isPrimary: false,
      replacesPrimary: false,
      validFrom: null,
      validTo: null,
    });
  });

  it('el principal actual es el activo del mismo tipo, salvo el propio', () => {
    const base = { contactTypeCode: 'BILLING', status: 'Active', isPrimary: true } as const;
    const contacts = [
      { ...base, id: 'a', fullName: 'A' },
      { ...base, id: 'b', fullName: 'B', status: 'Inactive' },
    ] as unknown as readonly PartyContact[];
    expect(currentPrimaryOf(contacts, 'BILLING', null)?.fullName).toBe('A');
    expect(currentPrimaryOf(contacts, 'BILLING', 'a')).toBeUndefined();
    expect(currentPrimaryOf(contacts, 'COMMERCIAL', null)).toBeUndefined();
  });
});

describe('formulario de tipo de contacto (C-20, C-21)', () => {
  it('código normalizado, con formato y no reutilizable', () => {
    const create = { creating: true, takenCodes: ['BILLING'] };
    expect(validateContactTypeDraft({ code: 'billing', name: 'x', description: '' }, create)).toEqual({ code: { kind: 'taken' } });
    expect(validateContactTypeDraft({ code: '1A', name: '', description: '' }, create)).toEqual({ code: { kind: 'code_format' }, name: { kind: 'required' } });
    expect(toCreateContactTypeRequest({ code: ' legal y-cumplimiento ', name: ' Legal ', description: '' })).toEqual({ code: 'LEGAL_Y_CUMPLIMIENTO', name: 'Legal', description: null });
  });
});

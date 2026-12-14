import { describe, expect, it } from 'vitest';
import {
  EMPTY_PORT_INSTITUTION_DRAFT,
  changeRequestOf,
  createRequestOf,
  draftCode,
  gisisIssue,
  gisisPlaceholder,
  normalizeSuffixInput,
  proposedSuffix,
  validateNewPortInstitution,
  validatePortInstitutionChange,
  withPicked,
  type PickedInstitution,
  type PickedPort,
} from './port-institution-form.ts';

/** Formulario de «Nueva asociación» y «Editar» (PROP-MDM-008 §3.3 y §6). */

const CALLAO: PickedPort = { placeId: '90000000-0000-4000-8000-000000000006', unLocode: 'PECLL', name: 'Callao' };
const PAITA: PickedPort = { placeId: '90000000-0000-4000-8000-000000000801', unLocode: 'PEPAI', name: 'Paita' };
const DPWORLD: PickedInstitution = { partyId: 'b0000000-0000-4000-8000-000000000401', code: 'DPWORLD', name: 'DP World Callao' };
const NORTE: PickedInstitution = { partyId: 'b0000000-0000-4000-8000-000000000999', code: 'Terminal_Norte del Perú', name: 'Terminal Norte' };

describe('código propuesto (§3.3)', () => {
  it('el sufijo sale de Party.Code con la regla del servidor', () => {
    expect(proposedSuffix(DPWORLD)).toBe('DPWORLD');
    expect(proposedSuffix(NORTE)).toBe('TERMINAL-NORTE');
  });

  it('al elegir los dos se completan código y descripción; cambiar el puerto conserva lo que la persona escribió', () => {
    const withPort = withPicked(EMPTY_PORT_INSTITUTION_DRAFT, { port: CALLAO });
    expect(withPort).toMatchObject({ suffix: '', description: '' });
    const both = withPicked(withPort, { institution: DPWORLD });
    expect(both).toMatchObject({ suffix: 'DPWORLD', description: 'Callao – DP World Callao' });
    expect(draftCode(both)).toBe('PECLL-DPWORLD');
    // Otro puerto: la propuesta sigue a la nueva elección mientras no se haya editado.
    expect(withPicked(both, { port: PAITA })).toMatchObject({ suffix: 'DPWORLD', description: 'Paita – DP World Callao' });
    const edited = { ...both, suffix: 'DPW', description: 'DP World, muelle sur' };
    expect(withPicked(edited, { port: PAITA })).toMatchObject({ suffix: 'DPW', description: 'DP World, muelle sur' });
    expect(withPicked(both, { institution: NORTE })).toMatchObject({ suffix: 'TERMINAL-NORTE', description: 'Callao – Terminal Norte' });
  });

  it('el sufijo tecleado se limpia: mayúsculas, sin tildes ni símbolos, hasta 14', () => {
    expect(normalizeSuffixInput('dp world_ñ!')).toBe('DPWORLD');
    expect(normalizeSuffixInput('apm-terminals-callao')).toBe('APM-TERMINALS-');
    expect(gisisPlaceholder('PEPAI')).toBe('PEPAI-0000');
    expect(gisisPlaceholder(null)).toBe('PECLL-0000');
  });
});

describe('validaciones del alta y del cambio', () => {
  it('puerto, institución y sufijo son obligatorios; la descripción vacía la genera el servidor', () => {
    expect(validateNewPortInstitution(EMPTY_PORT_INSTITUTION_DRAFT)).toEqual({ port: { kind: 'required' }, institution: { kind: 'required' }, suffix: { kind: 'required' } });
    const draft = withPicked(withPicked(EMPTY_PORT_INSTITUTION_DRAFT, { port: CALLAO }), { institution: DPWORLD });
    expect(validateNewPortInstitution({ ...draft, description: '' })).toEqual({});
    expect(validateNewPortInstitution({ ...draft, suffix: '-X' })).toEqual({ suffix: { kind: 'format' } });
    expect(validateNewPortInstitution({ ...draft, description: 'x'.repeat(201) })).toEqual({ description: { kind: 'too_long' } });
  });

  it('GISIS: vacío vale; formato y prefijo del puerto', () => {
    expect(gisisIssue('', 'PECLL')).toBeUndefined();
    expect(gisisIssue('pecll-0046', 'PECLL')).toBeUndefined();
    expect(gisisIssue('PECLL-46', 'PECLL')).toEqual({ kind: 'format' });
    expect(gisisIssue('PEPAI-0012', 'PECLL')).toEqual({ kind: 'port_mismatch', unLocode: 'PECLL' });
    expect(validatePortInstitutionChange({ description: ' ', gisisNumber: 'PEPAI-0012' }, 'PECLL')).toEqual({ description: { kind: 'required' }, gisisNumber: { kind: 'port_mismatch', unLocode: 'PECLL' } });
  });

  it('el cuerpo de PI-02 lleva el código del formulario y lo vacío como null; el de PI-04 quita el GISIS con null', () => {
    const draft = { ...withPicked(withPicked(EMPTY_PORT_INSTITUTION_DRAFT, { port: CALLAO }), { institution: DPWORLD }), description: '  ', gisisNumber: 'pecll-0046 ' };
    expect(createRequestOf(draft, CALLAO, DPWORLD)).toEqual({ portPlaceId: CALLAO.placeId, institutionPartyId: DPWORLD.partyId, code: 'PECLL-DPWORLD', description: null, gisisNumber: 'PECLL-0046' });
    expect(changeRequestOf('PECLL-DPWORLD', { description: ' Callao – DP World ', gisisNumber: '' })).toEqual({ code: 'PECLL-DPWORLD', description: 'Callao – DP World', gisisNumber: null });
  });
});

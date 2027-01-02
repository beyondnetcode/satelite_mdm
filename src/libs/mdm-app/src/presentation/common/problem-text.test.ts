import { MdmContractError, MdmNetworkError, MdmProblemError, type MdmProblem } from '@mdm/contracts';
import { setLocale } from '@suite/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { problemText, roleListText } from './problem-text.ts';

const BASE = { title: 'Valor no admisible', detail: null, instance: 'prueba', errors: {} } as const;

function roleError(code: 'party_relationship.role_required' | 'party_relationship.role_not_current'): MdmProblemError {
  const problem: MdmProblem = {
    ...BASE,
    status: 422,
    code,
    roleRule: { end: 'from', partyId: 'b0000000-0000-4000-8000-000000000001', kindCode: 'AGENT_OF', requiredRoleTypeCodes: ['SHIPPING_AGENT'] },
  };
  return new MdmProblemError(problem, 'prueba');
}

describe('texto de los errores de roles de una relación (G-790): qué pasó, por qué y qué hacer', () => {
  it('lista de roles en español', () => {
    expect(roleListText([])).toBe('');
    expect(roleListText(['A'])).toBe('A');
    expect(roleListText(['A', 'B'])).toBe('A o B');
    expect(roleListText(['A', 'B', 'C'])).toBe('A, B o C');
  });

  it('role_required con un rol: nombre del socio de negocio y del rol, y la acción', () => {
    const text = problemText(roleError('party_relationship.role_required'), { relationshipRoles: { partyName: 'Naviera Pacífico', roleNames: ['Agente marítimo'] } });
    expect(text.message).toBe('“Naviera Pacífico” no tiene el rol Agente marítimo, que esta relación exige.');
    expect(text.hint).toBe('Asígnaselo primero en su ficha, pestaña Roles, o elige otro socio de negocio.');
  });

  it('role_required con varios roles: «ninguno de los roles» y «uno de ellos»', () => {
    const text = problemText(roleError('party_relationship.role_required'), {
      relationshipRoles: { partyName: 'Naviera Pacífico', roleNames: ['Agente marítimo', 'Agente de aduanas', 'Agente de carga internacional'] },
    });
    expect(text.message).toBe('“Naviera Pacífico” no tiene ninguno de los roles Agente marítimo, Agente de aduanas o Agente de carga internacional, que esta relación exige.');
    expect(text.hint).toBe('Asígnale uno de ellos en su ficha, pestaña Roles, o elige otro socio de negocio.');
  });

  it('role_not_current dice cuál rol y por qué no vale, con la acción que corresponde a cada causa', () => {
    const held = (lapse: 'suspended' | 'terminated' | 'expired' | 'future') =>
      problemText(roleError('party_relationship.role_not_current'), { relationshipRoles: { partyName: 'Naviera Pacífico', roleNames: ['Agente marítimo'], held: { name: 'Agente marítimo', lapse } } });
    expect(held('suspended').message).toBe('“Naviera Pacífico” tiene el rol Agente marítimo, pero no está vigente en la fecha de inicio de la relación (está suspendido).');
    expect(held('suspended').hint).toBe('Reactívalo en su ficha, pestaña Roles, o cambia la fecha “Desde”.');
    expect(held('terminated').message).toContain('(está terminado)');
    expect(held('terminated').hint).toBe('Asígnaselo de nuevo en su ficha, pestaña Roles, o cambia la fecha “Desde”.');
    expect(held('expired').message).toContain('(está vencido)');
    expect(held('future').message).toContain('(aún no empieza)');
    expect(held('future').hint).toBe('Cambia la fecha “Desde” o ajusta la vigencia del rol en su ficha, pestaña Roles.');
  });

  it('sin datos cargados: el texto genérico sigue diciendo qué pasó y qué hacer, sin códigos', () => {
    expect(problemText(roleError('party_relationship.role_required')).message).toBe('Uno de los dos socios de negocio no tiene el rol que esta relación exige.');
    expect(problemText(roleError('party_relationship.role_not_current')).message).toBe(
      'Uno de los dos socios de negocio tiene el rol que esta relación exige, pero no está vigente en la fecha de inicio.',
    );
    expect(problemText(roleError('party_relationship.role_not_current')).hint).toBe('Revisa el rol en su ficha, pestaña Roles, o cambia la fecha “Desde”.');
  });
});

describe('código sin microcopia propia (G-1465): la web usa el detail de la API, que siempre es un texto para la persona', () => {
  // Genérico a propósito en la web (GENERIC_BY_DESIGN): sin microcopia propia.
  const sinMicrocopia = (detail: string | null): MdmProblemError =>
    new MdmProblemError({ ...BASE, detail, status: 422, code: 'validation.filter_required' }, 'prueba');

  it('con detail, lo muestra tal cual en lugar del texto genérico', () => {
    const text = problemText(sinMicrocopia('Indica al menos un filtro para buscar.'));
    expect(text).toEqual({ message: 'Indica al menos un filtro para buscar.', hint: null, reload: false });
  });

  it('sin detail o vacío, el texto genérico de siempre', () => {
    expect(problemText(sinMicrocopia(null)).message).toBe('No pudimos completar la acción.');
    expect(problemText(sinMicrocopia('   ')).message).toBe('No pudimos completar la acción.');
  });

  it('un código con microcopia propia la conserva aunque la API traiga detail', () => {
    const problem: MdmProblem = { ...BASE, detail: 'Texto de la API', status: 409, code: 'party.archived' };
    expect(problemText(new MdmProblemError(problem, 'prueba')).message).toBe('Este socio de negocio está archivado y ya no se puede modificar.');
  });
});

describe('sin respuesta del servidor (D-138)', () => {
  afterEach(() => setLocale('es'));

  it('de una escritura dice, en los dos idiomas, que no se sabe si se guardó y que se compruebe antes de repetir', () => {
    const error = new MdmNetworkError('c', { mayHaveSaved: true });
    expect(problemText(error)).toMatchObject({ message: 'No recibimos respuesta del servidor y no sabemos si se guardó.', reload: false });
    expect(problemText(error).hint).toMatch(/^Espera unos segundos y comprueba si el cambio ya está antes de repetirlo/);
    setLocale('en');
    expect(problemText(error).message).toBe('We got no response from the server and don’t know if it was saved.');
    expect(problemText(new MdmNetworkError('c')).message).toBe('There is no connection to the server. Nothing was saved.');
  });
});

describe('un 500 o una respuesta que no se entiende (D-138, G-857): tampoco se afirma que no se guardó nada', () => {
  afterEach(() => setLocale('es'));

  it.each([
    ['un 500', new MdmProblemError({ ...BASE, status: 500, code: 'server.unexpected_error' }, 'c')],
    ['un éxito sin ETag o con un cuerpo inválido', new MdmContractError('P-05', 'falta el ETag', 'c')],
  ])('%s: pide comprobarlo antes de repetir, en los dos idiomas', (_case, error) => {
    expect(problemText(error)).toEqual({
      message: 'No pudimos completar la acción.',
      hint: 'Si estabas guardando, comprueba si el cambio ya está antes de repetirlo. Si se repite, avisa a soporte con la hora.',
      reload: false,
    });
    setLocale('en');
    expect(problemText(error)).toEqual({
      message: 'We could not complete the action.',
      hint: 'If you were saving, check whether the change is already there before you try again. If it happens again, tell support the time.',
      reload: false,
    });
  });
});

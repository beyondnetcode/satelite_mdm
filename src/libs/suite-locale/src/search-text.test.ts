import { describe, expect, it } from 'vitest';
import { findSearchText, foldSearchText, matchesSearchText } from './search-text.ts';

describe('regla única de búsqueda (foldSearchText)', () => {
  it('quita tildes, pasa a minúsculas y recorta y une los espacios', () => {
    expect(foldSearchText('  Exportación   FCL ')).toBe('exportacion fcl');
    expect(foldSearchText('PERÚ')).toBe('peru');
    expect(foldSearchText('Ñandú')).toBe('nandu');
    expect(foldSearchText('Güiña\tdel\nSur')).toBe('guina del sur');
  });

  it('quita solo las marcas combinantes: los signos sueltos se conservan', () => {
    expect(foldSearchText('Callao · DEPOT')).toBe('callao · depot');
    expect(foldSearchText('a^b~c')).toBe('a^b~c');
  });

  it('un texto de solo espacios queda vacío y coincide con todo', () => {
    expect(foldSearchText('   ')).toBe('');
    expect(matchesSearchText('  ', 'cualquiera')).toBe(true);
    expect(matchesSearchText('exportacion  fcl', 'Exportación FCL')).toBe(true);
  });
});

describe('findSearchText: dónde marcar lo buscado en el texto original', () => {
  it('con tildes en el original, el tramo cubre la palabra entera', () => {
    const text = 'Puerto del Perú';
    const found = findSearchText(text, 'peru');
    expect(found).not.toBeNull();
    expect(text.slice(found?.start, found?.end)).toBe('Perú');
  });

  it('con tildes en forma descompuesta y espacios repetidos, no se desplaza', () => {
    const text = 'Agencia  Pérez   del Sur';
    const found = findSearchText(text, 'perez del');
    expect(text.slice(found?.start, found?.end)).toBe('Pérez   del');
  });

  it('nada que marcar: sin coincidencia o con lo buscado vacío', () => {
    expect(findSearchText('Callao', 'lima')).toBeNull();
    expect(findSearchText('Callao', '   ')).toBeNull();
  });
});

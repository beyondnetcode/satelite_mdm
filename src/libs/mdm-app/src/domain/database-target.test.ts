import { describe, expect, it } from 'vitest';
import { EMPTY_DATABASE, isProjectionTables } from './database-target.ts';

describe('Las tablas guardadas de una conexión', () => {
  it('solo se aceptan con un motor conocido y todos sus datos', () => {
    expect(isProjectionTables({ target: EMPTY_DATABASE, createdAt: null })).toBe(true);
    expect(isProjectionTables({ target: { ...EMPTY_DATABASE, engine: 'dbase' }, createdAt: null })).toBe(false);
    expect(isProjectionTables({ target: { engine: 'mysql' }, createdAt: null })).toBe(false);
    expect(isProjectionTables({ target: EMPTY_DATABASE, createdAt: 3 })).toBe(false);
    expect(isProjectionTables(null)).toBe(false);
  });
});

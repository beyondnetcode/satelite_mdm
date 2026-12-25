import { describe, expect, it } from 'vitest';
import type { EntitySample } from '../../domain/data-connection.ts';
import { messageOf, recordsOf, withRecords } from './change-log.ts';

const customers = (...records: ReadonlyArray<Record<string, unknown>>): readonly EntitySample[] => [{ entity: 'customer', records }];
const A = { id: 'a', version: 3, status: 'Active' };
const B = { id: 'b', version: 1, status: 'Active' };

describe('registro de cambios', () => {
  it('empieza con todo y después añade solo lo que cambió, al final', () => {
    const first = withRecords([], customers(A, B), 'T1');
    expect(first.map(({ key, position }) => [key, position])).toEqual([['customer:a', 1], ['customer:b', 2]]);
    expect(withRecords(first, customers(A, B), 'T2')).toEqual(first);
    const second = withRecords(first, customers({ ...A, version: 4, status: 'Suspended' }, B), 'T2');
    expect(second.map(({ key, position }) => [key, position])).toEqual([['customer:b', 2], ['customer:a', 3]]);
    expect(messageOf(second[1]!)).toEqual({ type: 'mdm.customer.state', timestamp: 'T2', data: { id: 'a', version: 4, status: 'Suspended' } });
  });

  it('nunca baja la versión: si el contenido cambia sin subirla, le da la siguiente', () => {
    const first = withRecords([], customers({ ...A, version: 5, status: 'Suspended' }), 'T1');
    const back = withRecords(first, customers(A), 'T2');
    expect(back[0]?.data).toEqual({ id: 'a', version: 6, status: 'Active' });
    expect(withRecords(back, customers(A), 'T3')).toEqual(back);
  });

  it('avisa de lo que sale del dataset una sola vez, y lo devuelve si vuelve', () => {
    const gone = withRecords(withRecords([], customers(A, B), 'T1'), customers(B), 'T2');
    expect(messageOf(gone[1]!)).toEqual({ type: 'mdm.customer.removed', timestamp: 'T2', data: { id: 'a', version: 4 } });
    expect(recordsOf(gone, 'customer')).toEqual([B]);
    expect(withRecords(gone, customers(B), 'T3')).toEqual(gone);
    expect(recordsOf(withRecords(gone, customers(A, B), 'T3'), 'customer')).toEqual([B, { ...A, version: 5 }]);
  });
});

import { describe, expect, it } from 'vitest';
import { annulmentDate, compareRelationships, relationshipDisplayState } from './relationship-state.ts';

const TODAY = '2026-10-24';
const relationship = (change: Partial<Parameters<typeof relationshipDisplayState>[0]>) => ({ status: 'Active' as const, isCurrent: false, validFrom: '2026-01-01', validTo: null, ...change });

describe('relationship-state: anulada y terminada (D-141)', () => {
  it('terminada antes de empezar es «anulada»; la que duró un solo día es «terminada»', () => {
    expect(relationshipDisplayState(relationship({ status: 'Ended', validFrom: '2027-03-01', validTo: '2027-02-28' }), TODAY)).toEqual({ kind: 'annulled' });
    expect(relationshipDisplayState(relationship({ status: 'Ended', validTo: '2026-01-01' }), TODAY)).toEqual({ kind: 'ended' });
  });

  it('solo se anula la activa que empieza después de hoy, con el día anterior a su inicio', () => {
    expect(annulmentDate({ status: 'Active', validFrom: '2027-03-01' }, TODAY)).toBe('2027-02-28');
    expect(annulmentDate({ status: 'Active', validFrom: '2026-10-25' }, TODAY)).toBe(TODAY);
    expect(annulmentDate({ status: 'Active', validFrom: TODAY }, TODAY)).toBeNull();
    expect(annulmentDate({ status: 'Ended', validFrom: '2027-03-01' }, TODAY)).toBeNull();
  });

  it('las anuladas van al final de la lista, detrás de las terminadas', () => {
    const annulled = relationship({ status: 'Ended', validFrom: '2027-03-01', validTo: '2027-02-28' });
    const ended = relationship({ status: 'Ended', validTo: '2026-02-01' });
    const upcoming = relationship({ validFrom: '2027-03-01' });
    expect([annulled, ended, upcoming].toSorted(compareRelationships(TODAY))).toEqual([upcoming, ended, annulled]);
  });
});

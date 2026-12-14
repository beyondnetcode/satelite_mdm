import { describe, expect, it } from 'vitest';
import {
  businessUnitsReadETag,
  deriveDisplayStatus,
  isSystemInUseOn,
  isValidBusinessUnitCode,
  matchesBusinessUnitStatusFilter,
  normalizeBusinessUnitCode,
  parseBusinessUnit,
  parseBusinessUnitAssignmentPage,
  parsePartyBusinessUnit,
  parsePartyBusinessUnitOf,
  parsePartyBusinessUnitsOf,
  type PartyBusinessUnit,
} from './business-units.ts';
import { parseOrNull } from './parse.ts';

/** Contrato TypeScript de las unidades de negocio (PROP-MDM-006 §3.9 y §5.2). */

const PARTY = '0f3e6700-0000-4000-8000-000000000001';

/** El ejemplo de la §5.2, tal cual. */
const ASSIGNMENT: PartyBusinessUnit = {
  id: '5b1e0c3a-8f2d-4c71-9a46-2d7e1f0b9c11',
  partyId: PARTY,
  partyVersion: 42,
  partyRoleId: 'c3a8e1f2-7b6d-4e59-a0c1-2d4f6b8e9a10',
  businessUnitCode: 'DEPOT',
  businessUnitName: 'Depósito',
  businessUnitIsActive: true,
  status: 'Active',
  displayStatus: 'Current',
  validFrom: '2026-11-05',
  validTo: null,
  asOf: '2026-11-05',
  isCurrent: true,
  isEffective: true,
  effectiveness: 'full',
  observations: null,
  systems: [
    {
      id: '9d4c2b10-6a3e-4f58-b1c7-0e2a4d6f8b20',
      systemCode: 'WMS',
      systemName: 'Sistema de almacenes',
      systemOrigin: 'INTERNAL',
      systemIsActive: true,
      systemInstanceCode: null,
      systemInstanceName: null,
      status: 'InUse',
      addedOn: '2026-11-05',
      removedOn: null,
      inUseOnAsOf: true,
    },
  ],
  endedAt: null,
  endedBy: null,
  createdAt: '2026-11-05T15:04:05.123+00:00',
  createdBy: 'aarroyo',
  updatedAt: null,
  updatedBy: null,
};

describe('lectura validada de una asignación (BU-01, BU-02)', () => {
  it('acepta el ejemplo de la §5.2', () => {
    expect(parseOrNull(parsePartyBusinessUnit, ASSIGNMENT)).toEqual(ASSIGNMENT);
  });

  it('rechaza enumeraciones desconocidas y un cierre a medias (CK_PartyBusinessUnits_Closure)', () => {
    expect(parseOrNull(parsePartyBusinessUnit, { ...ASSIGNMENT, displayStatus: 'Vigente' })).toBeNull();
    expect(parseOrNull(parsePartyBusinessUnit, { ...ASSIGNMENT, effectiveness: 'partial' })).toBeNull();
    expect(parseOrNull(parsePartyBusinessUnit, { ...ASSIGNMENT, systems: [{ ...ASSIGNMENT.systems[0], systemOrigin: 'EXTERNAL' }] })).toBeNull();
    expect(parseOrNull(parsePartyBusinessUnit, { ...ASSIGNMENT, status: 'Ended' })).toBeNull();
    expect(parseOrNull(parsePartyBusinessUnit, { ...ASSIGNMENT, status: 'Ended', validTo: '2026-12-31', endedAt: '2026-11-05T15:00:00.000+00:00', endedBy: 'aarroyo', displayStatus: 'Ended' })).not.toBeNull();
    expect(parseOrNull(parsePartyBusinessUnit, { ...ASSIGNMENT, endedBy: 'aarroyo' })).toBeNull();
  });

  it('BU-01 y BU-02 exigen que cada asignación sea de la Party (y la pedida)', () => {
    expect(parseOrNull(parsePartyBusinessUnitsOf(PARTY), [ASSIGNMENT])).toHaveLength(1);
    expect(parseOrNull(parsePartyBusinessUnitsOf('7e2c4a91-3d5b-4f60-8a17-b9c0d2e4f681'), [ASSIGNMENT])).toBeNull();
    expect(parseOrNull(parsePartyBusinessUnitOf(PARTY, ASSIGNMENT.id), ASSIGNMENT)).not.toBeNull();
    expect(parseOrNull(parsePartyBusinessUnitOf(PARTY, '7e2c4a91-3d5b-4f60-8a17-b9c0d2e4f681'), ASSIGNMENT)).toBeNull();
  });

  it('BU-06 añade los datos de la empresa y pagina sin total', () => {
    const item = { ...ASSIGNMENT, partyCode: 'ORG', partyLegalName: 'ORG S.A.', partyStatus: 'Active' };
    expect(parseOrNull(parseBusinessUnitAssignmentPage, { items: [item], nextCursor: null, hasMore: false })?.items[0]).toMatchObject({ partyCode: 'ORG' });
    expect(parseOrNull(parseBusinessUnitAssignmentPage, { items: [ASSIGNMENT], nextCursor: null, hasMore: false })).toBeNull();
  });

  it('el catálogo (C-27) con su versión', () => {
    const unit = { code: 'DEPOT', name: 'Depósito', description: null, isActive: true, version: 1, createdAt: '2026-11-05T15:00:00.000+00:00', createdBy: 'x', updatedAt: null, updatedBy: null };
    expect(parseOrNull(parseBusinessUnit, unit)).toEqual(unit);
    expect(parseOrNull(parseBusinessUnit, { ...unit, version: 0 })).toBeNull();
  });
});

describe('estados derivados (§3.9)', () => {
  const span = (validFrom: string, validTo: string | null, status: 'Active' | 'Ended' = 'Active') => ({ status, validFrom, validTo });

  it('Programada, Vigente, Vencida y Terminada contra asOf', () => {
    expect(deriveDisplayStatus(span('2026-12-01', null), '2026-11-05')).toBe('Scheduled');
    expect(deriveDisplayStatus(span('2026-11-05', null), '2026-11-05')).toBe('Current');
    expect(deriveDisplayStatus(span('2026-01-01', '2026-11-05'), '2026-11-05')).toBe('Current');
    expect(deriveDisplayStatus(span('2026-01-01', '2026-11-04'), '2026-11-05')).toBe('Expired');
    expect(deriveDisplayStatus(span('2026-01-01', '2026-12-31', 'Ended'), '2026-11-05')).toBe('Ended');
  });

  it('el filtro «Historia» reúne vencidas y terminadas', () => {
    expect(matchesBusinessUnitStatusFilter('Expired', 'history')).toBe(true);
    expect(matchesBusinessUnitStatusFilter('Ended', 'history')).toBe(true);
    expect(matchesBusinessUnitStatusFilter('Current', 'history')).toBe(false);
    expect(matchesBusinessUnitStatusFilter('Scheduled', 'all')).toBe(true);
  });

  it('un sistema está en uso en [addedOn, removedOn)', () => {
    expect(isSystemInUseOn({ addedOn: '2026-01-01', removedOn: '2026-02-01' }, '2026-01-31')).toBe(true);
    expect(isSystemInUseOn({ addedOn: '2026-01-01', removedOn: '2026-02-01' }, '2026-02-01')).toBe(false);
    expect(isSystemInUseOn({ addedOn: '2026-01-01', removedOn: '2026-01-01' }, '2026-01-01')).toBe(false);
  });
});

describe('código de la unidad y ETag de lectura', () => {
  it('se normaliza como el de un tipo de rol', () => {
    expect(normalizeBusinessUnitCode(' contenedores  vacíos-x ')).toBe('CONTENEDORES_VACÍOS_X');
    expect(isValidBusinessUnitCode(normalizeBusinessUnitCode('empty containers'))).toBe(true);
    expect(isValidBusinessUnitCode('9X')).toBe(false);
    expect(isValidBusinessUnitCode('X')).toBe(false);
  });

  it('ETag débil y compuesto: Party, catálogo de unidades, de sistemas y fecha', () => {
    expect(businessUnitsReadETag({ partyVersion: 42, businessUnitsVersion: 7, systemsVersion: 15, asOf: '2026-11-05' })).toBe('W/"p42.u7.s15.d20261105"');
  });
});

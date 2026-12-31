import type { TradeLocationSummary } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { EMPTY_PORT_SEARCH, codeCandidate, codeQueryOf, hasPortFilters, mergePortRows, nameQueryOf, parsePortSearch, portSearchIssue, portSearchToParams, unusableReason, type PortSearch } from './port-search.ts';

const search = (change: Partial<PortSearch>): PortSearch => ({ ...EMPTY_PORT_SEARCH, ...change });

function row(id: number, unLocode: string, status: 'Active' | 'Inactive' = 'Active'): TradeLocationSummary {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
    type: 'TradeLocation',
    status,
    countryCode: 'PE',
    level: null,
    officialName: unLocode,
    matchedName: null,
    canonicalCode: { schemeCode: 'UN-LOCODE', value: unLocode },
    parentId: null,
    path: `PE/${unLocode}`,
    displayPath: unLocode,
    redactedSchemes: [],
    version: 1,
    tradeLocation: { unLocode, siteCode: null, siteKind: null, functions: ['SEAPORT'], uneceStatus: 'AI', uneceStatusDate: null, iataCode: null, usableInTradeDocuments: status === 'Active', siteCount: 0, origin: 'Unece' },
  };
}

describe('búsqueda de Puertos: filtro mínimo (US-CEX-020, ADR-0283 D2)', () => {
  it('sin nada aplicado no consulta; «Solo válidos» encendido por omisión no cuenta como filtro', () => {
    expect(portSearchIssue(EMPTY_PORT_SEARCH)).toBe('filter_required');
    expect(hasPortFilters(EMPTY_PORT_SEARCH)).toBe(false);
  });

  it('función, estado, validez u origen solos no acotan; «ca» es corto; país o 3 caracteres sí', () => {
    expect(portSearchIssue(search({ function: 'SEAPORT', uneceStatus: 'AI', usableOnly: false, origin: 'Manual' }))).toBe('filter_required');
    expect(portSearchIssue(search({ text: 'ca' }))).toBe('text_too_short');
    expect(portSearchIssue(search({ text: 'ca', countryCode: 'PE' }))).toBe('text_too_short');
    expect(portSearchIssue(search({ text: 'cal' }))).toBeNull();
    expect(portSearchIssue(search({ countryCode: 'PE' }))).toBeNull();
  });

  it('la dirección guarda solo lo que se aparta de lo por omisión y se lee igual', () => {
    const applied = search({ countryCode: 'PE', text: 'callao', function: 'BORDER_CROSSING', uneceStatus: 'RL', usableOnly: false, origin: 'Manual', includeInactive: true });
    const params = portSearchToParams(applied);
    expect(params.toString()).toBe('country=PE&q=callao&function=border-crossing&status=RL&usable=no&origin=manual&inactive=yes');
    expect(parsePortSearch(params)).toEqual(applied);
    expect(parsePortSearch(new URLSearchParams('country=peru&function=x&status=zz'))).toEqual(EMPTY_PORT_SEARCH);
  });
});

describe('búsqueda por código y por nombre', () => {
  it('el texto se busca también como UN/LOCODE si puede serlo y es del país elegido', () => {
    expect(codeCandidate(search({ text: 'pecll' }))).toBe('PECLL');
    expect(codeCandidate(search({ text: 'callao' }))).toBeNull();
    expect(codeCandidate(search({ text: 'cal', countryCode: 'PE' }))).toBeNull();
    expect(codeCandidate(search({ text: 'PE1', countryCode: 'PE' }))).toBeNull();
    expect(codeQueryOf(search({ text: 'PEPAI', usableOnly: true }), null)).toMatchObject({ unLocode: 'PEPAI', name: null, usableInTradeDocuments: true });
    expect(nameQueryOf(search({ countryCode: 'PE', function: 'AIRPORT', usableOnly: false }), 'c2')).toMatchObject({ countryCode: 'PE', name: null, functions: ['AIRPORT'], usableInTradeDocuments: null, limit: 25, cursor: 'c2' });
  });

  it('une sin repetir, el código exacto primero, y oculta los inactivos salvo por código exacto o con «Incluir inactivos»', () => {
    const exact = row(1, 'PECLL');
    const other = row(2, 'PECHY');
    const inactive = row(3, 'PESVY', 'Inactive');
    expect(mergePortRows([other, exact], [exact, inactive], search({ text: 'PECLL' })).map((item) => item.tradeLocation.unLocode)).toEqual(['PECLL', 'PECHY']);
    expect(mergePortRows([], [inactive], search({ text: 'PESVY' })).map((item) => item.tradeLocation.unLocode)).toEqual(['PESVY']);
    expect(mergePortRows([], [inactive, other], search({ countryCode: 'PE', includeInactive: true }))).toHaveLength(2);
  });

  it('explica por qué un puerto no vale para documentos', () => {
    const trade = { usableInTradeDocuments: false, uneceStatus: 'AI' as const, functions: ['SEAPORT' as const] };
    expect(unusableReason('Inactive', trade)).toBe('inactive');
    expect(unusableReason('Active', { ...trade, uneceStatus: 'RQ' })).toBe('unece_status');
    expect(unusableReason('Active', { ...trade, functions: ['BORDER_CROSSING'] })).toBe('border_only');
    expect(unusableReason('Active', { ...trade, usableInTradeDocuments: true })).toBeNull();
  });
});

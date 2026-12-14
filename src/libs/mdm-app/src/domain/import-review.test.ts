import type { ImportCounts } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { approvalTotals, approveBlock, diffFilterParam, diffQueryOf, fieldChanges, parseDiffFilter, pendingOf } from './import-review.ts';

const COUNTS: ImportCounts = { added: 3, changed: 4, removed: 1, successionProposed: 0, errors: 0, pendingDecisions: 2, applied: 0, failed: 0 };

describe('revisión de una importación de UN/LOCODE (US-CEX-026)', () => {
  it('cada tarjeta filtra la lista y vive en la dirección', () => {
    expect(diffQueryOf('decision', 'c2')).toMatchObject({ kind: null, requiresDecision: true, limit: 25, cursor: 'c2' });
    expect(diffQueryOf('Removed', null)).toMatchObject({ kind: 'Removed', requiresDecision: null });
    expect(parseDiffFilter(diffFilterParam('Changed'))).toBe('Changed');
    expect(parseDiffFilter('otra')).toBe('all');
  });

  it('no se aprueba con pendientes ni fuera de revisión; lo excluido se resta de lo aplicado', () => {
    expect(approveBlock({ status: 'ReadyForReview', counts: COUNTS })).toBe('pending');
    expect(approveBlock({ status: 'ReadyForReview', counts: { ...COUNTS, pendingDecisions: 0 } })).toBeNull();
    expect(approveBlock({ status: 'Applied', counts: { ...COUNTS, pendingDecisions: 0 } })).toBe('not_ready');
    expect(approvalTotals({ counts: COUNTS }, 2)).toEqual({ applied: 6, excluded: 2 });
  });

  it('solo muestra los campos que difieren, también en listas sin importar el orden', () => {
    expect(fieldChanges({ before: { officialName: 'Paita', functions: ['ROAD', 'SEAPORT'] }, after: { officialName: 'Paíta', functions: ['SEAPORT', 'ROAD'] } })).toEqual([{ field: 'officialName', before: 'Paita', after: 'Paíta' }]);
    expect(fieldChanges({ before: null, after: { officialName: 'Pisco' } })).toEqual([{ field: 'officialName', before: undefined, after: 'Pisco' }]);
  });

  it('las pendientes son las que piden decisión y no la tienen', () => {
    const base = { lineNumber: 1, kind: 'Changed' as const, targetPlaceId: null, schemeCode: null, codeValue: 'PEPAI', before: null, after: null, decidedBy: null, applyStatus: 'Pending' as const, applyError: null };
    const diffs = [
      { ...base, id: 'a', requiresDecision: true, decision: null },
      { ...base, id: 'b', requiresDecision: true, decision: 'Accept' as const },
      { ...base, id: 'c', requiresDecision: false, decision: null },
    ];
    expect(pendingOf(diffs).map((diff) => diff.id)).toEqual(['a']);
  });
});

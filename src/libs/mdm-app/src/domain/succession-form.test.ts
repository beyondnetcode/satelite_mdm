import { describe, expect, it } from 'vitest';
import { EMPTY_SUCCESSION, defaultRange, rangeIssue, toSuccessionRequest, validateSuccession, withType, type PickedPlace, type SuccessionDraft } from './succession-form.ts';

const place = (id: string): PickedPlace => ({ id, label: id, countryCode: 'PE', level: 3 });
const BASE: SuccessionDraft = { ...EMPTY_SUCCESSION, legalAct: ' Ley 1 ', effectiveOn: '2027-01-01' };
const roles = (draft: SuccessionDraft) => toSuccessionRequest(draft).participants.map(({ placeId, role, continues }) => [placeId, role, continues]);

describe('formulario de una sucesión', () => {
  it('una fusión pide dos lugares y cuál queda', () => {
    expect(validateSuccession(EMPTY_SUCCESSION)).toEqual({ places: true, keptId: true, legalAct: true, effectiveOn: true });
    const draft = { ...BASE, places: [place('a'), place('b')], keptId: 'b' };
    expect(validateSuccession(draft)).toEqual({});
    expect(roles(draft)).toEqual([['a', 'Predecessor', false], ['b', 'Predecessor', true]]);
    expect(toSuccessionRequest(draft)).toMatchObject({ legalAct: 'Ley 1', note: null });
  });

  it('una división queda en dos o más, contando el que sigue', () => {
    const draft: SuccessionDraft = { ...BASE, type: 'Split', places: [place('a')], results: [place('b')] };
    expect(validateSuccession(draft)).toEqual({});
    expect(validateSuccession({ ...draft, continues: false })).toEqual({ results: true });
    expect(roles(draft)).toEqual([['a', 'Predecessor', true], ['b', 'Successor', null]]);
  });

  it('en una creación los que ceden siguen y queda uno nuevo', () => {
    const draft: SuccessionDraft = { ...BASE, type: 'Creation', places: [place('a')], results: [place('n')], continues: false };
    expect(validateSuccession({ ...draft, results: [] })).toEqual({ results: true });
    expect(roles(draft)).toEqual([['a', 'Predecessor', true], ['n', 'Successor', null]]);
  });

  it.each([
    [{ type: 'Rename', newName: ' Nuevo ' }, { newOfficialName: 'Nuevo', newCode: null, newParentId: null }],
    [{ type: 'Recoding', schemeCode: 'X', codeValue: ' ab1 ' }, { newOfficialName: null, newCode: { schemeCode: 'X', value: 'AB1' }, newParentId: null }],
    [{ type: 'Reassignment', newParent: place('p') }, { newOfficialName: null, newCode: null, newParentId: 'p' }],
  ] as const)('%o cambia solo su dato', (change, expected) => {
    const draft: SuccessionDraft = { ...BASE, places: [place('a')], ...change };
    expect(validateSuccession(draft)).toEqual({});
    expect(toSuccessionRequest(draft).participants).toEqual([{ placeId: 'a', role: 'Subject', continues: null, ...expected }]);
    expect(Object.keys(validateSuccession(withType(draft, draft.type)))).toContain('places');
  });
});

describe('filtro de sucesiones', () => {
  it('las propuestas van sin fechas y las demás con hasta 31 días', () => {
    expect(rangeIssue({ status: 'Proposed', from: '', to: '' })).toBeNull();
    expect(rangeIssue({ status: 'Applied', from: '', to: '2026-12-26' })).toBe('incomplete');
    expect(rangeIssue({ status: 'Applied', from: '2026-12-27', to: '2026-12-26' })).toBe('reversed');
    expect(rangeIssue({ status: 'Applied', from: '2026-11-01', to: '2026-12-26' })).toBe('too_long');
    expect(rangeIssue({ status: 'Applied', ...defaultRange('2026-12-26') })).toBeNull();
  });
});

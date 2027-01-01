import { SUCCESSION_MAX_RANGE_DAYS, type ParticipantInput, type ProposeSuccessionRequest, type Succession, type SuccessionStatus, type SuccessionType } from '@mdm/contracts';

/*
 * Reglas del formulario de una sucesión (SU-02, API-MDM-003 0.20.0; D-079): puras, sin React. Devuelven el tipo del problema y la pantalla
 * pone el texto; el servidor decide lo que depende de los lugares (dependientes, otra sucesión abierta, código repetido).
 */

export const LEGAL_ACT_MAX = 300;
export const SUCCESSION_NOTE_MAX = 500;
export const SUCCESSION_CODE_MAX = 20;

/** Lugar elegido en el formulario, con lo que hace falta para acotar los siguientes. */
export interface PickedPlace {
  readonly id: string;
  /** Con sus lugares superiores: «Ate › Lima › Lima › Perú». */
  readonly label: string;
  readonly countryCode: string;
  readonly level: number | null;
}

export interface SuccessionDraft {
  readonly type: SuccessionType;
  readonly legalAct: string;
  readonly effectiveOn: string;
  readonly note: string;
  /** Los que cambian: los que se unen, el que se divide, los que ceden territorio o el único que cambia de dato. */
  readonly places: readonly PickedPlace[];
  /** Los que quedan, en una división o una creación: ya deben existir. */
  readonly results: readonly PickedPlace[];
  /** El que se queda con el territorio, en una fusión. */
  readonly keptId: string;
  /** ¿Sigue existiendo el que se divide? */
  readonly continues: boolean;
  readonly newName: string;
  readonly schemeCode: string;
  readonly codeValue: string;
  readonly newParent: PickedPlace | null;
}

export const EMPTY_SUCCESSION: SuccessionDraft = {
  type: 'Merge',
  legalAct: '',
  effectiveOn: '',
  note: '',
  places: [],
  results: [],
  keptId: '',
  continues: true,
  newName: '',
  schemeCode: '',
  codeValue: '',
  newParent: null,
};

export type SuccessionField = 'places' | 'keptId' | 'results' | 'newName' | 'schemeCode' | 'codeValue' | 'newParent' | 'legalAct' | 'effectiveOn';
export type SuccessionIssues = Partial<Record<SuccessionField, true>>;

/** Los tipos que cambian un dato de un solo lugar y no tocan ninguna dirección. */
export function isSingleChange(type: SuccessionType): boolean {
  return type === 'Rename' || type === 'Recoding' || type === 'Reassignment';
}

/** ¿Se eligen aparte los lugares que quedan? */
export function hasResults(type: SuccessionType): boolean {
  return type === 'Split' || type === 'Creation';
}

/** Cuántos lugares que cambian admite el tipo. */
export function isSinglePlace(type: SuccessionType): boolean {
  return isSingleChange(type) || type === 'Split';
}

/** Cambiar de tipo conserva la norma, la fecha y la nota; los lugares se eligen de nuevo, porque su papel es otro. */
export function withType(draft: SuccessionDraft, type: SuccessionType): SuccessionDraft {
  return { ...EMPTY_SUCCESSION, type, legalAct: draft.legalAct, effectiveOn: draft.effectiveOn, note: draft.note };
}

function hasEnoughResults(draft: SuccessionDraft): boolean {
  if (draft.type === 'Creation') return draft.results.length === 1;
  return draft.type !== 'Split' || draft.results.length + (draft.continues ? 1 : 0) >= 2;
}

function territoryIssues(draft: SuccessionDraft): SuccessionIssues {
  return {
    ...(draft.places.length >= (draft.type === 'Merge' ? 2 : 1) ? {} : { places: true }),
    ...(draft.type !== 'Merge' || draft.places.some((place) => place.id === draft.keptId) ? {} : { keptId: true }),
    ...(hasEnoughResults(draft) ? {} : { results: true }),
  };
}

/** El dato que cambia, según el tipo. */
function changeIssues({ type, newName, schemeCode, codeValue, newParent }: SuccessionDraft): SuccessionIssues {
  if (type === 'Rename') return newName.trim() === '' || newName.trim().length > 200 ? { newName: true } : {};
  if (type === 'Reassignment') return newParent === null ? { newParent: true } : {};
  return { ...(schemeCode === '' ? { schemeCode: true } : {}), ...(codeValue.trim() === '' ? { codeValue: true } : {}) };
}

function subjectIssues(draft: SuccessionDraft): SuccessionIssues {
  return { ...(draft.places.length === 1 ? {} : { places: true }), ...changeIssues(draft) };
}

export function validateSuccession(draft: SuccessionDraft): SuccessionIssues {
  return {
    ...(isSingleChange(draft.type) ? subjectIssues(draft) : territoryIssues(draft)),
    ...(draft.legalAct.trim() === '' ? { legalAct: true } : {}),
    ...(draft.effectiveOn === '' ? { effectiveOn: true } : {}),
  };
}

const NO_CHANGES = { continues: null, newParentId: null, newCode: null, newOfficialName: null } as const;

function participantsOf(draft: SuccessionDraft): readonly ParticipantInput[] {
  if (isSingleChange(draft.type)) {
    return draft.places.map((place) => ({
      ...NO_CHANGES,
      placeId: place.id,
      role: 'Subject',
      newOfficialName: draft.type === 'Rename' ? draft.newName.trim() : null,
      newCode: draft.type === 'Recoding' ? { schemeCode: draft.schemeCode, value: draft.codeValue.trim().toUpperCase() } : null,
      newParentId: draft.type === 'Reassignment' ? (draft.newParent?.id ?? null) : null,
    }));
  }
  const stays = (place: PickedPlace): boolean => {
    if (draft.type === 'Merge') return place.id === draft.keptId;
    return draft.type === 'Creation' || draft.continues;
  };
  return [
    ...draft.places.map((place): ParticipantInput => ({ ...NO_CHANGES, placeId: place.id, role: 'Predecessor', continues: stays(place) })),
    ...draft.results.map((place): ParticipantInput => ({ ...NO_CHANGES, placeId: place.id, role: 'Successor' })),
  ];
}

export function toSuccessionRequest(draft: SuccessionDraft): ProposeSuccessionRequest {
  const note = draft.note.trim();
  return { type: draft.type, legalAct: draft.legalAct.trim(), effectiveOn: draft.effectiveOn, participants: participantsOf(draft), note: note === '' ? null : note };
}

// --- Filtro de la lista (SU-01) ---

export interface SuccessionFilter {
  readonly status: SuccessionStatus;
  readonly from: string;
  readonly to: string;
}

export type RangeIssue = 'incomplete' | 'reversed' | 'too_long';

/** Las propuestas se piden sin fechas; las demás, con un rango de hasta 31 días. */
export function rangeIssue({ status, from, to }: SuccessionFilter): RangeIssue | null {
  if (status === 'Proposed') return null;
  if (from === '' || to === '') return 'incomplete';
  if (to < from) return 'reversed';
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 > SUCCESSION_MAX_RANGE_DAYS ? 'too_long' : null;
}

/** Los últimos 31 días hasta hoy. */
export function defaultRange(today: string): Pick<SuccessionFilter, 'from' | 'to'> {
  return { from: new Date(Date.parse(today) - SUCCESSION_MAX_RANGE_DAYS * 86_400_000).toISOString().slice(0, 10), to: today };
}

/**
 * Aprobada, con la fecha ya cumplida y sin fallos: está por aplicarse. `today` es el día de Lima, con el que `mdm-api` las aplica (D-099):
 * con el de UTC, una de mañana parecería en curso desde las 19:00.
 */
export function isSuccessionApplying(item: Succession | undefined, today: string): boolean {
  return item?.status === 'Approved' && item.effectiveOn <= today && item.participants.every((participant) => participant.failedAt === null);
}

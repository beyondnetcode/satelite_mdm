import {
  BUSINESS_UNIT_OBSERVATIONS_MAX,
  BUSINESS_UNIT_SYSTEMS_MAX,
  isAssignableToBusinessUnit,
  isTerminalPartyStatus,
  type AssignBusinessUnitRequest,
  type BusinessUnit,
  type ChangeBusinessUnitAssignmentRequest,
  type ExternalSystem,
  type Party,
  type PartyBusinessUnit,
  type PartyRole,
  type PartyRoleType,
} from '@mdm/contracts';
import { isCivilDate, laterDate, earlierDate, previousDay, validitiesOverlap } from './field-rules.ts';

/*
 * Unidades de negocio de una empresa del grupo en la ficha (PROP-MDM-006 §9, DA-11): cuándo se ve la pestaña, qué se ofrece y
 * las reglas del formulario D-MDM-20 y D-MDM-21, que repiten las de la API para avisar antes (§4.1). La API decide.
 */

// --- Rol habilitante y estado de la pestaña (DA-11) ---

/** Tipos de rol que admiten unidades (C-02 `allowsBusinessUnits`): dato del catálogo, nunca un código escrito aquí. */
export function enablingRoleTypeCodes(types: readonly PartyRoleType[]): ReadonlySet<string> {
  return new Set(types.filter((type) => type.allowsBusinessUnits).map((type) => type.code));
}

/** El rol habilitante NO TERMINADO de la Party (activo o suspendido, sin vencer): a lo sumo uno vivo por `INV-PTY-05`. */
export function liveEnablingRole(party: Pick<Party, 'roles'>, enabling: ReadonlySet<string>, today: string): PartyRole | null {
  const live = party.roles.filter((role) => enabling.has(role.roleTypeCode) && role.status !== 'Terminated' && (role.validTo === null || role.validTo >= today));
  return live.toSorted((a, b) => b.validFrom.localeCompare(a.validFrom))[0] ?? null;
}

/**
 * Estado de la pestaña «Unidades de negocio» (DA-11): con el rol habilitante no terminado se ve (editable, o con aviso si el
 * rol está suspendido); sin él pero con asignaciones, en solo lectura como historia; sin nada, no existe.
 */
export type BusinessUnitTab =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'open'; readonly role: PartyRole }
  | { readonly kind: 'history' };

export function businessUnitTab(party: Pick<Party, 'roles' | 'businessUnits'>, enabling: ReadonlySet<string>, today: string): BusinessUnitTab {
  const role = liveEnablingRole(party, enabling, today);
  if (role !== null) return { kind: 'open', role };
  return party.businessUnits.length > 0 ? { kind: 'history' } : { kind: 'hidden' };
}

/** Por qué no se puede asignar ahora; la API respondería `409` (`party.not_active` o `party_business_unit.role_required`). */
export type AssignBlock = 'party_suspended' | 'role_suspended' | 'role_not_current';

/**
 * «Asignar unidad de negocio» (BU-UC-02): solo con la Party `Active` y el rol habilitante vigente hoy. Con la Party
 * archivada o fusionada, o sin permiso, no se ofrece (`hidden`); bloqueada, se explica (UX-MDM-001 §5.4).
 */
export type AssignAvailability = { readonly kind: 'hidden' } | { readonly kind: 'available'; readonly role: PartyRole } | { readonly kind: 'blocked'; readonly reason: AssignBlock };

export function assignAvailability(party: Pick<Party, 'status' | 'roles' | 'businessUnits'>, tab: BusinessUnitTab, canAssign: boolean): AssignAvailability {
  if (!canAssign || tab.kind !== 'open' || isTerminalPartyStatus(party.status)) return { kind: 'hidden' };
  if (party.status !== 'Active') return { kind: 'blocked', reason: 'party_suspended' };
  if (tab.role.status === 'Suspended') return { kind: 'blocked', reason: 'role_suspended' };
  return tab.role.isCurrent ? { kind: 'available', role: tab.role } : { kind: 'blocked', reason: 'role_not_current' };
}

/** Acciones por fila (BU-UC-03 y BU-UC-04): sobre una asignación no terminada, también con la Party o el rol suspendidos. */
export function canChangeAssignment(party: Pick<Party, 'status'>, assignment: Pick<PartyBusinessUnit, 'status'>, canAssign: boolean): boolean {
  return canAssign && !isTerminalPartyStatus(party.status) && assignment.status === 'Active';
}

/** Asignaciones no terminadas del rol: las que terminaría en cascada P-15 (BU-UC-09, D-MDM-10). */
export function assignmentsEndedWithRole(party: Pick<Party, 'businessUnits'>, roleId: string): readonly PartyBusinessUnit[] {
  return party.businessUnits.filter((unit) => unit.partyRoleId === roleId && unit.status === 'Active');
}

/**
 * BU-UC-10: tras renovar el rol (rol nuevo por P-12), las unidades del rol anterior terminadas con él o vencidas se ofrecen
 * para volver a asignarlas. Una por unidad, la más reciente, si la unidad no tiene ya otra asignación no terminada.
 */
export function reassignableUnits(party: Pick<Party, 'businessUnits'>, currentRoleId: string): readonly PartyBusinessUnit[] {
  const previous = party.businessUnits.filter((unit) => unit.partyRoleId !== currentRoleId && (unit.status === 'Ended' || unit.displayStatus === 'Expired'));
  const busy = new Set(party.businessUnits.filter((unit) => unit.partyRoleId === currentRoleId && unit.status === 'Active').map((unit) => unit.businessUnitCode));
  const latest = new Map<string, PartyBusinessUnit>();
  for (const unit of previous.toSorted((a, b) => a.validFrom.localeCompare(b.validFrom))) if (!busy.has(unit.businessUnitCode)) latest.set(unit.businessUnitCode, unit);
  return [...latest.values()];
}

// --- Formulario D-MDM-20 y D-MDM-21 ---

/** Un sistema elegido con su instancia opcional (`''` sin instancia, DA-05). */
export interface SystemChoice {
  readonly systemCode: string;
  readonly systemInstanceCode: string;
}

export interface AssignmentDraft {
  readonly businessUnitCode: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly observations: string;
  readonly systems: readonly SystemChoice[];
  /** Solo al editar: el día de las altas y bajas de sistemas (`addedOn` y `removedOn` de BU-04). */
  readonly changeDate: string;
}

export const ASSIGNMENT_FIELDS = ['businessUnitCode', 'validFrom', 'validTo', 'systems', 'changeDate', 'observations'] as const;
export type AssignmentField = (typeof ASSIGNMENT_FIELDS)[number];

export type AssignmentIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'date_invalid' }
  | { readonly kind: 'too_long' }
  /** «Hasta» antes de «Desde». */
  | { readonly kind: 'before_from' }
  /** Fuera de la vigencia del rol habilitante (`party_business_unit.validity_outside_role`). */
  | { readonly kind: 'outside_role'; readonly from: string; readonly to: string | null }
  /** El rol tiene «hasta»: la asignación también (INV-PTY-29). */
  | { readonly kind: 'required_by_role'; readonly to: string }
  /** Se cruza con otra asignación de la unidad (`party_business_unit.overlap`). */
  | { readonly kind: 'overlap'; readonly validFrom: string; readonly validTo: string | null }
  /** Más de 20 sistemas (DA-17). */
  | { readonly kind: 'too_many' }
  /** La fecha de los cambios de sistemas cae fuera de la vigencia (`system_date_outside_assignment`). */
  | { readonly kind: 'outside_assignment' };

export type AssignmentIssues = Partial<Record<AssignmentField, AssignmentIssue>>;

/** Lo que el formulario necesita del contexto: el rol habilitante, las demás asignaciones y, al editar, la asignación. */
export interface AssignmentRules {
  readonly role: Pick<PartyRole, 'validFrom' | 'validTo'>;
  readonly others: readonly PartyBusinessUnit[];
  /** `null` en el alta. */
  readonly editing: PartyBusinessUnit | null;
}

/** «Desde» por defecto: hoy, no antes del «desde» del rol. «Hasta»: el del rol si lo tiene (§9.2). */
export function emptyAssignmentDraft(role: Pick<PartyRole, 'validFrom' | 'validTo'>, today: string): AssignmentDraft {
  return { businessUnitCode: '', validFrom: laterDate(today, role.validFrom), validTo: role.validTo ?? '', observations: '', systems: [], changeDate: today };
}

/** Sistemas en uso de una asignación, con su instancia. */
export function inUseChoices(assignment: PartyBusinessUnit): readonly SystemChoice[] {
  return assignment.systems.filter((system) => system.status === 'InUse').map((system) => ({ systemCode: system.systemCode, systemInstanceCode: system.systemInstanceCode ?? '' }));
}

/** Día de los cambios de sistemas por omisión: hoy, dentro de la vigencia de la asignación. */
export function defaultChangeDate(assignment: Pick<PartyBusinessUnit, 'validFrom' | 'validTo'>, today: string): string {
  const notBefore = laterDate(today, assignment.validFrom);
  return assignment.validTo === null ? notBefore : earlierDate(notBefore, laterDate(assignment.validTo, assignment.validFrom));
}

export function draftFromAssignment(assignment: PartyBusinessUnit, today: string): AssignmentDraft {
  return {
    businessUnitCode: assignment.businessUnitCode,
    validFrom: assignment.validFrom,
    validTo: assignment.validTo ?? '',
    observations: assignment.observations ?? '',
    systems: inUseChoices(assignment),
    changeDate: defaultChangeDate(assignment, today),
  };
}

/** BU-UC-10: el borrador para volver a asignar una unidad del rol anterior, con sus sistemas precargados. */
export function reassignmentDraft(previous: PartyBusinessUnit, role: Pick<PartyRole, 'validFrom' | 'validTo'>, today: string): AssignmentDraft {
  const last = previous.systems.filter((system) => previous.validTo === null || system.removedOn === null || system.removedOn > previous.validTo);
  return {
    ...emptyAssignmentDraft(role, today),
    businessUnitCode: previous.businessUnitCode,
    systems: last.map((system) => ({ systemCode: system.systemCode, systemInstanceCode: system.systemInstanceCode ?? '' })),
  };
}

export function isAssignmentDraftDirty(initial: AssignmentDraft, draft: AssignmentDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(draft);
}

/** La asignación cargada de la misma unidad con la que se cruzaría (`INV-PTY-28`; mismo «desde» también choca). */
export function overlappingAssignment(
  others: readonly PartyBusinessUnit[],
  candidate: { readonly id: string | null; readonly businessUnitCode: string; readonly validFrom: string; readonly validTo: string | null },
): PartyBusinessUnit | undefined {
  return others.find((other) => {
    if (other.id === candidate.id || other.businessUnitCode !== candidate.businessUnitCode) return false;
    if (other.validFrom === candidate.validFrom) return true;
    // Anulada antes de empezar (`validTo = validFrom − 1`): no ocupa ningún día.
    if (other.validTo !== null && other.validTo < other.validFrom) return false;
    return validitiesOverlap(candidate, other);
  });
}

function checkValidFrom(draft: AssignmentDraft, rules: AssignmentRules): AssignmentIssue | undefined {
  if (rules.editing !== null) return undefined;
  if (draft.validFrom === '') return { kind: 'required' };
  if (!isCivilDate(draft.validFrom)) return { kind: 'date_invalid' };
  return draft.validFrom < rules.role.validFrom ? { kind: 'outside_role', from: rules.role.validFrom, to: rules.role.validTo } : undefined;
}

function checkValidTo(draft: AssignmentDraft, rules: AssignmentRules): AssignmentIssue | undefined {
  if (draft.validTo === '') return rules.role.validTo === null ? undefined : { kind: 'required_by_role', to: rules.role.validTo };
  if (!isCivilDate(draft.validTo)) return { kind: 'date_invalid' };
  if (isCivilDate(draft.validFrom) && draft.validTo < draft.validFrom) return { kind: 'before_from' };
  return rules.role.validTo !== null && draft.validTo > rules.role.validTo ? { kind: 'outside_role', from: rules.role.validFrom, to: rules.role.validTo } : undefined;
}

function checkUnit(draft: AssignmentDraft, rules: AssignmentRules): AssignmentIssue | undefined {
  if (draft.businessUnitCode === '') return { kind: 'required' };
  if (!isCivilDate(draft.validFrom) || (draft.validTo !== '' && !isCivilDate(draft.validTo))) return undefined;
  const clash = overlappingAssignment(rules.others, {
    id: rules.editing?.id ?? null,
    businessUnitCode: draft.businessUnitCode,
    validFrom: draft.validFrom,
    validTo: draft.validTo === '' ? null : draft.validTo,
  });
  return clash === undefined ? undefined : { kind: 'overlap', validFrom: clash.validFrom, validTo: clash.validTo };
}

/** Al editar, la fecha de los cambios va dentro de la vigencia (las bajas admiten hasta el día siguiente al «hasta»). */
function checkChangeDate(draft: AssignmentDraft, rules: AssignmentRules): AssignmentIssue | undefined {
  if (rules.editing === null) return undefined;
  if (draft.changeDate === '') return { kind: 'required' };
  if (!isCivilDate(draft.changeDate)) return { kind: 'date_invalid' };
  const until = draft.validTo === '' ? null : draft.validTo;
  return draft.changeDate < draft.validFrom || (until !== null && previousDay(draft.changeDate) > until) ? { kind: 'outside_assignment' } : undefined;
}

/** Orden del formulario: el del resumen de errores. */
export function validateAssignmentDraft(draft: AssignmentDraft, rules: AssignmentRules): AssignmentIssues {
  const issues: Record<AssignmentField, AssignmentIssue | undefined> = {
    businessUnitCode: checkUnit(draft, rules),
    validFrom: checkValidFrom(draft, rules),
    validTo: checkValidTo(draft, rules),
    systems: draft.systems.length > BUSINESS_UNIT_SYSTEMS_MAX ? { kind: 'too_many' } : undefined,
    changeDate: checkChangeDate(draft, rules),
    observations: draft.observations.trim().length > BUSINESS_UNIT_OBSERVATIONS_MAX ? { kind: 'too_long' } : undefined,
  };
  return Object.fromEntries(Object.entries(issues).filter(([, issue]) => issue !== undefined));
}

const blankAsNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

/** Cuerpo de BU-03. `addedOn` omitido: el servidor usa el mayor entre hoy y el «desde». */
export function toAssignRequest(draft: AssignmentDraft): AssignBusinessUnitRequest {
  return {
    businessUnitCode: draft.businessUnitCode,
    validFrom: draft.validFrom,
    validTo: blankAsNull(draft.validTo),
    observations: blankAsNull(draft.observations),
    systems: draft.systems.map((system) => ({ systemCode: system.systemCode, systemInstanceCode: blankAsNull(system.systemInstanceCode), addedOn: null })),
  };
}

/** Cuerpo de BU-04: la lista entera de sistemas en uso; la fecha de los cambios va como `addedOn` de los nuevos y `removedOn`. */
export function toChangeRequest(draft: AssignmentDraft): ChangeBusinessUnitAssignmentRequest {
  return {
    validTo: blankAsNull(draft.validTo),
    observations: blankAsNull(draft.observations),
    systems: draft.systems.map((system) => ({ systemCode: system.systemCode, systemInstanceCode: blankAsNull(system.systemInstanceCode), addedOn: draft.changeDate })),
    removedOn: draft.changeDate,
  };
}

// --- Opciones de los selectores ---

/** Unidades que se ofrecen al asignar: activas y sin una asignación cargada que se cruce con las fechas del borrador. */
export function assignableUnits(units: readonly BusinessUnit[], rules: Pick<AssignmentRules, 'others'>, span: { readonly validFrom: string; readonly validTo: string | null }): readonly BusinessUnit[] {
  return units.filter((unit) => unit.isActive && overlappingAssignment(rules.others, { id: null, businessUnitCode: unit.code, ...span }) === undefined);
}

/**
 * Sistemas que se ofrecen (INV-PTY-31): activos de la suite y del grupo, primero los de la suite. Al editar se conservan los
 * que ya están en uso aunque hayan quedado inactivos o pasado a clientes (§3.8), para que el aviso los nombre.
 */
export function assignableSystems(systems: readonly ExternalSystem[], keep: readonly string[] = []): readonly ExternalSystem[] {
  const order = (system: ExternalSystem) => (system.origin === 'INTERNAL' ? 0 : 1);
  return systems.filter((system) => isAssignableToBusinessUnit(system) || keep.includes(system.code)).toSorted((a, b) => order(a) - order(b) || a.code.localeCompare(b.code));
}

/** Instancias que se ofrecen de un sistema: las activas (y la elegida, aunque se haya desactivado). */
export function assignableInstances(system: ExternalSystem, current: string): ReadonlyArray<{ readonly code: string; readonly name: string }> {
  return system.instances.filter((instance) => instance.isActive || instance.code === current);
}

/** ¿Un sistema en uso dejó de poder asignarse (inactivo o de clientes)? Se conserva con aviso. */
export function isKeptWithWarning(system: Pick<ExternalSystem, 'isActive' | 'origin'> | undefined): boolean {
  return system === undefined || !isAssignableToBusinessUnit(system);
}

// --- Terminar (D-MDM-22) ---

/** «Termina el» por omisión: el menor entre hoy y su «hasta», sin bajar de «desde» − 1 (una programada queda anulada). */
export function defaultEndDate(assignment: Pick<PartyBusinessUnit, 'validFrom' | 'validTo'>, today: string): string {
  const until = assignment.validTo === null ? today : earlierDate(today, assignment.validTo);
  return laterDate(previousDay(assignment.validFrom), until);
}

/** «Termina el»: fecha válida entre «desde» − 1 y su «hasta» actual (BU-05). */
export function checkEndDate(value: string, assignment: Pick<PartyBusinessUnit, 'validFrom' | 'validTo'>): AssignmentIssue | null {
  if (value === '') return { kind: 'required' };
  if (!isCivilDate(value)) return { kind: 'date_invalid' };
  const from = previousDay(assignment.validFrom);
  return value < from || (assignment.validTo !== null && value > assignment.validTo) ? { kind: 'outside_assignment' } : null;
}

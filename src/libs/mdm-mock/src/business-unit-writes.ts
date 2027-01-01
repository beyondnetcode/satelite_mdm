import {
  BUSINESS_UNIT_DESCRIPTION_MAX,
  BUSINESS_UNIT_NAME_MAX,
  BUSINESS_UNIT_OBSERVATIONS_MAX,
  BUSINESS_UNIT_STATUS_FILTERS,
  BUSINESS_UNIT_SYSTEMS_MAX,
  deriveDisplayStatus,
  isSystemInUseOn,
  isValidBusinessUnitCode,
  isWithinValidity,
  matchesBusinessUnitStatusFilter,
  normalizeBusinessUnitCode,
  DEFAULT_SYSTEM_ORIGIN,
  type AssignBusinessUnitRequest,
  type BusinessUnit,
  type BusinessUnitAssignment,
  type BusinessUnitAssignmentPage,
  type BusinessUnitAssignmentQuery,
  type BusinessUnitCreatedResponse,
  type BusinessUnitFilter,
  type BusinessUnitInput,
  type BusinessUnitStatusFilter,
  type BusinessUnitSystemInput,
  type ChangeBusinessUnitAssignmentRequest,
  type CreateBusinessUnitRequest,
  type CreatedResponse,
  type EndBusinessUnitAssignmentRequest,
  type PartyBusinessUnit,
  type PartyBusinessUnitQuery,
  type PartyBusinessUnitSystem,
  type WriteResult,
} from '@mdm/contracts';
import { addDays, isWithin } from './clock.ts';
import { assertActive, checkReason, findParty, found, optionalDate, optionalText, requireDate, requireOrderedValidity, requireText, writeParty, type MockContext, type PartyPart } from './context.ts';
import { cursorPage } from './cursor-page.ts';
import { conflict, filterRequired, invalid, preconditionFailed, unprocessable } from './errors.ts';
import { hasText } from './listing-rules.ts';
import type { BusinessUnitRecord, MdmMockStore, PartyBusinessUnitRecord, PartyBusinessUnitSystemRecord, PartyRecord, RoleRecord } from './store.ts';

/*
 * Unidades de negocio de las empresas del grupo (PROP-MDM-006 0.3.0 §4 y §5, `organizacion_arch#ADR-0295`). La asignación y sus
 * sistemas son hijas DENTRO del agregado Party (DA-02): toda escritura pasa por `writeParty` (If-Match y versión de la
 * Party). Orden de evaluación del contrato (§2.2): `400` → `404` → `412` → `422` → `409`. Invariantes `INV-PTY-27` a
 * `INV-PTY-33` (§3.7). Los `validation.*` de campo llegan dentro de `400` `validation.failed`, como el resto del contrato.
 */

// --- Fechas ---

const later = (a: string, b: string): string => (a >= b ? a : b);
const earlier = (a: string, b: string): string => (a <= b ? a : b);

// --- Rol habilitante (§3.6, `INV-PTY-27`) ---

function enablingTypes(store: MdmMockStore): ReadonlySet<string> {
  return new Set([...store.roleTypes.values()].filter((type) => type.allowsBusinessUnits).map((type) => type.code));
}

/** El rol habilitante VIGENTE HOY (`Active` y dentro de su vigencia): a lo sumo uno, por `INV-PTY-05` y la bandera única. */
export function currentEnablingRole(store: MdmMockStore, party: PartyRecord, today: string): RoleRecord | undefined {
  const types = enablingTypes(store);
  return party.roles.find((role) => types.has(role.roleTypeCode) && role.status === 'Active' && isWithin(role.validFrom, role.validTo, today));
}

/** ¿Es el rol de un tipo que admite unidades? Lo usa la cascada de P-15 (`INV-PTY-30`). */
export function isEnablingRole(store: MdmMockStore, role: RoleRecord): boolean {
  return store.roleTypes.get(role.roleTypeCode)?.allowsBusinessUnits === true;
}

// --- Lectura (§3.9 y §5.2) ---

/** Nombre, procedencia y actividad del sistema según el catálogo de hoy (lo que falte cae a un valor que falla cerrado). */
function catalogSystem(store: MdmMockStore, record: PartyBusinessUnitSystemRecord) {
  const system = store.externalSystems.get(record.systemCode);
  if (system === undefined) return { systemName: record.systemCode, systemOrigin: DEFAULT_SYSTEM_ORIGIN, systemIsActive: false, systemInstanceName: null };
  const instance = system.instances.find((item) => item.code === record.systemInstanceCode);
  return { systemName: system.name, systemOrigin: system.origin, systemIsActive: system.isActive, systemInstanceName: instance?.name ?? null };
}

function systemView(store: MdmMockStore, record: PartyBusinessUnitSystemRecord, asOf: string): PartyBusinessUnitSystem {
  return {
    id: record.id,
    systemCode: record.systemCode,
    ...catalogSystem(store, record),
    systemInstanceCode: record.systemInstanceCode,
    status: record.status,
    addedOn: record.addedOn,
    removedOn: record.removedOn,
    inUseOnAsOf: isSystemInUseOn(record, asOf),
  };
}

/** Orden de los sistemas en la lectura: en uso primero, por código y por fecha de alta. */
function bySystemOrder(a: PartyBusinessUnitSystemRecord, b: PartyBusinessUnitSystemRecord): number {
  return Number(a.status === 'Removed') - Number(b.status === 'Removed') || a.systemCode.localeCompare(b.systemCode) || a.addedOn.localeCompare(b.addedOn) || a.id.localeCompare(b.id);
}

export interface ViewOptions {
  readonly asOf: string;
  readonly today: string;
  /** Con `asOf` explícito, BU-01 y BU-06 devuelven solo los sistemas en uso ese día (§3.9). */
  readonly onlySystemsInUse: boolean;
}

/**
 * `isEffective` (§3.9): `isCurrent` ∧ el rol habilitante cubre `asOf` por su intervalo ∧, solo con `asOf` hoy, la Party y el
 * rol `Active`. Con otra fecha, `effectiveness: intervals-only` (sin historia del estado, R-06).
 */
function effectiveness(party: PartyRecord, record: PartyBusinessUnitRecord, options: ViewOptions) {
  const role = party.roles.find((item) => item.roleId === record.partyRoleId);
  const isCurrent = isWithinValidity(record, options.asOf);
  const full = options.asOf === options.today;
  const covered = role !== undefined && isWithin(role.validFrom, role.validTo, options.asOf);
  const live = !full || (party.status === 'Active' && role?.status === 'Active');
  return { isCurrent, isEffective: isCurrent && covered && live, effectiveness: full ? ('full' as const) : ('intervals-only' as const) };
}

export function toPartyBusinessUnit(store: MdmMockStore, party: PartyRecord, record: PartyBusinessUnitRecord, options: ViewOptions): PartyBusinessUnit {
  const unit = store.businessUnits.get(record.businessUnitCode);
  const systems = record.systems.filter((system) => !options.onlySystemsInUse || isSystemInUseOn(system, options.asOf)).toSorted(bySystemOrder);
  return {
    id: record.id,
    partyId: record.partyId,
    partyVersion: party.version,
    partyRoleId: record.partyRoleId,
    businessUnitCode: record.businessUnitCode,
    businessUnitName: unit?.name ?? record.businessUnitCode,
    businessUnitIsActive: unit?.isActive ?? false,
    status: record.status,
    displayStatus: deriveDisplayStatus(record, options.asOf),
    validFrom: record.validFrom,
    validTo: record.validTo,
    asOf: options.asOf,
    ...effectiveness(party, record, options),
    observations: record.observations,
    systems: systems.map((system) => systemView(store, system, options.asOf)),
    endedAt: record.endedAt,
    endedBy: record.endedBy,
    createdAt: record.createdAt,
    createdBy: record.createdBy,
    updatedAt: record.updatedAt,
    updatedBy: record.updatedBy,
  };
}

function assignmentsOf(store: MdmMockStore, partyId: string): PartyBusinessUnitRecord[] {
  return [...store.businessUnitAssignments.values()].filter((record) => record.partyId === partyId);
}

/** Orden de BU-01 y de la ficha: por unidad, por «desde» y por id. */
function byAssignmentOrder(a: PartyBusinessUnitRecord, b: PartyBusinessUnitRecord): number {
  return a.businessUnitCode.localeCompare(b.businessUnitCode) || a.validFrom.localeCompare(b.validFrom) || a.id.localeCompare(b.id);
}

/** `businessUnits[]` de la ficha (P-03): todas, evaluadas hoy, con todos sus sistemas. */
export function partyBusinessUnits(store: MdmMockStore, party: PartyRecord, today: string): readonly PartyBusinessUnit[] {
  return assignmentsOf(store, party.id)
    .toSorted(byAssignmentOrder)
    .map((record) => toPartyBusinessUnit(store, party, record, { asOf: today, today, onlySystemsInUse: false }));
}

function statusFilterOf(value: BusinessUnitStatusFilter | null): BusinessUnitStatusFilter {
  if (value === null) return 'all';
  return BUSINESS_UNIT_STATUS_FILTERS.find((item) => item === value) ?? invalid('status', 'validation.status_invalid');
}

function asOfOf(value: string | null, today: string): string {
  return value === null ? today : requireDate('asOf', value, today);
}

/** BU-01: `400` de forma antes que el `404` de la Party. */
export function listPartyBusinessUnits(context: MockContext, partyId: string, query: PartyBusinessUnitQuery): readonly PartyBusinessUnit[] {
  const today = context.clock.today();
  const status = statusFilterOf(query.status);
  const asOf = asOfOf(query.asOf, today);
  const party = findParty(context, partyId);
  const options = { asOf, today, onlySystemsInUse: query.asOf !== null };
  return assignmentsOf(context.store, party.id)
    .toSorted(byAssignmentOrder)
    .map((record) => toPartyBusinessUnit(context.store, party, record, options))
    .filter((item) => matchesBusinessUnitStatusFilter(item.displayStatus, status));
}

/** La asignación de la ruta, de la Party de la ruta, o `404` `common.not_found` (`party_business_unit.not_found` interno). */
function assignmentOf(context: MockContext, party: PartyRecord, assignmentId: string): PartyBusinessUnitRecord {
  const record = context.store.businessUnitAssignments.get(assignmentId);
  return found(record?.partyId === party.id ? record : undefined);
}

/** BU-02: hoy, con todos sus sistemas. */
export function getPartyBusinessUnit(context: MockContext, part: PartyPart): PartyBusinessUnit {
  const party = findParty(context, part.partyId);
  const today = context.clock.today();
  return toPartyBusinessUnit(context.store, party, assignmentOf(context, party, part.id), { asOf: today, today, onlySystemsInUse: false });
}

/**
 * P-01 `businessUnitCode` (§5.1): ¿tiene la Party una asignación EFECTIVA en `day` de alguna de esas unidades? Con `day`
 * distinto de hoy, solo por intervalos, como BU-06.
 */
export function hasEffectiveBusinessUnit(store: MdmMockStore, party: PartyRecord, filter: { readonly codes: readonly string[]; readonly day: string; readonly today: string }): boolean {
  const options = { asOf: filter.day, today: filter.today, onlySystemsInUse: false };
  return assignmentsOf(store, party.id).some((record) => filter.codes.includes(record.businessUnitCode) && effectiveness(party, record, options).isEffective);
}

// --- BU-06 ---

function checkAssignmentQuery(query: BusinessUnitAssignmentQuery, today: string): { readonly status: BusinessUnitStatusFilter; readonly asOf: string } {
  const status = statusFilterOf(query.status);
  const asOf = asOfOf(query.asOf, today);
  // Como `mdm-api` (y los servicios, API-MDM-004): `400` `validation.failed` con la regla en el campo, no un `code` propio.
  if (hasText(query.systemInstanceCode) && !hasText(query.systemCode)) invalid('systemInstanceCode', 'validation.filter_combination_invalid');
  // ADR-0283 D2: sin `partyId`, `businessUnitCode` ni `systemCode` no se consulta. Va tras los `400` de forma.
  if (!hasText(query.partyId) && !hasText(query.businessUnitCode) && !hasText(query.systemCode)) filterRequired(['partyId', 'businessUnitCode', 'systemCode']);
  return { status, asOf };
}

/** Reglas de consulta de BU-06 (`400` y `422`): no dependen de cuántas filas haya. */
export function checkBusinessUnitAssignmentQuery(context: MockContext, query: BusinessUnitAssignmentQuery): void {
  checkAssignmentQuery(query, context.clock.today());
}

function usesSystem(record: PartyBusinessUnitRecord, query: BusinessUnitAssignmentQuery, asOf: string): boolean {
  if (!hasText(query.systemCode)) return true;
  return record.systems.some(
    (system) => system.systemCode === query.systemCode && (!hasText(query.systemInstanceCode) || system.systemInstanceCode === query.systemInstanceCode) && isSystemInUseOn(system, asOf),
  );
}

/** BU-06: por cursor, ordenada por `(businessUnitCode, partyCode, id)`, sin total (ADR-0261). */
export function searchBusinessUnitAssignments(context: MockContext, query: BusinessUnitAssignmentQuery): BusinessUnitAssignmentPage {
  const today = context.clock.today();
  const { status, asOf } = checkAssignmentQuery(query, today);
  const options = { asOf, today, onlySystemsInUse: query.asOf !== null };
  const items: BusinessUnitAssignment[] = [...context.store.businessUnitAssignments.values()]
    .filter((record) => (!hasText(query.partyId) || record.partyId === query.partyId) && (!hasText(query.businessUnitCode) || record.businessUnitCode === query.businessUnitCode))
    .filter((record) => usesSystem(record, query, asOf))
    .flatMap((record) => {
      const party = context.store.parties.get(record.partyId);
      if (party === undefined) return [];
      return [{ ...toPartyBusinessUnit(context.store, party, record, options), partyCode: party.code, partyLegalName: party.legalName, partyStatus: party.status }];
    })
    .filter((item) => matchesBusinessUnitStatusFilter(item.displayStatus, status) && (!query.effectiveOnly || item.isEffective))
    .toSorted((a, b) => a.businessUnitCode.localeCompare(b.businessUnitCode) || a.partyCode.localeCompare(b.partyCode) || a.id.localeCompare(b.id));
  const { limit, cursor, ...filters } = query;
  return cursorPage(items, { limit, cursor }, filters);
}

// --- Forma de los cuerpos (`400`) ---

interface CheckedSystem {
  readonly systemCode: string;
  readonly systemInstanceCode: string | null;
  readonly addedOn: string | null;
}

/** Lista de sistemas: arreglo de 0 a 20 (DA-17), con código obligatorio en cada uno. */
function checkSystemsShape(systems: readonly BusinessUnitSystemInput[] | undefined): readonly CheckedSystem[] {
  if (systems === undefined) return [];
  // El cuerpo llega de fuera: el tipo no garantiza que sea un arreglo.
  const raw: unknown = systems;
  if (!Array.isArray(raw)) return invalid('systems', 'validation.systems_invalid');
  if (systems.length > BUSINESS_UNIT_SYSTEMS_MAX) invalid('systems', 'validation.too_many_systems');
  return systems.map((item, index) => ({
    systemCode: requireText(`systems[${String(index)}].systemCode`, item.systemCode, 50, 'system_code'),
    systemInstanceCode: optionalText(`systems[${String(index)}].systemInstanceCode`, item.systemInstanceCode ?? null, 50, 'system_instance_code'),
    addedOn: optionalDate(`systems[${String(index)}].addedOn`, item.addedOn ?? null),
  }));
}

/** `INV-PTY-29` en la forma: con un rol que tiene «hasta», la asignación también lo necesita (`400`). */
function requireValidToFor(role: RoleRecord | undefined, validTo: string | null): void {
  if (role !== undefined && role.validTo !== null && validTo === null) invalid('validTo', 'validation.valid_to_required');
}

// --- Reglas con estado (`422`) ---

/** Vigencia de la asignación para las fechas de sus sistemas (`INV-PTY-33`). */
interface Span {
  readonly validFrom: string;
  readonly validTo: string | null;
}

function within(span: Span, day: string): boolean {
  return isWithin(span.validFrom, span.validTo, day);
}

/** `INV-PTY-31` de un sistema que se añade: existe, activo, de la suite o del grupo; instancia del sistema y activa. */
function checkCatalogSystem(store: MdmMockStore, item: CheckedSystem): void {
  const system = store.externalSystems.get(item.systemCode);
  if (system === undefined) unprocessable('party_business_unit.system_unknown');
  if (!system.isActive) unprocessable('party_business_unit.system_inactive');
  if (system.origin === 'CUSTOMER') unprocessable('party_business_unit.system_not_assignable');
  if (item.systemInstanceCode === null) return;
  const instance = system.instances.find((entry) => entry.code === item.systemInstanceCode);
  if (instance === undefined) unprocessable('party_business_unit.system_instance_unknown');
  if (!instance.isActive) unprocessable('party_business_unit.system_instance_inactive');
}

/** `INV-PTY-28` (y el índice único `(PartyId, BusinessUnitCode, ValidFrom)`): no solapa con otra asignación de la unidad. */
function overlapsAnother(store: MdmMockStore, candidate: { readonly id: string | null; readonly partyId: string; readonly businessUnitCode: string } & Span): boolean {
  return assignmentsOf(store, candidate.partyId).some((other) => {
    if (other.id === candidate.id || other.businessUnitCode !== candidate.businessUnitCode) return false;
    if (other.validFrom === candidate.validFrom) return true;
    // Un intervalo vacío (`validTo = validFrom − 1`, anulada antes de empezar) no ocupa ningún día.
    if (other.validTo !== null && other.validTo < other.validFrom) return false;
    return (candidate.validTo === null || other.validFrom <= candidate.validTo) && (other.validTo === null || candidate.validFrom <= other.validTo);
  });
}

// --- Cierre (BU-05 y cascada de P-15) ---

/** Un sistema ya quitado no sobrevive al «hasta» de su asignación (`INV-PTY-33`): si se quitó más tarde, se acorta. */
function trimRemoved(record: PartyBusinessUnitRecord, validTo: string): void {
  const firstDayWithout = addDays(validTo, 1);
  for (const system of record.systems) {
    if (system.removedOn !== null && system.removedOn > firstDayWithout) system.removedOn = later(system.addedOn, firstDayWithout);
  }
}

/**
 * Termina la asignación con su «hasta» final y quita sus sistemas en uso con `removedOn = max(addedOn, validTo + 1)`; uno quitado
 * más tarde que el nuevo final se acorta igual (`INV-PTY-33`). `Ended` es terminal (`INV-PTY-32`).
 */
function close(record: PartyBusinessUnitRecord, validTo: string, context: MockContext): void {
  const firstDayWithout = addDays(validTo, 1);
  const now = context.clock.now();
  for (const system of record.systems) {
    if (system.status === 'InUse') Object.assign(system, { status: 'Removed', removedOn: later(system.addedOn, firstDayWithout) });
  }
  trimRemoved(record, validTo);
  Object.assign(record, { status: 'Ended', validTo, endedAt: now, endedBy: context.actor, updatedAt: now, updatedBy: context.actor });
}

/**
 * Cascada de `INV-PTY-30` (DA-07): al terminar el rol habilitante, sus asignaciones no terminadas se terminan en la MISMA
 * escritura y versión, con `validTo = max(validFrom − 1, min(validTo de la asignación, validTo del rol))`.
 */
export function endAssignmentsOfRole(context: MockContext, party: PartyRecord, role: RoleRecord, roleValidTo: string): void {
  for (const record of assignmentsOf(context.store, party.id)) {
    if (record.partyRoleId !== role.roleId || record.status === 'Ended') continue;
    close(record, later(addDays(record.validFrom, -1), record.validTo === null ? roleValidTo : earlier(record.validTo, roleValidTo)), context);
  }
}

// --- Escrituras de la asignación ---

function resolveAddedOn(item: CheckedSystem, span: Span, today: string): string {
  return item.addedOn ?? later(today, span.validFrom);
}

/** `422` de los sistemas del alta: catálogo, repetidos y fechas dentro de la vigencia. Devuelve los que se guardan. */
function systemsToAdd(store: MdmMockStore, items: readonly CheckedSystem[], span: Span, today: string): readonly CheckedSystem[] {
  const seen = new Set<string>();
  return items.map((item) => {
    checkCatalogSystem(store, item);
    if (seen.has(item.systemCode)) unprocessable('party_business_unit.system_duplicate');
    seen.add(item.systemCode);
    const addedOn = resolveAddedOn(item, span, today);
    if (!within(span, addedOn)) unprocessable('party_business_unit.system_date_outside_assignment');
    return { ...item, addedOn };
  });
}

function newSystem(context: MockContext, item: CheckedSystem, addedOn: string): PartyBusinessUnitSystemRecord {
  return { id: context.store.newId(), systemCode: item.systemCode, systemInstanceCode: item.systemInstanceCode, status: 'InUse', addedOn, removedOn: null };
}

/** `422` `INV-PTY-29`: dentro de la vigencia del rol habilitante. Solo si hay rol (sin él, `409` `role_required`). */
function checkWithinRole(role: RoleRecord | undefined, span: Span): void {
  if (role === undefined) return;
  const afterEnd = role.validTo !== null && (span.validTo === null || span.validTo > role.validTo);
  if (span.validFrom < role.validFrom || afterEnd) unprocessable('party_business_unit.validity_outside_role');
}

/** BU-03 (BU-UC-02): asigna una unidad con sus sistemas. `201` con `{ id, version }`. */
export function assignBusinessUnit(context: MockContext, partyId: string, request: AssignBusinessUnitRequest, ifMatch: number): CreatedResponse {
  const today = context.clock.today();
  const businessUnitCode = requireText('businessUnitCode', request.businessUnitCode, 50, 'business_unit_code');
  const validFrom = requireDate('validFrom', request.validFrom ?? null, today);
  const validTo = optionalDate('validTo', request.validTo ?? null);
  requireOrderedValidity(validFrom, validTo);
  const observations = optionalText('observations', request.observations ?? null, BUSINESS_UNIT_OBSERVATIONS_MAX, 'observations');
  const shaped = checkSystemsShape(request.systems);
  const span = { validFrom, validTo };
  const id = context.store.newId();
  let role: RoleRecord | undefined;
  let systems: readonly CheckedSystem[] = [];
  const { version } = writeParty(context, partyId, ifMatch, {
    locate: (party) => {
      role = currentEnablingRole(context.store, party, today);
      requireValidToFor(role, validTo);
    },
    validate: () => {
      const unit = context.store.businessUnits.get(businessUnitCode);
      if (unit === undefined) unprocessable('party_business_unit.business_unit_unknown');
      if (!unit.isActive) unprocessable('party_business_unit.business_unit_inactive');
      systems = systemsToAdd(context.store, shaped, span, today);
      checkWithinRole(role, span);
    },
    apply: (party) => {
      assertActive(party);
      if (role === undefined) conflict('party_business_unit.role_required');
      if (overlapsAnother(context.store, { id: null, partyId: party.id, businessUnitCode, ...span })) conflict('party_business_unit.overlap');
      const now = context.clock.now();
      context.store.businessUnitAssignments.set(id, {
        id,
        partyId: party.id,
        partyRoleId: role.roleId,
        businessUnitCode,
        status: 'Active',
        validFrom,
        validTo,
        observations,
        endedAt: null,
        endedBy: null,
        systems: systems.map((item) => newSystem(context, item, item.addedOn ?? validFrom)),
        createdAt: now,
        createdBy: context.actor,
        updatedAt: null,
        updatedBy: null,
      });
    },
  });
  return { id, version };
}

/** Lo que BU-04 hace con los sistemas: quitar, conservar y añadir. */
interface SystemPlan {
  readonly removals: ReadonlyArray<{ readonly system: PartyBusinessUnitSystemRecord; readonly removedOn: string }>;
  readonly additions: readonly CheckedSystem[];
}

/**
 * BU-04 reemplaza la lista y conserva la historia (§5.2): los que faltan se quitan con `removedOn` (omitido, el mayor entre hoy y
 * su `addedOn`); uno cuya instancia cambia se quita y se añade el mismo día; uno en uso que no cambia se conserva aunque haya
 * quedado inactivo o pasado a cliente (§3.8). Lo nuevo pasa por las reglas del catálogo.
 */
function planSystems(store: MdmMockStore, record: PartyBusinessUnitRecord, items: readonly CheckedSystem[], context: { readonly span: Span; readonly removedOn: string | null; readonly today: string }): SystemPlan {
  const inUse = record.systems.filter((system) => system.status === 'InUse');
  const seen = new Set<string>();
  const removals: Array<{ readonly system: PartyBusinessUnitSystemRecord; readonly removedOn: string }> = [];
  const additions: CheckedSystem[] = [];
  const removalDay = (system: PartyBusinessUnitSystemRecord) => context.removedOn ?? later(context.today, system.addedOn);
  for (const item of items) {
    const current = inUse.find((system) => system.systemCode === item.systemCode);
    const kept = current?.systemInstanceCode === item.systemInstanceCode;
    if (!kept) checkCatalogSystem(store, item);
    if (seen.has(item.systemCode)) unprocessable('party_business_unit.system_duplicate');
    seen.add(item.systemCode);
    if (kept) continue;
    if (current !== undefined) {
      const day = removalDay(current);
      removals.push({ system: current, removedOn: day });
      additions.push({ ...item, addedOn: day });
    } else {
      additions.push({ ...item, addedOn: resolveAddedOn(item, context.span, context.today) });
    }
  }
  for (const system of inUse) if (!seen.has(system.systemCode)) removals.push({ system, removedOn: removalDay(system) });
  return { removals, additions };
}

/** `INV-PTY-33` de BU-04: altas dentro de la vigencia, bajas en `[addedOn, validTo + 1]` y lo conservado sin quedar fuera. */
function checkPlanDates(record: PartyBusinessUnitRecord, plan: SystemPlan, span: Span): void {
  const lastRemoval = span.validTo === null ? null : addDays(span.validTo, 1);
  const removalOk = ({ system, removedOn }: SystemPlan['removals'][number]) => removedOn >= system.addedOn && removedOn >= span.validFrom && (lastRemoval === null || removedOn <= lastRemoval);
  const removed = new Set(plan.removals.map(({ system }) => system.id));
  const keptOutside = record.systems.some((system) => system.status === 'InUse' && !removed.has(system.id) && !within(span, system.addedOn));
  if (!plan.removals.every(removalOk) || plan.additions.some((item) => item.addedOn === null || !within(span, item.addedOn)) || keptOutside) {
    unprocessable('party_business_unit.system_date_outside_assignment');
  }
}

/** BU-04 (BU-UC-03): reemplaza «hasta», observaciones y sistemas en uso. Añadir exige rol vigente y Party `Active`. */
export function changeBusinessUnitAssignment(context: MockContext, part: PartyPart, request: ChangeBusinessUnitAssignmentRequest, ifMatch: number): WriteResult {
  const today = context.clock.today();
  const validTo = optionalDate('validTo', request.validTo ?? null);
  const observations = optionalText('observations', request.observations ?? null, BUSINESS_UNIT_OBSERVATIONS_MAX, 'observations');
  const removedOn = optionalDate('removedOn', request.removedOn ?? null);
  const shaped = checkSystemsShape(request.systems);
  let plan: SystemPlan = { removals: [], additions: [] };
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => {
      const record = assignmentOf(context, party, part.id);
      requireOrderedValidity(record.validFrom, validTo);
      requireValidToFor(
        party.roles.find((role) => role.roleId === record.partyRoleId),
        validTo,
      );
    },
    validate: (party) => {
      const record = assignmentOf(context, party, part.id);
      const span = { validFrom: record.validFrom, validTo };
      plan = planSystems(context.store, record, shaped, { span, removedOn, today });
      checkPlanDates(record, plan, span);
      checkWithinRole(
        party.roles.find((role) => role.roleId === record.partyRoleId),
        span,
      );
    },
    apply: (party) => {
      const record = assignmentOf(context, party, part.id);
      if (record.status === 'Ended') conflict('party_business_unit.ended');
      if (plan.additions.length > 0) {
        assertActive(party);
        if (currentEnablingRole(context.store, party, today)?.roleId !== record.partyRoleId) conflict('party_business_unit.role_required');
      }
      if (overlapsAnother(context.store, { id: record.id, partyId: party.id, businessUnitCode: record.businessUnitCode, validFrom: record.validFrom, validTo })) {
        conflict('party_business_unit.overlap');
      }
      if (validTo !== null) trimRemoved(record, validTo);
      for (const { system, removedOn: day } of plan.removals) Object.assign(system, { status: 'Removed', removedOn: day });
      for (const item of plan.additions) record.systems.push(newSystem(context, item, item.addedOn ?? today));
      const now = context.clock.now();
      Object.assign(record, { validTo, observations, updatedAt: now, updatedBy: context.actor });
    },
  });
}

/**
 * BU-05 (BU-UC-04): termina (terminal). `validTo` omitido es el menor entre hoy y su «hasta», sin bajar de `validFrom − 1`
 * (una programada queda anulada). Se admite con la Party o el rol suspendidos; no con la Party archivada o fusionada.
 */
export function endBusinessUnitAssignment(context: MockContext, part: PartyPart, request: EndBusinessUnitAssignmentRequest, ifMatch: number): WriteResult {
  const today = context.clock.today();
  const requested = optionalDate('validTo', request.validTo ?? null);
  checkReason(request.reason ?? null);
  return writeParty(context, part.partyId, ifMatch, {
    locate: (party) => {
      const record = assignmentOf(context, party, part.id);
      if (requested === null) return;
      if (requested < addDays(record.validFrom, -1)) invalid('validTo', 'validation.valid_to_before_valid_from');
      if (record.validTo !== null && requested > record.validTo) invalid('validTo', 'validation.valid_to_after_current_valid_to');
    },
    apply: (party) => {
      const record = assignmentOf(context, party, part.id);
      if (record.status === 'Ended') conflict('party_business_unit.ended');
      const fallback = later(addDays(record.validFrom, -1), record.validTo === null ? today : earlier(today, record.validTo));
      close(record, requested ?? fallback, context);
    },
  });
}

// --- Catálogo (C-27 a C-31): patrón de los tipos de contacto ---

export function toBusinessUnit(record: BusinessUnitRecord): BusinessUnit {
  return { ...record };
}

/** C-27: el catálogo completo, por código. */
export function listBusinessUnits(context: MockContext, filter: BusinessUnitFilter): readonly BusinessUnit[] {
  return [...context.store.businessUnits.values()]
    .filter((unit) => filter.includeInactive || unit.isActive)
    .toSorted((a, b) => a.code.localeCompare(b.code))
    .map(toBusinessUnit);
}

/** C-36 (0.28.0): la ficha de una unidad por su código exacto, activa o no; `404` si no existe. */
export function getBusinessUnit(context: MockContext, code: string): BusinessUnit {
  return toBusinessUnit(found(context.store.businessUnits.get(code)));
}

function checkUnitShape(request: BusinessUnitInput): BusinessUnitInput {
  return {
    name: requireText('name', request.name, BUSINESS_UNIT_NAME_MAX, 'name'),
    description: optionalText('description', request.description ?? null, BUSINESS_UNIT_DESCRIPTION_MAX, 'description'),
  };
}

/** C-28: alta. Sin `If-Match`: crea el agregado. Código único entre activas e inactivas, no reutilizable. */
export function createBusinessUnit(context: MockContext, request: CreateBusinessUnitRequest): BusinessUnitCreatedResponse {
  const code = normalizeBusinessUnitCode(requireText('code', request.code, 100, 'code'));
  const input = checkUnitShape(request);
  if (!isValidBusinessUnitCode(code)) unprocessable('business_unit.code_invalid');
  if (context.store.businessUnits.has(code)) conflict('business_unit.code_duplicate');
  context.store.businessUnits.set(code, { code, ...input, isActive: true, version: 1, createdAt: context.clock.now(), createdBy: context.actor, updatedAt: null, updatedBy: null });
  return { code, version: 1 };
}

function locateUnit(context: MockContext, code: string, ifMatch: number): BusinessUnitRecord {
  const record = found(context.store.businessUnits.get(code));
  if (record.version !== ifMatch) preconditionFailed();
  return record;
}

function touch(record: BusinessUnitRecord, context: MockContext): WriteResult {
  record.version += 1;
  record.updatedAt = context.clock.now();
  record.updatedBy = context.actor;
  return { version: record.version };
}

/** C-29: nombre y descripción; también sobre una unidad desactivada. */
export function changeBusinessUnit(context: MockContext, code: string, request: BusinessUnitInput, ifMatch: number): WriteResult {
  const input = checkUnitShape(request);
  const record = locateUnit(context, code, ifMatch);
  Object.assign(record, input);
  return touch(record, context);
}

/** C-30: desactiva; las asignaciones existentes se conservan y no se asigna a nadie más (DA-09). */
export function deactivateBusinessUnit(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locateUnit(context, code, ifMatch);
  if (!record.isActive) conflict('business_unit.already_inactive');
  record.isActive = false;
  return touch(record, context);
}

/** C-31: reactiva. */
export function activateBusinessUnit(context: MockContext, code: string, ifMatch: number): WriteResult {
  const record = locateUnit(context, code, ifMatch);
  if (record.isActive) conflict('business_unit.already_active');
  record.isActive = true;
  return touch(record, context);
}

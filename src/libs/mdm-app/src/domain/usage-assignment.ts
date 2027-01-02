import type { AssociableCompany, ServiceUsageAssignment, ServiceUsageAssignmentSearchItem, UsageKind } from '@mdm/contracts';
import { isCivilDate, previousDay } from './field-rules.ts';

/**
 * Reglas de la asociación de un uso del servicio con una empresa del grupo y una de sus unidades de negocio (API-MDM-004
 * 0.12.0, `organizacion_arch#ADR-0296` D1, D-976) que la interfaz anticipa antes de enviar. El servidor decide igualmente (D1.2
 * se valida en `mdm-api` con la asignación de la unidad): aquí solo se evita enviar lo que se sabe inválido y se ofrece lo
 * que puede funcionar. Devuelven el problema, no el texto.
 */

/** Empresa que se ofrece para una unidad: una asignación de BU-06 que sigue viva hoy (vigente o programada). */
export interface CompanyChoice {
  /** Id de la asignación de la unidad: el valor del selector (una empresa puede tener dos periodos sin solape). */
  readonly id: string;
  readonly partyId: string;
  readonly partyCode: string;
  readonly partyLegalName: string;
  readonly validFrom: string;
  readonly validTo: string | null;
}

/**
 * Empresas del selector: las asignaciones `Active` de la unidad que no vencieron antes de hoy ni están anuladas, de
 * organizaciones activas, por nombre. Lo vencido o terminado no se ofrece: la asociación exige la unidad vigente en «desde».
 * Sin estados (quien no ve organizaciones), el servidor ya quitó lo que no se puede asociar.
 */
export function companyChoices(assignments: readonly AssociableCompany[], today: string): readonly CompanyChoice[] {
  return assignments
    .filter((item) => item.status !== 'Ended' && (item.partyStatus ?? 'Active') === 'Active' && (item.validTo === null || (item.validTo >= today && item.validTo >= item.validFrom)))
    .map((item) => ({ id: item.id, partyId: item.partyId, partyCode: item.partyCode, partyLegalName: item.partyLegalName, validFrom: item.validFrom, validTo: item.validTo }))
    .toSorted((a, b) => a.partyLegalName.localeCompare(b.partyLegalName, 'es') || a.validFrom.localeCompare(b.validFrom));
}

/** «Desde» que se propone al elegir la empresa: hoy, o el inicio de la unidad si es posterior. */
export function proposedValidFrom(choice: CompanyChoice, today: string): string {
  return choice.validFrom > today ? choice.validFrom : today;
}

export type AssignmentField = 'businessUnitCode' | 'company' | 'validFrom' | 'validTo';

export type AssignmentIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'date_invalid' }
  | { readonly kind: 'before_from' }
  /** «Desde» fuera de la vigencia de la unidad en la empresa (lo que el servidor rechazaría con `422`). */
  | { readonly kind: 'outside_unit'; readonly from: string; readonly to: string | null };

export interface AssignmentDraft {
  readonly businessUnitCode: string;
  /** Id de la `CompanyChoice` elegida, o vacío. */
  readonly companyId: string;
  readonly validFrom: string;
  /** Vacío: indefinido. */
  readonly validTo: string;
}

export function emptyAssignmentDraft(today: string): AssignmentDraft {
  return { businessUnitCode: '', companyId: '', validFrom: today, validTo: '' };
}

/** «Desde»: obligatorio, fecha válida y dentro de la vigencia de la unidad en la empresa elegida (D1.2). */
function fromIssue(from: string, choice: CompanyChoice | undefined): AssignmentIssue | null {
  if (from === '') return { kind: 'required' };
  if (!isCivilDate(from)) return { kind: 'date_invalid' };
  if (choice === undefined) return null;
  const outside = from < choice.validFrom || (choice.validTo !== null && from > choice.validTo);
  return outside ? { kind: 'outside_unit', from: choice.validFrom, to: choice.validTo } : null;
}

/** «Hasta»: opcional, fecha válida y no anterior a «Desde». */
function toIssue(to: string, from: string): AssignmentIssue | null {
  if (to === '') return null;
  if (!isCivilDate(to)) return { kind: 'date_invalid' };
  return isCivilDate(from) && to < from ? { kind: 'before_from' } : null;
}

/** Los problemas del borrador, en el orden de los campos. `choice` es la empresa elegida (si la hay). */
export function validateAssignmentDraft(draft: AssignmentDraft, choice: CompanyChoice | undefined): ReadonlyArray<{ readonly field: AssignmentField; readonly issue: AssignmentIssue }> {
  const found: ReadonlyArray<readonly [AssignmentField, AssignmentIssue | null]> = [
    ['businessUnitCode', draft.businessUnitCode === '' ? { kind: 'required' } : null],
    ['company', draft.companyId === '' || choice === undefined ? { kind: 'required' } : null],
    ['validFrom', fromIssue(draft.validFrom, choice)],
    ['validTo', toIssue(draft.validTo, draft.validFrom)],
  ];
  return found.flatMap(([field, issue]) => (issue === null ? [] : [{ field, issue }]));
}

/**
 * Primer «Termina el» que admite S-27: el día anterior a su inicio (API-MDM-004 0.12.0). Así termina una programada antes de
 * empezar: queda anulada. Antes de ese día es `400 validation.valid_to_before_valid_from` (G-1828).
 */
export function earliestEndDate(item: Pick<ServiceUsageAssignment, 'validFrom'>): string {
  return previousDay(item.validFrom);
}

/**
 * «Termina el» que se propone, el mismo que S-27 aplica sin fecha: el menor entre hoy y su «hasta», sin bajar del día anterior a
 * su inicio. En una vigente es hoy; en una programada, el día anterior a su inicio, que la anula (G-1828).
 */
export function proposedEndDate(item: Pick<ServiceUsageAssignment, 'validFrom' | 'validTo'>, today: string): string {
  const upper = item.validTo !== null && item.validTo < today ? item.validTo : today;
  const floor = earliestEndDate(item);
  return upper < floor ? floor : upper;
}

/** ¿Se ofrece «Terminar»? Solo una `Active` que aún no venció (vigente o programada). */
export function canEndAssignment(item: ServiceUsageAssignment): boolean {
  return item.status === 'Active' && (item.displayStatus === 'Current' || item.displayStatus === 'Scheduled');
}

/** Estado que se pinta: «No efectiva» si la asociación está vigente pero la unidad ya no lo está en la empresa (D1.2). */
export type AssignmentView = 'current' | 'not_effective' | 'scheduled' | 'expired' | 'ended' | 'annulled';

export function assignmentView(item: ServiceUsageAssignment): AssignmentView {
  if (item.validTo !== null && item.validTo < item.validFrom) return 'annulled';
  switch (item.displayStatus) {
    case 'Current':
      return item.isEffective ? 'current' : 'not_effective';
    case 'Scheduled':
      return 'scheduled';
    case 'Expired':
      return 'expired';
    case 'Ended':
      return 'ended';
  }
}

/**
 * Servicios habilitados de una unidad, por uso (venta y compra): las asociaciones vigentes o programadas, una vez por servicio
 * (la vigente antes que la programada) y por código. Lo vencido, terminado o anulado es historia y no se lista aquí.
 */
export function servicesByUsage(items: readonly ServiceUsageAssignmentSearchItem[]): Readonly<Record<UsageKind, readonly ServiceUsageAssignmentSearchItem[]>> {
  const live = items.filter((item) => item.status === 'Active' && (item.displayStatus === 'Current' || item.displayStatus === 'Scheduled'));
  const pick = (kind: UsageKind) => {
    const byService = new Map<string, ServiceUsageAssignmentSearchItem>();
    for (const item of live.filter((candidate) => candidate.usageKind === kind).toSorted((a, b) => a.validFrom.localeCompare(b.validFrom))) {
      const kept = byService.get(item.serviceId);
      if (kept === undefined || (kept.displayStatus !== 'Current' && item.displayStatus === 'Current')) byService.set(item.serviceId, item);
    }
    return [...byService.values()].toSorted((a, b) => a.serviceCode.localeCompare(b.serviceCode));
  };
  return { SALE: pick('SALE'), PURCHASE: pick('PURCHASE') };
}

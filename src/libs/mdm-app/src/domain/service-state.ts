import type { ActivationRequest, ServiceStatus, TaxTreatment, UsageKind } from '@mdm/contracts';

/**
 * Estado visible del servicio (UI-MDM-003 §2): una función pura de `status`, la solicitud de activación pendiente y la
 * vigencia. El texto, el tono y el icono son de la presentación; aquí solo el caso y el dato que necesita.
 */
export type ServiceStateView =
  | { readonly kind: 'draft' }
  | { readonly kind: 'pending' }
  | { readonly kind: 'active' }
  /** `Active` fuera de su vigencia: aún no empieza o ya venció, con la fecha. */
  | { readonly kind: 'outOfValidity'; readonly when: 'starts' | 'ended'; readonly date: string }
  | { readonly kind: 'blocked' }
  | { readonly kind: 'discontinued' }
  | { readonly kind: 'discarded' };

export interface ServiceStateInput {
  readonly status: ServiceStatus;
  readonly activationPending: boolean;
  readonly isCurrent: boolean;
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

export function serviceState(service: ServiceStateInput, today: string): ServiceStateView {
  switch (service.status) {
    case 'Draft':
      return service.activationPending ? { kind: 'pending' } : { kind: 'draft' };
    case 'Active':
      return service.isCurrent ? { kind: 'active' } : outOfValidity(service, today);
    case 'Blocked':
      return { kind: 'blocked' };
    case 'Discontinued':
      return { kind: 'discontinued' };
    case 'Discarded':
      return { kind: 'discarded' };
  }
}

function outOfValidity(service: ServiceStateInput, today: string): ServiceStateView {
  if (service.validFrom !== null && service.validFrom > today) return { kind: 'outOfValidity', when: 'starts', date: service.validFrom };
  return { kind: 'outOfValidity', when: 'ended', date: service.validTo ?? today };
}

/** La ficha (S-03) como entrada del estado visible. */
export function stateInputOf(service: { readonly activationRequest: ActivationRequest | null } & Omit<ServiceStateInput, 'activationPending'>): ServiceStateInput {
  return { ...service, activationPending: service.activationRequest !== null };
}

/** `Discontinued` y `Discarded`: solo lectura (`INV-SRV-08`). */
export function isTerminalService(status: ServiceStatus): boolean {
  return status === 'Discontinued' || status === 'Discarded';
}

/** Orden de los usos en pantalla: venta antes que compra. */
export const USAGE_ORDER: readonly UsageKind[] = ['SALE', 'PURCHASE'];

/** ¿Sigue vigente o empieza después? Lo que aún se puede vencer (S-19). */
export function isEndable(treatment: TaxTreatment, today: string): boolean {
  return treatment.validTo === null || treatment.validTo >= today;
}

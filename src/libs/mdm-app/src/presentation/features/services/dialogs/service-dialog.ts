import type { ServiceExternalReference, ServiceUsage, ServiceUsageAssignment, TaxTreatment, UsageKind } from '@mdm/contracts';

/** Un diálogo abierto a la vez en la ficha del servicio (UI-MDM-003 §3 y §5), como unión discriminada. */
export type ServiceDialog =
  | { readonly kind: 'edit' }
  | { readonly kind: 'requestActivation' }
  | { readonly kind: 'approve' }
  | { readonly kind: 'reject' }
  | { readonly kind: 'withdraw' }
  | { readonly kind: 'discard' }
  | { readonly kind: 'block' }
  | { readonly kind: 'unblock' }
  | { readonly kind: 'discontinue' }
  | { readonly kind: 'addUsage' }
  | { readonly kind: 'removeUsage'; readonly usage: ServiceUsage }
  | { readonly kind: 'toggleUsage'; readonly usage: ServiceUsage }
  | { readonly kind: 'supplierRole'; readonly usage: ServiceUsage }
  | { readonly kind: 'addTreatment'; readonly usage: ServiceUsage }
  | { readonly kind: 'endTreatment'; readonly usage: ServiceUsage; readonly treatment: TaxTreatment }
  | { readonly kind: 'removeTreatment'; readonly usage: ServiceUsage; readonly treatment: TaxTreatment }
  | { readonly kind: 'link' }
  | { readonly kind: 'unlink'; readonly reference: ServiceExternalReference }
  | { readonly kind: 'addAssignment'; readonly usageKind: UsageKind }
  | { readonly kind: 'endAssignment'; readonly assignment: ServiceUsageAssignment; readonly unitName: string };

/** Abre un diálogo y dice a qué control vuelve el foco al cerrarlo. */
export type OpenServiceDialog = (dialog: ServiceDialog, trigger: HTMLElement | null) => void;

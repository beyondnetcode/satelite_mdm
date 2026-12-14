import type { Service, ServiceUsage } from '@mdm/contracts';
import type { ActionAvailability } from '@suite/contracts';
import type { MdmAction } from './permissions.ts';
import { isTerminalService } from './service-state.ts';

/**
 * Qué se ofrece en la ficha de un servicio (UI-MDM-003 §3), según su estado, el permiso supuesto (`service.*`,
 * SU-UI-SRV-02) y quién mira (la regla del segundo usuario, §3.2). Solo sirve para no ofrecer lo que no se puede
 * hacer: el servidor decide y la interfaz pinta su `403` o su `409` (ADR-0165 P-SEC-01).
 */

export interface Viewer {
  readonly userId: string;
  readonly can: (action: MdmAction) => boolean;
}

/** Disponible, o deshabilitada por el estado con su motivo (como en Organizaciones): la forma común de la suite. */
export type CommandState = ActionAvailability<ServiceBlockReason>;

export type ServiceBlockReason = 'pending' | 'readOnly';

/** Acciones del menú «Acciones» de la ficha. */
export type ServiceMenuCommand = 'requestActivation' | 'discard' | 'block' | 'unblock' | 'discontinue';

/**
 * Quién mira una solicitud pendiente (§3, «Aviso de aprobación»): quien puede aprobarla, quien la solicitó (retira),
 * quien dio de alta el servicio (no aprueba lo suyo) o el resto (solo el aviso).
 */
export type ApprovalRole = 'approver' | 'requester' | 'creator' | 'viewer';

const available: CommandState = { kind: 'available' };

export function approvalRole(service: Service, viewer: Viewer): ApprovalRole | null {
  const request = service.activationRequest;
  if (request === null) return null;
  if (request.requestedBy === viewer.userId) return 'requester';
  if (service.createdBy === viewer.userId) return 'creator';
  return viewer.can('service.approve') ? 'approver' : 'viewer';
}

/** ¿Quien mira dio de alta o solicitó? Entonces no puede aprobar (`service.activation.self_approval`). */
export function isOwnRequest(service: Service, userId: string): boolean {
  return service.createdBy === userId || service.activationRequest?.requestedBy === userId;
}

/** Menú «Acciones» por estado y permiso; lo congelado por la solicitud va deshabilitado con su motivo. */
export function menuCommands(service: Service, viewer: Viewer): ReadonlyMap<ServiceMenuCommand, CommandState> {
  const commands = new Map<ServiceMenuCommand, CommandState>();
  const frozen: CommandState = service.activationRequest === null ? available : { kind: 'blocked', reason: 'pending' };
  switch (service.status) {
    case 'Draft':
      if (viewer.can('service.maintain')) {
        commands.set('requestActivation', frozen);
        commands.set('discard', frozen);
      }
      break;
    case 'Active':
      if (viewer.can('service.approve')) {
        commands.set('block', available);
        commands.set('discontinue', available);
      }
      break;
    case 'Blocked':
      if (viewer.can('service.approve')) {
        commands.set('unblock', available);
        commands.set('discontinue', available);
      }
      break;
    case 'Discontinued':
    case 'Discarded':
      break;
  }
  return commands;
}

/** ¿Se pueden editar los datos (S-04)? `null` si no se ofrece; bloqueada con motivo si la solicitud lo congela. */
export function editState(service: Service, viewer: Viewer): CommandState | null {
  if (isTerminalService(service.status) || !viewer.can('service.maintain')) return null;
  return service.activationRequest === null ? available : { kind: 'blocked', reason: 'pending' };
}

/**
 * Usos y tributación (S-13 a S-20): M mientras está en `Draft`, A desde la primera activación (§8), nunca en un
 * servicio terminal ni con la solicitud pendiente.
 */
export function usageEditState(service: Service, viewer: Viewer): CommandState | null {
  if (isTerminalService(service.status)) return null;
  const permission: MdmAction = service.firstActivatedAt === null ? 'service.maintain' : 'service.approve';
  if (!viewer.can(permission)) return null;
  return service.activationRequest === null ? available : { kind: 'blocked', reason: 'pending' };
}

/** Bloquear o desbloquear un uso (S-16, S-17): `service.approve`. */
export function canToggleUsage(service: Service, viewer: Viewer): boolean {
  return !isTerminalService(service.status) && service.activationRequest === null && viewer.can('service.approve');
}

/** Retirar un uso (S-15): solo el que nunca estuvo activo y si no es el último. */
export function canRemoveUsage(service: Service, usage: ServiceUsage): boolean {
  return !usage.everActivated && service.usages.length > 1;
}

/** Referencias al ERP (S-23, S-24): otro agregado; la solicitud pendiente no las congela. */
export function canMaintainReferences(service: Service, viewer: Viewer): boolean {
  return !isTerminalService(service.status) && viewer.can('service.maintain');
}

/**
 * Asociar el uso a una empresa y unidad (S-26, 0.12.0): `service.approve` en todo estado no terminal (D-976); la solicitud
 * pendiente congela el servicio. `null` si no se ofrece.
 */
export function assignmentAddState(service: Service, viewer: Viewer): CommandState | null {
  if (isTerminalService(service.status) || !viewer.can('service.approve')) return null;
  return service.activationRequest === null ? available : { kind: 'blocked', reason: 'pending' };
}

/** Terminar una asociación (S-27): `service.approve`; se admite con el uso o el servicio bloqueados, no en uno terminal. */
export function canEndAssignments(service: Service, viewer: Viewer): boolean {
  return !isTerminalService(service.status) && viewer.can('service.approve');
}

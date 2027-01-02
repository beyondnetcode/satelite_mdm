import type { Service } from '@mdm/contracts';
import { formatCivilDate } from '@suite/ui';
import { useState } from 'react';
import { useCountryName } from '../../../../application/countries.ts';
import type { ServiceCache } from '../../../../application/service-queries.ts';
import { useServiceGateway } from '../../../../application/service-queries.ts';
import { useToday } from '../../../../application/tenant-region.ts';
import { earliestEndDate, proposedEndDate } from '../../../../domain/usage-assignment.ts';
import { ASSIGNMENT_DIALOG_TEXTS as A, DIALOG_TEXTS as T, USAGE_LABEL } from '../texts.ts';
import type { ServiceCatalogs } from '../use-service-catalogs.ts';
import { AssignmentSheet } from './AssignmentSheet.tsx';
import { RequirementsList, UntaxedUsage } from './RequirementsList.tsx';
import { ServiceActionDialog, type ServiceActionDialogProps } from './ServiceActionDialog.tsx';
import type { ServiceDialog } from './service-dialog.ts';
import { AddTreatmentSheet, AddUsageSheet, EditServiceSheet, LinkReferenceSheet, SupplierRoleSheet } from './ServiceSheets.tsx';

interface Props {
  readonly dialog: ServiceDialog;
  readonly service: Service;
  readonly cache: ServiceCache;
  readonly catalogs: ServiceCatalogs;
  readonly onClose: () => void;
}

/** Lo que necesita una confirmación que propone una fecha. */
interface DatedWrite {
  readonly gateway: Gateway;
  readonly today: string;
}

type Confirm = Omit<ServiceActionDialogProps, 'cache' | 'onClose'>;

const requirements = (error: unknown) => <RequirementsList error={error} />;
const untaxed = (error: unknown) => <UntaxedUsage error={error} />;

/** Resumen de usos y tributación de la versión leída: lo que aprueba quien aprueba (§3.2 regla 3). */
function ApprovalSummary({ service, catalogs }: { readonly service: Service; readonly catalogs: ServiceCatalogs }) {
  const countryName = useCountryName();
  const today = useToday();
  const date = service.validFrom ?? today;
  return (
    <ul className="flex list-disc flex-col gap-1 ps-5">
      {service.usages.map((usage) => {
        const current = usage.taxTreatments.filter((item) => item.validFrom <= date && (item.validTo === null || item.validTo >= date));
        const taxes = current.map((item) => {
          const affectation = catalogs.affectations.get(item.taxAffectationTypeCode)?.name ?? item.taxAffectationTypeCode;
          const detraction = item.detractionCode === null ? '' : ` · ${catalogs.detractions.get(item.detractionCode)?.name ?? item.detractionCode}`;
          return `${countryName(item.countryCode)}, ${affectation}${detraction}`;
        });
        return <li key={usage.kind}>{T.summaryUsage(USAGE_LABEL[usage.kind], taxes.join('; ') || T.summaryNoTax)}</li>;
      })}
    </ul>
  );
}

type Gateway = ReturnType<typeof useServiceGateway>['gateway'];

const reason = (note: string | null) => ({ reason: note });

/** Confirmaciones de la activación con un segundo usuario (D-SRV-01 a D-SRV-03 y retirar). */
function activationConfirm(dialog: ServiceDialog, service: Service, catalogs: ServiceCatalogs, gateway: Gateway): Confirm | null {
  const { id, code, version } = service;
  switch (dialog.kind) {
    case 'requestActivation':
      return {
        title: T.requestTitle(code),
        confirmLabel: T.requestConfirm,
        tone: 'primary',
        children: <p>{T.requestBody}</p>,
        note: { label: T.requestComment, required: false },
        operation: 'S-06',
        write: ({ note }) => gateway.requestServiceActivation(id, { comment: note }, version),
        success: T.requested(code),
        detail: requirements,
      };
    case 'approve':
      return {
        title: T.approveTitle(code),
        confirmLabel: T.approveConfirm,
        tone: 'primary',
        children: (
          <>
            <p>{T.approveBody(service.validFrom)}</p>
            <ApprovalSummary service={service} catalogs={catalogs} />
          </>
        ),
        note: { label: T.approveComment, required: false },
        operation: 'S-08',
        write: ({ note }) => gateway.approveServiceActivation(id, { comment: note }, version),
        success: T.approved(code),
        detail: requirements,
      };
    case 'reject':
      return {
        title: T.rejectTitle(code),
        confirmLabel: T.rejectConfirm,
        tone: 'primary',
        children: <p>{T.rejectBody}</p>,
        note: { label: T.rejectReason, required: true },
        operation: 'S-09',
        write: ({ note }) => gateway.rejectServiceActivation(id, { reason: note ?? '' }, version),
        success: T.rejected(code),
      };
    case 'withdraw':
      return {
        title: T.withdrawTitle(code),
        confirmLabel: T.withdrawConfirm,
        tone: 'primary',
        children: <p>{T.withdrawBody}</p>,
        note: { label: T.reasonOptional, required: false },
        operation: 'S-07',
        write: ({ note }) => gateway.withdrawServiceActivationRequest(id, reason(note), version),
        success: T.withdrawn(code),
      };
    default:
      return null;
  }
}

/** Confirmaciones del ciclo de vida del servicio. */
function lifecycleConfirm(dialog: ServiceDialog, service: Service, gateway: Gateway): Confirm | null {
  const { id, code, version } = service;
  switch (dialog.kind) {
    case 'discard':
      return {
        title: T.discardTitle(code),
        confirmLabel: T.discardConfirm,
        tone: 'danger',
        children: <p>{T.discardBody}</p>,
        note: { label: T.reasonOptional, required: false },
        operation: 'S-05',
        write: ({ note }) => gateway.discardService(id, reason(note), version),
        success: T.discarded(code),
      };
    case 'block':
      return {
        title: T.blockTitle(code),
        confirmLabel: T.blockConfirm,
        tone: 'primary',
        children: <p>{T.blockBody}</p>,
        note: { label: T.reasonOptional, required: false },
        operation: 'S-10',
        write: ({ note }) => gateway.blockService(id, reason(note), version),
        success: T.blocked(code),
      };
    case 'unblock':
      return {
        title: T.unblockTitle(code),
        confirmLabel: T.unblockConfirm,
        tone: 'primary',
        children: <p>{T.unblockBody}</p>,
        operation: 'S-11',
        write: () => gateway.unblockService(id, { reason: null }, version),
        success: T.unblocked(code),
      };
    case 'discontinue':
      return {
        title: T.discontinueTitle(code),
        confirmLabel: T.discontinueConfirm,
        tone: 'danger',
        children: <p>{T.discontinueBody}</p>,
        note: { label: T.reason, required: true },
        operation: 'S-12',
        write: ({ note }) => gateway.discontinueService(id, { reason: note ?? '' }, version),
        success: T.discontinued(code),
      };
    default:
      return null;
  }
}

/** Confirmaciones sobre las partes: usos, tratamientos y referencias. */
function partConfirm(dialog: ServiceDialog, service: Service, catalogs: ServiceCatalogs, { gateway, today }: DatedWrite): Confirm | null {
  const { id, version } = service;
  switch (dialog.kind) {
    case 'removeUsage':
      return {
        title: T.removeUsageTitle(USAGE_LABEL[dialog.usage.kind]),
        confirmLabel: T.removeUsageConfirm,
        tone: 'danger',
        children: <p>{T.removeUsageBody}</p>,
        operation: 'S-15',
        write: () => gateway.removeServiceUsage(id, dialog.usage.kind, version),
        success: T.usageRemoved(USAGE_LABEL[dialog.usage.kind]),
      };
    case 'toggleUsage': {
      const label = USAGE_LABEL[dialog.usage.kind];
      const blocking = dialog.usage.status === 'Open';
      return {
        title: blocking ? T.blockUsageTitle(label) : T.unblockUsageTitle(label),
        confirmLabel: blocking ? T.blockConfirm : T.unblockConfirm,
        tone: 'primary',
        children: <p>{blocking ? T.blockUsageBody : T.unblockUsageBody}</p>,
        note: { label: T.reasonOptional, required: false },
        operation: blocking ? 'S-16' : 'S-17',
        write: ({ note }) => (blocking ? gateway.blockServiceUsage(id, dialog.usage.kind, reason(note), version) : gateway.unblockServiceUsage(id, dialog.usage.kind, reason(note), version)),
        success: blocking ? `Uso ${label} bloqueado.` : `Uso ${label} desbloqueado.`,
        detail: untaxed,
      };
    }
    case 'endTreatment': {
      const name = catalogs.affectations.get(dialog.treatment.taxAffectationTypeCode)?.name ?? dialog.treatment.taxAffectationTypeCode;
      return {
        title: T.endTitle(name),
        confirmLabel: T.endConfirm,
        tone: 'primary',
        children: <p>{`${T.endBody} Vigente desde el ${formatCivilDate(dialog.treatment.validFrom)}.`}</p>,
        date: { label: T.endDate, help: T.endDateHelp, initial: today },
        note: { label: T.reasonOptional, required: false },
        operation: 'S-19',
        write: ({ note, date }) => gateway.endServiceTaxTreatment({ serviceId: id, usageKind: dialog.usage.kind, taxTreatmentId: dialog.treatment.id }, { validTo: date, reason: note }, version),
        success: T.ended,
      };
    }
    case 'removeTreatment': {
      const name = catalogs.affectations.get(dialog.treatment.taxAffectationTypeCode)?.name ?? dialog.treatment.taxAffectationTypeCode;
      return {
        title: T.removeTreatmentTitle(name),
        confirmLabel: T.removeTreatmentConfirm,
        tone: 'danger',
        children: <p>{T.removeTreatmentBody}</p>,
        operation: 'S-20',
        write: () => gateway.removeServiceTaxTreatment({ serviceId: id, usageKind: dialog.usage.kind, taxTreatmentId: dialog.treatment.id }, version),
        success: T.treatmentRemoved,
      };
    }
    case 'unlink':
      return {
        title: T.unlinkTitle(dialog.reference.externalKey),
        confirmLabel: T.unlinkConfirm,
        tone: 'danger',
        children: <p>{T.unlinkBody}</p>,
        operation: 'S-24',
        write: () => gateway.unlinkServiceExternalReference(id, dialog.reference.id, { reason: null }, dialog.reference.version),
        success: T.unlinked,
      };
    default:
      return null;
  }
}

/** Terminar una asociación del uso con empresa y unidad (S-27, 0.12.0): terminal, con fecha y motivo. */
function assignmentConfirm(dialog: ServiceDialog, service: Service, { gateway, today }: DatedWrite): Confirm | null {
  if (dialog.kind !== 'endAssignment') return null;
  const { id, version } = service;
  const { assignment } = dialog;
  return {
    title: A.endTitle(assignment.partyCode, dialog.unitName),
    confirmLabel: A.endConfirm,
    tone: 'danger',
    children: <p>{A.endBody}</p>,
    date: { label: A.endDate, help: A.endDateHelp, initial: proposedEndDate(assignment, today), min: earliestEndDate(assignment) },
    note: { label: T.reasonOptional, required: false },
    operation: 'S-27',
    write: ({ note, date }) => gateway.endServiceUsageAssignment({ serviceId: id, usageKind: assignment.usageKind, assignmentId: assignment.id }, { validTo: date, reason: note }, version),
    success: A.ended,
  };
}

/**
 * La ficha y su caché con la versión con la que se abrió el diálogo (D-138). La ficha se puede volver a leer de fondo mientras está
 * abierto: si se guardara con la versión releída, se pisaría lo de otra persona sin `412`. La nueva solo se adopta tras un `412` o con
 * «Recargar», cuando la persona ya sabe que el servicio cambió.
 */
function useOpenedVersion(live: Service, liveCache: ServiceCache): { readonly service: Service; readonly cache: ServiceCache } {
  const [version, setVersion] = useState(live.version);
  const adopt = (): void => setVersion((opened) => liveCache.readVersion() ?? opened);
  const cache: ServiceCache = {
    ...liveCache,
    refresh: async () => {
      await liveCache.refresh();
      adopt();
    },
    write: async (write) => {
      const outcome = await liveCache.write(write);
      if (outcome.kind === 'conflict') adopt();
      return outcome;
    },
  };
  return { service: { ...live, version }, cache };
}

/** El diálogo abierto de la ficha: una confirmación o una hoja de formulario. Todos guardan con la versión con la que se abrieron. */
export function ServiceDialogHost({ dialog, service: live, cache: liveCache, catalogs, onClose }: Props) {
  const { service, cache } = useOpenedVersion(live, liveCache);
  const { gateway } = useServiceGateway();
  const today = useToday();
  const sheet = { service, cache, catalogs, onClose };
  switch (dialog.kind) {
    case 'edit':
      return <EditServiceSheet {...sheet} />;
    case 'addUsage':
      return <AddUsageSheet {...sheet} />;
    case 'addTreatment':
      return <AddTreatmentSheet {...sheet} usage={dialog.usage} />;
    case 'supplierRole':
      return <SupplierRoleSheet {...sheet} usage={dialog.usage} />;
    case 'link':
      return <LinkReferenceSheet service={service} cache={cache} onClose={onClose} />;
    case 'addAssignment':
      return <AssignmentSheet service={service} usageKind={dialog.usageKind} cache={cache} onClose={onClose} />;
    default: {
      const confirm =
        activationConfirm(dialog, service, catalogs, gateway) ?? lifecycleConfirm(dialog, service, gateway) ?? partConfirm(dialog, service, catalogs, { gateway, today }) ?? assignmentConfirm(dialog, service, { gateway, today });
      return confirm === null ? null : <ServiceActionDialog {...confirm} cache={cache} onClose={onClose} />;
    }
  }
}

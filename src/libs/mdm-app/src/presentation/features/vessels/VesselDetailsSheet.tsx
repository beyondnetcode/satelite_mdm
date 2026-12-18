import { type Vessel, type VesselDetail, type VesselImoCorrection } from '@mdm/contracts';
import { DetailsSheet, LoadError, SkeletonRows } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { vesselProductQueries } from '../../../application/vessel-product-queries.ts';
import { vesselAvailability, type VesselAvailability } from '../../../domain/vessel-product-form.ts';
import { AuditStamp } from '../../common/AuditStamp.tsx';
import { shippingLineLabel } from './ShippingLinePicker.tsx';
import { VESSEL_COLUMNS as C, VESSEL_FORM_TEXTS as F, VESSEL_TEXTS as T } from './texts.ts';

/* Hoja de detalles de solo lectura de una nave, con sus correcciones de IMO (G-1867). */

function auditOf(when: string | null, who: string | null): ReactNode {
  return when === null ? F.none : <AuditStamp at={when} by={who} />;
}

const availabilityText = (): Readonly<Record<VesselAvailability, string>> => ({ active: T.active, inactive: T.inactive, unavailable: T.unavailable });

function detailItems(detail: VesselDetail): ReadonlyArray<{ readonly label: string; readonly value: ReactNode }> {
  return [
    { label: C.imo, value: detail.imoNumber },
    { label: C.name, value: detail.name },
    { label: C.flag, value: detail.flag.name === '' ? detail.flag.code : `${detail.flag.name} (${detail.flag.code})` },
    { label: C.shippingLine, value: shippingLineLabel(detail.shippingLine) },
    { label: C.callSign, value: detail.callSign ?? F.none },
    { label: C.mmsi, value: detail.mmsi ?? F.none },
    // Como en la lista (`vesselAvailability`).
    { label: C.status, value: availabilityText()[vesselAvailability(detail)] },
    // Con historial, la última corrección ya es su primera entrada. Los dos campos sueltos solo se muestran si el servidor aún no
    // envía el historial (un `mdm-api` anterior a la 0.10.0) y la nave se corrigió alguna vez.
    ...(detail.previousImoNumber === null || detail.imoCorrections.length > 0
      ? []
      : [
          { label: F.previousImo, value: detail.previousImoNumber },
          { label: F.correctionReason, value: detail.imoCorrectionReason ?? F.none },
        ]),
    { label: F.createdAt, value: auditOf(detail.createdAt, detail.createdBy) },
    { label: F.updatedAt, value: auditOf(detail.updatedAt, detail.updatedBy) },
  ];
}

/**
 * Historial de correcciones del IMO (VS-03, API-MDM-005 0.10.0), de la más reciente a la más antigua: de qué número a cuál, el
 * motivo, y cuándo y quién. Sin correcciones lo dice con una frase, en lugar de dejar el apartado vacío.
 */
function ImoCorrections({ corrections }: { readonly corrections: readonly VesselImoCorrection[] }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-2 pt-6">
      <h3 id={titleId} className="text-title-small text-on-surface">
        {F.correctionsTitle}
      </h3>
      {corrections.length === 0 ? (
        <p className="text-body-medium text-on-surface-variant">{F.correctionsEmpty}</p>
      ) : (
        <>
          <p className="text-body-small text-on-surface-variant">{F.correctionsHelp}</p>
          <ol className="flex flex-col gap-4">
            {corrections.map((correction) => (
              <li key={`${correction.correctedAt}-${correction.newImoNumber}`} className="flex min-w-0 flex-col gap-1 border-l-2 border-outline-variant pl-3">
                <span className="text-body-large text-on-surface">{F.correctionChange(correction.previousImoNumber, correction.newImoNumber)}</span>
                <span className="text-body-medium break-words text-on-surface">{correction.reason}</span>
                <span className="text-body-small text-on-surface-variant">{auditOf(correction.correctedAt, correction.correctedBy)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

/**
 * Ficha de la nave (VS-03): los datos, el historial de correcciones del IMO y la auditoría, en una hoja de solo lectura. Se lee al
 * abrirla, así que siempre es la versión del servidor.
 */
export function VesselDetailsSheet({ item, children, onClose }: { readonly item: Vessel; readonly children?: ReactNode; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const detail = useQuery(vesselProductQueries.vessel(gateway, role, item.vesselId));
  if (detail.isError) {
    return (
      <DetailsSheet title={F.viewTitle(item.imoNumber)} items={[]} onClose={onClose}>
        <LoadError subject={F.loadSubject} error={detail.error} onRetry={() => void detail.refetch()} />
      </DetailsSheet>
    );
  }
  if (detail.data === undefined) {
    return (
      <DetailsSheet title={F.viewTitle(item.imoNumber)} items={[]} onClose={onClose}>
        <SkeletonRows count={6} rowClassName="h-10 w-full" />
      </DetailsSheet>
    );
  }
  return (
    <DetailsSheet title={F.viewTitle(detail.data.imoNumber)} subtitle={detail.data.name} items={detailItems(detail.data)} onClose={onClose}>
      <ImoCorrections corrections={detail.data.imoCorrections} />
      {children}
    </DetailsSheet>
  );
}

import type { Service } from '@mdm/contracts';
import { formatInstant } from '@suite/ui';
import type { ReactNode } from 'react';
import { useActorLabel } from '../../../application/session-context.ts';
import { AuditStamp } from '../../common/AuditStamp.tsx';
import { SectionToolbar, type SectionAction } from '../../common/SectionToolbar.tsx';
import { DATA_TEXTS as T, SERVICES_TEXTS } from './texts.ts';
import type { ServiceCatalogs } from './use-service-catalogs.ts';

interface Props {
  readonly service: Service;
  readonly catalogs: ServiceCatalogs;
  /** «Editar» (S-04): `null` si no se ofrece. */
  readonly edit: SectionAction | null;
}

function Row({ term, children, help }: { readonly term: string; readonly children: ReactNode; readonly help?: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-outline-variant py-3 medium:grid medium:grid-cols-3 medium:gap-4">
      <dt className="text-body-medium text-on-surface-variant">{term}</dt>
      <dd className="text-body-large break-words medium:col-span-2">
        {children}
        {help !== undefined && <span className="block text-body-small text-on-surface-variant">{help}</span>}
      </dd>
    </div>
  );
}

function Missing() {
  return <span className="text-on-surface-variant">{T.none}</span>;
}

/** Nombre de catálogo con su estado: un código desactivado se conserva y se dice. */
function CatalogValue({ catalog, code }: { readonly catalog: ReadonlyMap<string, { readonly name: string; readonly isActive: boolean }>; readonly code: string | null }) {
  if (code === null) return <Missing />;
  const item = catalog.get(code);
  if (item === undefined) return <>{code}</>;
  return <>{item.isActive ? item.name : T.inactive(item.name)}</>;
}

/**
 * Pestaña «Datos» (UI-MDM-003 §3): lista de definiciones con los datos, la auditoría y la traza de la activación.
 * Tras activar, la unidad y la fecha de inicio se muestran sin control de edición y con «Fija desde la activación».
 */
export function ServiceDataPanel({ service, catalogs, edit }: Props) {
  const activated = service.firstActivatedAt !== null;
  const locked = activated ? T.lockedHelp : undefined;
  const actorName = useActorLabel();
  return (
    <div className="flex flex-col gap-4">
      <SectionToolbar action={edit} />
      <dl className="flex flex-col">
        <Row term={T.code}>{service.code}</Row>
        <Row term={T.name}>{service.name}</Row>
        <Row term={T.invoiceDescription}>{service.invoiceDescription ?? <Missing />}</Row>
        <Row term={T.category}>
          <CatalogValue catalog={catalogs.categories} code={service.categoryCode} />
        </Row>
        <Row term={T.unit} {...(locked === undefined ? {} : { help: locked })}>
          <CatalogValue catalog={catalogs.units} code={service.unitOfMeasureCode} />
        </Row>
        <Row term={T.profile}>
          <CatalogValue catalog={catalogs.profiles} code={service.additionalDataProfileCode} />
        </Row>
        <Row term={T.integrated}>{service.isIntegratedLogisticsService ? T.integratedYes : T.integratedNo}</Row>
        <Row term={T.validity} {...(locked === undefined ? {} : { help: `Inicio: ${locked.toLowerCase()}` })}>
          <span className="tabular-nums">{SERVICES_TEXTS.validity(service.validFrom, service.validTo)}</span>
        </Row>
        <Row term={T.created}>
          <AuditStamp at={service.createdAt} by={service.createdBy} />
        </Row>
        {service.updatedAt !== null && (
          <Row term={T.updated}>
            <AuditStamp at={service.updatedAt} by={service.updatedBy} />
          </Row>
        )}
        <Row term={T.activation}>
          {service.firstActivatedAt === null ? (
            <span className="text-on-surface-variant">{T.notActivated}</span>
          ) : (
            T.activated(formatInstant(service.firstActivatedAt), actorName(service.activationRequestedBy), actorName(service.activatedBy))
          )}
        </Row>
      </dl>
    </div>
  );
}

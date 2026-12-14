import { USAGE_KINDS, type ServiceUsageAssignmentSearchItem } from '@mdm/contracts';
import { LoadError, LoadingBar, formatCivilDate } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { serviceQueries, useServiceGateway } from '../../../application/service-queries.ts';
import { servicesByUsage } from '../../../domain/usage-assignment.ts';
import { UNIT_SERVICES_TEXTS as T } from './business-unit-texts.ts';

interface Props {
  readonly partyId: string;
  readonly businessUnitCode: string;
  readonly unitName: string;
  /** Id del contenedor: lo nombra el `aria-controls` del botón que lo abre. */
  readonly id: string;
}

function ServiceItem({ item }: { readonly item: ServiceUsageAssignmentSearchItem }) {
  const notes = [
    ...(item.displayStatus === 'Scheduled' ? [T.from(formatCivilDate(item.validFrom))] : []),
    ...(item.serviceStatus === 'Active' ? [] : [T.serviceStatus[item.serviceStatus]]),
    ...(item.displayStatus === 'Current' && !item.isEffective ? [T.notEffective] : []),
  ];
  return (
    <li className="flex flex-wrap items-baseline gap-x-2">
      <span className="break-all">{item.serviceCode}</span>
      {notes.length > 0 && <span className="text-body-small text-on-surface-variant">{notes.join(' · ')}</span>}
    </li>
  );
}

/**
 * Servicios ya asociados a una unidad de la empresa (API-MDM-004 0.12.0 S-28, `organizacion_arch#ADR-0296` D1.3): solo lectura.
 * Desde el mantenimiento de la organización no se asocia, no se termina y no se abre la ficha del servicio. Asociar y
 * terminar siguen en la pestaña «Empresas y unidades» del servicio. Se consulta al abrirlo, con la empresa y la unidad
 * como filtro (ADR-0283), nunca al montar la pestaña. Muestra lo vigente y lo programado.
 */
export function UnitServices({ partyId, businessUnitCode, unitName, id }: Props) {
  const { gateway, role } = useServiceGateway();
  const query = useQuery(serviceQueries.unitServices(gateway, role, partyId, businessUnitCode));
  if (query.isError) return <LoadError subject={T.loading} error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return <LoadingBar subject={T.loading} />;
  const groups = servicesByUsage(query.data.items);
  return (
    <section id={id} aria-label={T.region(unitName)} className="flex flex-col gap-2 py-2">
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        {USAGE_KINDS.map((kind) => (
          <div key={kind} className="flex min-w-48 flex-col gap-1">
            <h3 className="text-title-small">{T.usage[kind]}</h3>
            {groups[kind].length === 0 ? (
              <p className="text-body-medium text-on-surface-variant">{T.none[kind]}</p>
            ) : (
              <ul aria-label={T.list(T.usage[kind], unitName)} className="flex flex-col gap-1 text-body-medium">
                {groups[kind].map((item) => (
                  <ServiceItem key={item.id} item={item} />
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {query.data.hasMore && <p className="text-body-small text-on-surface-variant">{T.more}</p>}
    </section>
  );
}

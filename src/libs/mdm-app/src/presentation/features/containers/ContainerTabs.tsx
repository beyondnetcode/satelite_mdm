import type { ContainerSize, ContainerTechnology, ContainerType } from '@mdm/contracts';
import { Tag } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { logisticsQueries, type LogisticsCache } from '../../../application/logistics-queries.ts';
import { isClassificationLocked, isLastActiveReefer } from '../../../domain/logistics-catalog.ts';
import type { FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import type { CatalogColumn, CatalogFilterState } from '../logistics-catalog/CatalogList.tsx';
import { CatalogTab, type CatalogQuery } from '../logistics-catalog/CatalogTab.tsx';
import { ContainerSizeDialog } from './ContainerSizeDialog.tsx';
import { ContainerTechnologyDialog } from './ContainerTechnologyDialog.tsx';
import { ContainerTypeDialog } from './ContainerTypeDialog.tsx';
import {
  CONTAINER_COLUMNS as C,
  CONTAINER_SIZE_DIALOG_TEXTS,
  CONTAINER_SIZE_TEXTS,
  CONTAINER_TECHNOLOGY_DIALOG_TEXTS,
  CONTAINER_TECHNOLOGY_TEXTS,
  CONTAINER_TOGGLE_TEXTS as G,
  CONTAINER_TYPE_DIALOG_TEXTS,
  CONTAINER_TYPE_TEXTS,
  REEFER_TEXTS,
} from './texts.ts';

/** Lo que cada pestaña recibe de la pantalla: permisos, «hoy», la caché, el foco de reserva y su filtro (SU-CEX-08). */
export interface ContainerTabProps {
  readonly canMaintain: boolean;
  readonly canValidate: boolean;
  readonly today: string;
  readonly cache: LogisticsCache;
  readonly fallback: FocusTarget;
  readonly filter: { readonly value: CatalogFilterState; readonly onChange: (next: CatalogFilterState) => void };
}

function queryOf<T>(result: { readonly data: { readonly items: readonly T[] } | undefined; readonly isFetching: boolean; readonly error: unknown; readonly refetch: () => unknown; readonly dataUpdatedAt: number }): CatalogQuery<T> {
  return { data: result.data?.items, isFetching: result.isFetching, error: result.error, refetch: () => void result.refetch(), updatedAt: result.dataUpdatedAt };
}

/** «Refrigerado» en la fila (US-CEX-006): etiqueta con el icono y el texto, nunca el icono solo (WCAG 1.4.1). */
export function ReeferCell({ item }: { readonly item: Pick<ContainerType, 'isReefer'> }) {
  if (!item.isReefer) return <span className="text-on-surface-variant">{REEFER_TEXTS.no}</span>;
  return (
    <Tag tone="outline" icon="ac_unit" size="compact">
      {REEFER_TEXTS.yes}
    </Tag>
  );
}

/**
 * Pestaña «Tipos» de P-CEX-03 (US-CEX-006 a 008, 013 y 027; CT-01 a CT-06): código, nombre, «Refrigerado» y estado.
 * Activar por primera vez fija «Refrigerado»; desactivar el último refrigerado activo se avisa sin impedirlo (SU-CEX-11).
 */
export function ContainerTypesTab({ canMaintain, canValidate, today, cache, fallback, filter }: ContainerTabProps) {
  const gateway = useMdmGateway();
  const query = queryOf(useQuery(logisticsQueries.containerTypes(gateway)));
  const all = query.data ?? [];
  const columns: ReadonlyArray<CatalogColumn<ContainerType>> = [{ id: 'reefer', heading: C.reefer, inMedium: true, cell: (item) => <ReeferCell item={item} /> }];

  return (
    <CatalogTab
      kind="container-type"
      query={query}
      texts={CONTAINER_TYPE_TEXTS}
      columns={columns}
      writes={{
        activateId: 'CT-05',
        deactivateId: 'CT-06',
        activate: (code, version) => gateway.activateContainerType(code, version),
        deactivate: (code, version) => gateway.deactivateContainerType(code, version),
        reload: cache.reloadContainerType,
      }}
      canMaintain={canMaintain}
      canValidate={canValidate}
      today={today}
      afterWrite={cache.afterWrite}
      fallback={fallback}
      filter={filter}
      notFoundSubject="el tipo de contenedor"
      createdText={CONTAINER_TYPE_DIALOG_TEXTS.created}
      toggleLines={(item) => ({
        deactivateLine: G.deactivateLine,
        ...(isClassificationLocked(item) ? {} : { firstActivationLine: G.reeferLocks }),
        deactivateWarning: isLastActiveReefer(all, item) ? G.lastReefer : null,
      })}
      renderForm={(props) => <ContainerTypeDialog {...props} cache={cache} />}
    />
  );
}

/**
 * Pestaña «Tamaños» de P-CEX-03 (US-CEX-006, 009, 010, 013 y 027; CZ-01 a CZ-06): código, nombre, pies, TEU calculado
 * por el servidor y estado. Activar por primera vez fija los pies.
 */
export function ContainerSizesTab({ canMaintain, canValidate, today, cache, fallback, filter }: ContainerTabProps) {
  const gateway = useMdmGateway();
  const query = queryOf(useQuery(logisticsQueries.containerSizes(gateway)));
  const columns: ReadonlyArray<CatalogColumn<ContainerSize>> = [
    { id: 'feet', heading: C.feet, inMedium: true, cell: (item) => <span className="whitespace-nowrap tabular-nums">{CONTAINER_SIZE_TEXTS.feet(item.feet)}</span> },
    { id: 'teu', heading: C.teu, inMedium: true, cell: (item) => <span className="whitespace-nowrap tabular-nums">{CONTAINER_SIZE_TEXTS.teu(item.teu)}</span> },
  ];

  return (
    <CatalogTab
      kind="container-size"
      query={query}
      texts={CONTAINER_SIZE_TEXTS}
      columns={columns}
      writes={{
        activateId: 'CZ-05',
        deactivateId: 'CZ-06',
        activate: (code, version) => gateway.activateContainerSize(code, version),
        deactivate: (code, version) => gateway.deactivateContainerSize(code, version),
        reload: cache.reloadContainerSize,
      }}
      canMaintain={canMaintain}
      canValidate={canValidate}
      today={today}
      afterWrite={cache.afterWrite}
      fallback={fallback}
      filter={filter}
      notFoundSubject="el tamaño de contenedor"
      createdText={CONTAINER_SIZE_DIALOG_TEXTS.created}
      toggleLines={(item) => ({ deactivateLine: G.deactivateLine, ...(isClassificationLocked(item) ? {} : { firstActivationLine: G.feetLock }) })}
      renderForm={(props) => <ContainerSizeDialog {...props} sizes={query.data ?? []} cache={cache} />}
    />
  );
}

/**
 * Pestaña «Tecnologías» de P-CEX-03 (US-CEX-006, 011 a 013 y 027; CX-01 a CX-06): código, nombre y estado. Desactivar
 * una dice que los contenedores refrigerados nuevos ya no podrán usarla.
 */
export function ContainerTechnologiesTab({ canMaintain, canValidate, today, cache, fallback, filter }: ContainerTabProps) {
  const gateway = useMdmGateway();
  const query = queryOf(useQuery(logisticsQueries.containerTechnologies(gateway)));

  return (
    <CatalogTab<ContainerTechnology>
      kind="container-technology"
      query={query}
      texts={CONTAINER_TECHNOLOGY_TEXTS}
      columns={[]}
      writes={{
        activateId: 'CX-05',
        deactivateId: 'CX-06',
        activate: (code, version) => gateway.activateContainerTechnology(code, version),
        deactivate: (code, version) => gateway.deactivateContainerTechnology(code, version),
        reload: cache.reloadContainerTechnology,
      }}
      canMaintain={canMaintain}
      canValidate={canValidate}
      today={today}
      afterWrite={cache.afterWrite}
      fallback={fallback}
      filter={filter}
      notFoundSubject="la tecnología de contenedor"
      createdText={CONTAINER_TECHNOLOGY_DIALOG_TEXTS.created}
      toggleLines={() => ({ deactivateLine: G.deactivateTechnologyLine })}
      renderForm={(props) => <ContainerTechnologyDialog {...props} cache={cache} />}
    />
  );
}

import type { BusinessUnitAssignment, BusinessUnitAssignmentQuery } from '@mdm/contracts';
import { Button, LoadError, LoadingBar, ModalDialog, TABLE_STYLES, TableRegion, joinClasses } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { organizationPath } from '../../mdm-roots.ts';
import { ASSIGNMENTS_TEXTS as T } from './texts.ts';

/** Por qué se consulta: una unidad del catálogo (BU-UC-06) o un sistema (BU-UC-07). Es el filtro mínimo de BU-06 (ADR-0283). */
export type AssignmentsFilter = { readonly kind: 'unit'; readonly code: string; readonly name: string } | { readonly kind: 'system'; readonly code: string; readonly name: string };

/** BU-06 hoy, efectivas: la lista es corta (decenas, §8), así que basta la primera ventana de 200. */
function queryOf(filter: AssignmentsFilter): BusinessUnitAssignmentQuery {
  return {
    partyId: null,
    businessUnitCode: filter.kind === 'unit' ? filter.code : null,
    systemCode: filter.kind === 'system' ? filter.code : null,
    systemInstanceCode: null,
    status: 'current',
    effectiveOnly: true,
    asOf: null,
    limit: 200,
    cursor: null,
  };
}

function systemsInUse(item: BusinessUnitAssignment): string {
  return item.systems
    .filter((system) => system.status === 'InUse')
    .map((system) => (system.systemInstanceCode === null ? system.systemCode : `${system.systemCode} · ${system.systemInstanceCode}`))
    .join(', ');
}

function AssignmentsTable({ items }: { readonly items: readonly BusinessUnitAssignment[] }) {
  return (
    <TableRegion label={T.caption(items.length)}>
      <table className={TABLE_STYLES.table}>
        <caption className="sr-only">{T.caption(items.length)}</caption>
        <thead>
          <tr className={TABLE_STYLES.headerRow}>
            {[T.columns.company, T.columns.unit, T.columns.systems].map((heading) => (
              <th key={heading} scope="col" className={TABLE_STYLES.headerCell}>
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className={TABLE_STYLES.rowOneLine}>
              <th scope="row" className={joinClasses(TABLE_STYLES.cell, 'text-left font-normal')}>
                <Link to={`${organizationPath(item.partyId)}?seccion=unidades-negocio`} className="text-primary underline-offset-2 hover:underline">
                  {item.partyLegalName}
                </Link>
              </th>
              <td className={TABLE_STYLES.cell}>{item.businessUnitName}</td>
              <td className={TABLE_STYLES.cell}>{systemsInUse(item)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}

/**
 * «Ver empresas» de P-MDM-10 y «Ver unidades que lo usan» de P-MDM-05 (PROP-MDM-006 §9.3): BU-06 con el filtro puesto, solo
 * lectura. Cada empresa enlaza con su pestaña «Unidades de negocio».
 */
export function AssignmentsDialog({ filter, onClose }: { readonly filter: AssignmentsFilter; readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const page = useQuery(mdmQueries.businessUnitAssignments(gateway, role, queryOf(filter)));
  const title = filter.kind === 'unit' ? T.byUnitTitle(filter.name) : T.bySystemTitle(filter.name);
  return (
    <ModalDialog
      open
      title={title}
      onClose={onClose}
      actions={
        <Button variant="filled" data-autofocus="" onClick={onClose}>
          {T.close}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-medium text-on-surface-variant">{T.intro}</p>
        {page.isError && <LoadError subject={T.loading} error={page.error} onRetry={() => void page.refetch()} />}
        {page.isPending && <LoadingBar subject={T.loading} />}
        {page.data !== undefined &&
          (page.data.items.length === 0 ? <p role="status">{filter.kind === 'unit' ? T.none : T.noneBySystem}</p> : <AssignmentsTable items={page.data.items} />)}
      </div>
    </ModalDialog>
  );
}

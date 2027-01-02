import type { BusinessUnit } from '@mdm/contracts';
import { useQuery } from '@tanstack/react-query';
import type { BusinessUnitCache } from '../../../application/business-unit-writes.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import { BUSINESS_UNIT_DIALOG_TEXTS as T } from './texts.ts';

interface Props {
  readonly unit: BusinessUnit;
  readonly action: 'deactivate' | 'activate';
  readonly cache: BusinessUnitCache;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar una unidad de negocio (P-MDM-10; C-30, C-31): desactivar dice cuántas empresas la tienen vigente (BU-06) y
 * que las conservan (DA-09). Lo común (versión, `412`, «Recargar y revisar», aviso de éxito) está en `ToggleStatusDialog`.
 */
export function ToggleBusinessUnitDialog({ unit, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const { role, can } = useMdmSession();
  const deactivating = action === 'deactivate';
  const canCount = can('party.read');
  // BU-UC-01: desactivar dice cuántas empresas la tienen vigente (BU-06 con la unidad, ADR-0283: el filtro es la unidad), a quien ve
  // organizaciones; a los demás les dice que no pueden verlo (D-133).
  const current = useQuery({
    ...mdmQueries.businessUnitAssignments(gateway, role, {
      partyId: null,
      businessUnitCode: unit.code,
      systemCode: null,
      systemInstanceCode: null,
      status: 'current',
      effectiveOnly: false,
      asOf: null,
      limit: 200,
      cursor: null,
    }),
    enabled: deactivating && canCount,
  });

  return (
    <ToggleStatusDialog
      action={action}
      subject={unit.name}
      identity={<p className="text-body-large text-on-surface">{`${unit.name} (${unit.code})`}</p>}
      version={unit.version}
      texts={T}
      conflictText={T.toggleConflict}
      notFoundSubject="la unidad de negocio"
      operations={{ deactivate: 'C-30', activate: 'C-31' }}
      write={(version) => (deactivating ? gateway.deactivateBusinessUnit(unit.code, version) : gateway.activateBusinessUnit(unit.code, version))}
      reload={() => cache.reload(unit.code)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    >
      {deactivating && current.data !== undefined && <p role="status">{T.deactivateCount(new Set(current.data.items.map((item) => item.partyId)).size)}</p>}
      {deactivating && !canCount && <p role="status">{T.deactivateCountHidden}</p>}
    </ToggleStatusDialog>
  );
}

import type { Vessel } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import type { VesselProductCache } from '../../../application/vessel-product-queries.ts';
import { shippingLineLabel } from './ShippingLinePicker.tsx';
import { VESSEL_TOGGLE_TEXTS as T } from './texts.ts';

interface Props {
  readonly item: Vessel;
  readonly action: 'deactivate' | 'activate';
  readonly cache: VesselProductCache;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar una nave (PROP-MDM-009 §9.1; VS-05 y VS-06). Reactivar revalida la naviera (INV-VS-03) y el motivo del
 * `409` se dice en el aviso.
 * Lo común (versión, `412`, «Recargar y revisar», aviso de éxito) está en `ToggleStatusDialog`.
 */
export function ToggleVesselDialog({ item, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  return (
    <ToggleStatusDialog
      action={action}
      subject={item.imoNumber}
      identity={(
        <>
          <p className="text-body-large text-on-surface">{item.name}</p>
          <p className="text-body-medium text-on-surface-variant" translate="no">
            {shippingLineLabel(item.shippingLine)}
          </p>
        </>
      )}
      version={item.version}
      texts={T}
      conflictText={T.conflict}
      notFoundSubject="la nave"
      operations={{ deactivate: 'VS-06', activate: 'VS-05' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivateVessel(item.vesselId, version) : gateway.activateVessel(item.vesselId, version))}
      reload={() => cache.reloadVessel(item.vesselId)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    />
  );
}

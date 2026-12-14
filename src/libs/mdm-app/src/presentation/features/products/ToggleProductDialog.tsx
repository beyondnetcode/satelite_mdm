import type { Product } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import type { VesselProductCache } from '../../../application/vessel-product-queries.ts';
import { productTypesText } from './ProductDetailsSheet.tsx';
import { PRODUCT_TOGGLE_TEXTS as T } from './texts.ts';

interface Props {
  readonly item: Product;
  readonly action: 'deactivate' | 'activate';
  readonly cache: VesselProductCache;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar un producto (PROP-MDM-009 §9.1; PD-05 y PD-06). Reactivar revalida sus referencias y el motivo del
 * rechazo se dice en el aviso.
 * Lo común (versión, `412`, «Recargar y revisar», aviso de éxito) está en `ToggleStatusDialog`.
 */
export function ToggleProductDialog({ item, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  return (
    <ToggleStatusDialog
      action={action}
      subject={item.code}
      identity={(
        <>
          <p className="text-body-large text-on-surface">{item.name}</p>
          <p className="text-body-medium text-on-surface-variant" translate="no">
            {productTypesText(item)}
          </p>
        </>
      )}
      version={item.version}
      texts={T}
      conflictText={T.conflict}
      notFoundSubject="el producto"
      operations={{ deactivate: 'PD-06', activate: 'PD-05' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivateProduct(item.productId, version) : gateway.activateProduct(item.productId, version))}
      reload={() => cache.reloadProduct(item.productId)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    />
  );
}

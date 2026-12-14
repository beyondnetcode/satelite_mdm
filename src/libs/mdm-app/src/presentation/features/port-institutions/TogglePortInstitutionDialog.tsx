import type { PortInstitution } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import type { PortInstitutionCache } from '../../../application/port-institution-queries.ts';
import { institutionLabel, portLabel } from './PortInstitutionPickers.tsx';
import { TOGGLE_TEXTS as T } from './texts.ts';

interface Props {
  readonly item: PortInstitution;
  readonly action: 'deactivate' | 'activate';
  readonly cache: PortInstitutionCache;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar una asociación (PROP-MDM-008 §6; PI-05 y PI-06): no se borra nada. Reactivar revalida el puerto, la
 * institución y el GISIS (INV-PI-02, -04 y -08) y el motivo del `409` se dice en el aviso.
 * Lo común (versión, `412`, «Recargar y revisar», aviso de éxito) está en `ToggleStatusDialog`.
 */
export function TogglePortInstitutionDialog({ item, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  return (
    <ToggleStatusDialog
      action={action}
      subject={item.code}
      identity={(
        <>
          <p className="text-body-large text-on-surface">{item.description}</p>
          <p className="text-body-medium text-on-surface-variant" translate="no">
            {portLabel(item.port)} · {institutionLabel(item.institution)}
          </p>
        </>
      )}
      version={item.version}
      texts={T}
      conflictText={T.conflict}
      notFoundSubject="la asociación"
      operations={{ deactivate: 'PI-06', activate: 'PI-05' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivatePortInstitution(item.code, version) : gateway.activatePortInstitution(item.code, version))}
      reload={() => cache.reload(item.code)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    />
  );
}

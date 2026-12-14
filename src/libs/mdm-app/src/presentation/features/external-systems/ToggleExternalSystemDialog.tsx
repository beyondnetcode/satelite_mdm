import type { ExternalSystem } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import type { ExternalSystemCache } from '../../../application/external-system-writes.ts';
import { EXTERNAL_SYSTEM_DIALOG_TEXTS as T } from './texts.ts';

interface Props {
  readonly system: ExternalSystem;
  readonly action: 'deactivate' | 'activate';
  readonly cache: ExternalSystemCache;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar un sistema externo (C-12, C-13, G-564): desactivar explica que las referencias existentes se conservan y
 * que no se vinculan referencias nuevas.
 * Lo común (versión, `412`, «Recargar y revisar», aviso de éxito) está en `ToggleStatusDialog`.
 */
export function ToggleExternalSystemDialog({ system, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  return (
    <ToggleStatusDialog
      action={action}
      subject={system.name}
      identity={<p className="text-body-large text-on-surface">{`${system.name} (${system.code})`}</p>}
      version={system.version}
      texts={T}
      conflictText={T.toggleConflict}
      notFoundSubject="el sistema externo"
      operations={{ deactivate: 'C-12', activate: 'C-13' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivateExternalSystem(system.code, version) : gateway.activateExternalSystem(system.code, version))}
      reload={() => cache.reload(system.code)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    />
  );
}

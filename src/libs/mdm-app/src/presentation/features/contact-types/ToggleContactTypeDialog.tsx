import type { ContactType } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import type { ContactTypeCache } from '../../../application/contact-type-writes.ts';
import { CONTACT_TYPE_DIALOG_TEXTS as T } from './texts.ts';

interface Props {
  readonly type: ContactType;
  readonly action: 'deactivate' | 'activate';
  readonly cache: ContactTypeCache;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar un tipo de contacto (P-MDM-09; C-22, C-23): desactivar explica que los contactos existentes se conservan.
 * Lo común (versión, `412`, «Recargar y revisar», aviso de éxito) está en `ToggleStatusDialog`.
 */
export function ToggleContactTypeDialog({ type, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  return (
    <ToggleStatusDialog
      action={action}
      subject={type.name}
      identity={<p className="text-body-large text-on-surface">{`${type.name} (${type.code})`}</p>}
      version={type.version}
      texts={T}
      conflictText={T.toggleConflict}
      notFoundSubject="el tipo de contacto"
      operations={{ deactivate: 'C-22', activate: 'C-23' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivateContactType(type.code, version) : gateway.activateContactType(type.code, version))}
      reload={() => cache.reload(type.code)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    />
  );
}

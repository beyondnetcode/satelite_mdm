import type { PartyRoleType } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { ToggleStatusDialog } from '../../common/dialogs/ToggleStatusDialog.tsx';
import type { RoleTypeCache } from '../../../application/role-type-writes.ts';
import { ROLE_TYPE_DIALOG_TEXTS as T } from './texts.ts';

const NO_REASON = { reason: null };

interface Props {
  readonly type: PartyRoleType;
  readonly action: 'deactivate' | 'activate';
  readonly cache: RoleTypeCache;
  readonly onClose: () => void;
}

/**
 * Desactivar o reactivar un tipo de rol (P-MDM-04, US-MDM-014; UX-MDM-001 §6.2; C-07, C-08): desactivar explica que los roles
 * existentes se conservan y que el tipo ya no se asigna a roles nuevos. El contrato admite un motivo, que esta pantalla no pide.
 * Lo común (versión, `412`, «Recargar y revisar», aviso de éxito) está en `ToggleStatusDialog`.
 */
export function ToggleRoleTypeDialog({ type, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  return (
    <ToggleStatusDialog
      action={action}
      subject={type.name}
      identity={<p className="text-body-large text-on-surface">{`${type.name} (${type.code})`}</p>}
      version={type.version}
      texts={T}
      conflictText={T.toggleConflict}
      notFoundSubject="el tipo de rol"
      operations={{ deactivate: 'C-07', activate: 'C-08' }}
      write={(version) => (action === 'deactivate' ? gateway.deactivateRoleType(type.code, NO_REASON, version) : gateway.activateRoleType(type.code, NO_REASON, version))}
      reload={() => cache.reload(type.code)}
      afterWrite={() => cache.afterWrite()}
      onClose={onClose}
    />
  );
}
